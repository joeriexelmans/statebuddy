import { SC2DEVSNonError, SC2DEVSState } from "@/languages/statecharts/sc2devs";
import { restoreTrace, restoreTraceIncremental } from "@/languages/devs/serialize_trace";
import { DEVSTrace, DEVSTraceItem } from "@/languages/devs/trace";
import { useShortcuts } from "@/hooks/useShortcuts";
import { getSimTime, getWallClkDelay, TimeMode, timeTravel } from "@/frontend/App/time";
import { Dispatch, SetStateAction, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { RuntimeError } from "@/languages/statecharts/interpreter/interpreter";
import { DEVSComponent } from "@/languages/devs/devs_types";
import { TraceableError } from "@/languages/statecharts/parser/parser";
import { Mode } from "@/languages/statecharts/interpreter/runtime_types";
import { RaisedEvent } from "@/languages/devs/devs_types";
import { getEnterDefaultArrows, getFairStepArrows } from "@/languages/statecharts/interpreter/trace_types";
import { useIncrementalMemo } from "@/hooks/useIncrementalMemo";
import { ExtTransitionTrace } from "../App/migrations/v1_types";
import { InteractiveExecutionState } from "../App/migrations/v2_types";
import { NowContext } from "../App/NowContext";
import { isSCOutputStep } from "../App/Trace/SC2DEVSTrace";
import { WithSetters, DeepSetter } from "../util/partial_setter";
import { useDetectChange2 } from "@/hooks/useDetectChange";

// In StateBuddy, currently, the state of our simulation is always a CoupledDEVS state of our statechart model (with a DEVS adapter around it) and a bunch of 'plants'.
// Perhaps in the future, we could let the user arbitrarily configure this setup (anything on the spectrum from a single Statechart Atomic DEVS to many nested Coupled DEVS ...), but for now, it is what it is.
export type CoupledState = {
  sc: DEVSTrace<SC2DEVSState, RaisedEvent>, // <-- there's always our Statechart execution state ...
} & {
  // ... and a bunch (0..*) of plants:
  [plantName: string]: DEVSTrace<any, any>, // <-- plant state is a black box?
};

// The 'state' of the currently active trace.
export type StateBuddyTraceState = {
  trace: DEVSTrace<CoupledState, RaisedEvent>, // <-- the execution trace
  idx: number, // <-- currently selected trace item
};

export type SimulatorCallbacks = {
  onInit: () => void;
  onClear: () => void;
  onBack: () => void;
  onRaise: (bagOfInputs: RaisedEvent[]) => void;
  onSkip: () => void;
  onReplayTrace: (extTrace: ExtTransitionTrace) => void;
  addOutputListener: (l: OutputListener) => void;
  rmOutputListener: (l: OutputListener) => void;
}

export type SimulatorStuff = WithSetters<{
  time: TimeMode;
}> & {
  trace?: StateBuddyTraceState;
  currentTraceItem?: DEVSTraceItem<CoupledState, RaisedEvent>;
  selectItem: (idx: number) => void;
  nextWakeup?: number;
  runtimeErrors: TraceableError[],
  highlightActive: Mode, // <-- active states
  highlightTransitions: string[], // <-- fired transitions

  // 'reducers'
  simulatorCallbacks: SimulatorCallbacks;
};

type OutputListener = (bagOfOutputs: RaisedEvent[]) => void;

type ReproduceableTraceInput = {
  interactive: InteractiveExecutionState,
  cE: DEVSComponent<DEVSTrace<CoupledState, RaisedEvent>, RaisedEvent> | undefined,
};

function computeFresh({interactive, cE}: ReproduceableTraceInput) {
  if (interactive.trace && cE) {
    // console.log('restore fresh');
    const trace = restoreTrace(interactive.trace, cE) as DEVSTrace<CoupledState, RaisedEvent>;
    return {
      trace,
      idx: interactive.idx < 0 ? trace.length-1 : interactive.idx,
    } as StateBuddyTraceState;
  }
}

function computeIncremental(
  {interactive: oldPersistentState, cE: oldCE}: ReproduceableTraceInput,
  {interactive: newPersistentState, cE: newCE}: ReproduceableTraceInput,
  oldOutput: StateBuddyTraceState | undefined,
) {
  if (oldCE !== newCE) {
    // something changed wrt. how the statechart <-> plants are wired
    // => recompute entire trace!
    return computeFresh({interactive: newPersistentState, cE: newCE});
  }

  if (oldPersistentState === newPersistentState) return oldOutput; // no change, use memoized value
  
  if (oldPersistentState.trace && newPersistentState.trace) {
    const maxLen = Math.max(oldPersistentState.trace.trace.length, newPersistentState.trace.trace.length);
    const commonOld = sliceIfNecessary(oldPersistentState.trace.trace, 0, maxLen);
    const commonNew = sliceIfNecessary(newPersistentState.trace.trace, 0, maxLen);
    // Now we check if old is a prefix of new, or vice versa:
    // Note that we only need to compare the last trace item. This is because each trace item is of type DEVSTrace, hence containing its own complete history.
    if (commonOld.at(-1) === commonNew.at(-1)) {
      // console.log('incremental restore');
      const keepUntilIdx = oldOutput!.trace.findLastIndex(el => {
        return el.simtime <= newPersistentState.trace!.lastSimTime;
      });
      const keep = sliceIfNecessary(oldOutput!.trace, 0, keepUntilIdx+1);
      const trace = restoreTraceIncremental(keep,
        sliceIfNecessary(oldPersistentState.trace.trace, maxLen), // <-- It doesn't matter if we use commonOld or commonNew. They are the same.
        newPersistentState.trace.lastSimTime, newCE!);
      return {
        trace,
        idx: newPersistentState.idx < 0 ? trace.length-1 : newPersistentState.idx,
      };
    }
  }
  return computeFresh({interactive: newPersistentState, cE: newCE});
}


export function sliceIfNecessary<T>(arr: T[], start: number, end?: number) {
  if (start === 0 && arr.length === end) return arr;
  return arr.slice(start, end);
}

function getNextWakeup(fullTrace: StateBuddyTraceState | undefined, cE: DEVSComponent<DEVSTrace<CoupledState, RaisedEvent>, RaisedEvent> | undefined) {
  return infinityIfUndefined(fullTrace && cE?.timeAdvance(fullTrace.trace.slice(0, fullTrace.idx+1)));
}

export function useInteractiveSimulator(
  cE: DEVSComponent<DEVSTrace<CoupledState, RaisedEvent>, RaisedEvent> | undefined,
  interactive: InteractiveExecutionState,
  setInteractive: DeepSetter<InteractiveExecutionState>,
): SimulatorStuff {
  const now = useContext(NowContext);

  // "full trace" == what you see in the "execution traces" panel
  // The function 'getFullTrace' uses memoization to *incrementally* compute the full trace from the 'interactive' state (which only contains input events). Meaning, if only one execution step needs to be appended to the full trace, it will just do that instead of recomputing the entire thing.
  const getFullTrace = useIncrementalMemo(computeIncremental, computeFresh);

  // For the simulation to have side effects, output listeners can be registered.
  const [outputListeners, setOutputListeners] = useState<OutputListener[]>([]);

  const addOutputListener = useCallback((l: OutputListener) => {
    setOutputListeners(ls => [...ls, l]);
  }, [setOutputListeners]);

  const rmOutputListener = useCallback((l: OutputListener) => {
    setOutputListeners(ls => ls.filter(ll => ll !== l));
  }, [setOutputListeners]);

  const notifyListeners = useCallback((bagOfOutputs: RaisedEvent[]) => {
    outputListeners.forEach(l => {
      l(bagOfOutputs);
    });
  }, [outputListeners]);

  // The currently active item in the execution trace, if there is one
  const fullTrace = getFullTrace({interactive, cE});
  const currentTraceItem = fullTrace && fullTrace.trace[fullTrace.idx];
  
  // the timeAdvance of the currently selected item in the trace

  const nextWakeup = getNextWakeup(fullTrace, cE);

  const currentSC = currentTraceItem?.newState.sc.at(-1)!.newState;

  const {runtimeErrors, highlightActive, highlightTransitions} = useMemo(() => {
    const state = currentSC?.state;
    if (state instanceof RuntimeError) {
      const runtimeErrors = state.highlight.map((shapeUid) => ({
        shapes: [shapeUid],
        message: state.message,
      } as TraceableError));
      return {
        runtimeErrors,
        highlightActive: new Set as Mode,
        highlightTransitions: [] as string[],
      };
    }
    else {
      let currentBigStep = state;
      const highlightActive = (currentBigStep && currentBigStep.rtconfig.mode) || new Set<string>();
      const highlightTransitions = [] as string[];
      if (currentBigStep) {
        const trace = currentTraceItem?.newState.sc;
        if (trace && isSCOutputStep(trace)) {
          currentBigStep = trace.at(-2)!.newState.state as SC2DEVSNonError;
        }
        if (currentBigStep.kind === "init") {
          highlightTransitions.push(...getEnterDefaultArrows(currentBigStep.enteredRoot));
        }
        highlightTransitions.push(...currentBigStep.fairSteps.flatMap(step => getFairStepArrows(step)));
      }
      return {
        runtimeErrors: [] as TraceableError[],
        highlightActive,
        highlightTransitions,
      };
    };
  }, [currentSC]);

  // Simulator callbacks...

  const onInit = useCallback(() => {
    setInteractive._setShallow(prev => ({
      trace: {
        trace: [],
        lastSimTime: 0,
      },
      time: prev.time.kind === "paused"
        ? {kind: "paused", simtime: 0, scale: prev.time.scale}
        : {kind: "realtime", since: {simtime: 0, wallclktime: now()}, scale: prev.time.scale},
      idx: -1,
    }));
  }, [setInteractive._setShallow, now]);

  const onClear = useCallback(() => {
    setInteractive._setShallow((prev) => ({
      trace: undefined,
      time: {kind: "paused", simtime: 0, scale: prev.time.scale},
      idx: 0,
    }));
  }, [setInteractive._setShallow]);

  const forgetFuture = useCallback((interactive: InteractiveExecutionState) => {
    let numExtTransitions = 0;
    const fullTrace = getFullTrace({interactive, cE});
    if (fullTrace) {
      numExtTransitions = fullTrace.trace[fullTrace.idx].numExtTransitions;
    }
    return sliceIfNecessary(interactive.trace!.trace, 0, numExtTransitions);
  }, [getFullTrace, cE]);

  // raise input event at current point in simulated time (depends on 'time'), producing a new runtime configuration (or a runtime error)
  const onRaise = useCallback((bagOfInputs: RaisedEvent[]) => {
    setInteractive._setShallow(prev => {
      const simtime = getSimTime(prev.time, Math.round(now()));
      return {
        trace: prev.trace && {
          trace: [
              ...forgetFuture(prev),
              {bagOfInputs, simtime},
            ],
          lastSimTime: simtime,
        },
        // advance time if paused:
        time: prev.time.kind === "paused" ? {
          kind: "paused" as const,
          simtime: simtime,
          scale: prev.time.scale,
        } : prev.time, // <-- don't advance time if realtime (time is already advancing)
        idx: -1,
      };
    });
  }, [setInteractive._setShallow, now, forgetFuture]);

  // Updates the current execution trace such that the next timed transition is appended.
  const fireNextTimedTransition = useCallback((
    prev: InteractiveExecutionState,
    nextWakeup: number, // <-- point in time to jump to
    skipTime: boolean, // <-- whether we 'jump' forward in time (because user hit <Tab>), or whether the timed transition simply had to happen because it was time for it to fire (i.e., in real-time simulation)
  ) => {
    return {
      trace: prev.trace && {
        trace: forgetFuture(prev),
        lastSimTime: nextWakeup,
      },
      time: skipTime ? timeTravel(prev.time, nextWakeup, now()) : prev.time,
      idx: -1,
    } as InteractiveExecutionState;
  }, [forgetFuture, now]);

  // when user presses <Tab>
  const onSkip = useCallback(() => {
    setInteractive._setShallow(prev => {
      const fullTrace = getFullTrace({interactive: prev, cE});
      const nextWakeup = getNextWakeup(fullTrace, cE);
      if (nextWakeup !== Infinity) {
        return fireNextTimedTransition(prev, nextWakeup, true);
      }
      return prev;
    })
  }, [fireNextTimedTransition, getFullTrace, cE, setInteractive._setShallow]);

  // The following effect is what makes timed transitions happen during real-time simulation in Statebuddy:
  // timer elapse events are triggered by a change of the simulated time (possibly as a scheduled JS event loop timeout)
  useEffect(() => {
    let timeout: NodeJS.Timeout | undefined;
    if (interactive.time.kind === "realtime") {
      const wallclkDelay = getWallClkDelay(interactive.time, nextWakeup, Math.round(now()));
      if (wallclkDelay !== Infinity) {
        timeout = setTimeout(
          () => fireNextTimedTransition(interactive, nextWakeup, false),
          wallclkDelay,
        );
      }
    }
    return () => {
      if (timeout) clearTimeout(timeout);
    }
  }, [interactive, nextWakeup, fireNextTimedTransition, now]);

  // Back/Next: controlled by arrow keys on the keyboard
  const onBack = useCallback(() => {
    setInteractive._setShallow(prev => {
      const fullTrace = getFullTrace({interactive: prev, cE});
      if (fullTrace) {
        const prevItem = fullTrace.trace[fullTrace.idx-1];
        const prevSimtime = prevItem ? prevItem.simtime : 0;
        return {
          trace: prev.trace,
          time: {
            kind: "paused",
            simtime: prevSimtime,
            scale: prev.time.scale,
          },
          idx: fullTrace.idx-1 >= 0 ? fullTrace.idx-1 : 0,
        };
      }
      else return prev;
    })
  }, [getFullTrace, setInteractive._setShallow, cE]);

  const onNext = useCallback(() => {
    setInteractive._setShallow(prev => {
      const fullTrace = getFullTrace({interactive: prev, cE});
      if (fullTrace) {
        const nextItem = fullTrace.trace[fullTrace.idx+1] || fullTrace.trace[fullTrace.idx];
        return {
          trace: prev.trace,
          time: {
            kind: "paused",
            simtime: nextItem.simtime,
            scale: prev.time.scale,
          },
          idx: fullTrace.idx+1 < fullTrace.trace.length ? fullTrace.idx+1 : fullTrace.idx,
        };
      } else return prev;
    });
  }, [getFullTrace, setInteractive._setShallow, cE]);

  const selectItem = useCallback((idx: number) => {
    setInteractive._setShallow(prev => {
      console.log('selectItem', idx, prev);
      
      const fullTrace = getFullTrace({interactive: prev, cE});
      console.log('selectItem: we got our new state');
      
      return {
        trace: prev.trace,
        time: {
          kind: "paused",
          simtime: fullTrace?.trace[idx].simtime || 0,
          scale: prev.time.scale,
        },
        idx,
      };
    });
  }, [getFullTrace, setInteractive._setShallow, cE]);

  useShortcuts([
    {keys: ["ArrowUp"], action: onBack},
    {keys: ["ArrowDown"], action: onNext},
  ])

  const onReplayTrace = useCallback((extTrace: ExtTransitionTrace) => {
    setInteractive._setShallow(prev => {
      return {
        trace: extTrace,
        time: {
          kind: "paused",
          simtime: extTrace.lastSimTime,
          scale: prev.time.scale,
        },
        idx: -1,
      }
    })
  }, [setInteractive._setShallow]);

  const simulatorCallbacks = useMemo(() => ({
    onInit, onClear, onBack, onRaise, onSkip, onReplayTrace, addOutputListener, rmOutputListener,
  }), [onInit, onClear, onBack, onRaise, onSkip, onReplayTrace, addOutputListener, rmOutputListener]);

  const simulator = useMemo(() => ({
      time: interactive.time,
      setTime: setInteractive.setTime._setShallow as Dispatch<SetStateAction<TimeMode>>,
      trace: fullTrace,
      currentTraceItem,
      selectItem,
      nextWakeup,
      runtimeErrors,
      highlightActive,
      highlightTransitions,

      // 'reducers'
      simulatorCallbacks,
  }), [cE, fullTrace, outputListeners, setInteractive._setShallow]);

  // useDetectChange2({
  //   onInit, onClear, onBack, onRaise, onSkip, onReplayTrace, addOutputListener, rmOutputListener,
  //     time: interactive.time,
  //     setTime: setInteractive.setTime._setShallow as Dispatch<SetStateAction<TimeMode>>,
  //     trace: fullTrace,
  //     currentTraceItem,
  //     selectItem,
  //     nextWakeup,
  //     runtimeErrors,
  //     highlightActive,
  //     highlightTransitions,
  //     simulatorCallbacks,
  //     getFullTrace,
  // })

  return simulator;
}

// helpers ....

export function infinityIfUndefined(simtime: number | null | undefined | false) {
  // we cannot just return (simtime || Infinity) because simtime === 0 will become Infinity and we don't want that!
  if (simtime === null || simtime === undefined || simtime === false) {
    return Infinity;
  }
  else return simtime;
}
