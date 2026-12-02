import appStyles from "../../App.module.css";

import CachedOutlinedIcon from '@mui/icons-material/CachedOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import FlareIcon from '@mui/icons-material/Flare';

import { Tooltip } from "../../Components/Tooltip";
import { DeepSetter } from "../../../util/partial_setter";
import { saveExtTransitions } from '@/languages/devs/serialize_trace';
import { MoveUpDown } from '../../Components/MoveUpDown';
import { DoubleClickButton } from '../../Components/DoubleClickButton';
import { Dispatch, memo, MouseEvent, MouseEventHandler, SetStateAction, useCallback, useContext, useEffect, useRef } from 'react';
import { getSimTime, TimeMode, } from '@/frontend/App/time';
import { CoupledDEVSTraceItem } from '../../Trace/CoupledDEVSTrace';
import { ResizeHandle } from '../ResizeHandle';
import { NicelyCentered } from '../../Components/NicelyCentered';
import { AppState } from '../../App.state';
import { ExtTransitionTrace, SavedTraces } from '../../migrations/v1_types';
import { TraceView } from '../../migrations/v2_types';
import { Scrollable } from "@/frontend/App/Components/Scrollable";
import { NowContext } from "@/frontend/App/NowContext";
import { CoupledState, SimulatorStuff } from "@/frontend/hooks/useInteractiveSimulator";
import { PropertyTrace } from "@/mtl-checker/mtl_types";
import { ButtonGroup, Label, Toolbar } from "../../Components/Toolbar";
import { Col, Hug, Viewport } from "@/frontend/layout/Core";
import { Virtuoso, VirtuosoHandle } from "react-virtuoso";
import classes from "../../Trace/CoupledDEVSTrace.module.css";
import { useVirtualizer } from "@tanstack/react-virtual";
import { DEVSTraceItem } from "@/languages/devs/trace";
import { RaisedEvent } from "@/languages/devs/devs_types";
import { SC2DEVSState } from "@/languages/statecharts/sc2devs";
import { RuntimeError } from "@/languages/statecharts/interpreter/interpreter";

type TracesProps = {
  state: AppState,
  setState: DeepSetter<AppState>,
  simulator: SimulatorStuff,
  activePropertyTrace?: PropertyTrace;
  isExpanded: boolean,
};

function estCompHeight(sc: SC2DEVSState, beforeActive: boolean, active: boolean) {
  if (sc.state instanceof RuntimeError) {
    return 40; // <-- needs improvement
  }
  if (sc.state.kind === "init") {
    return 24 + sc.state.fairSteps.length * 23.61;
  }
  else if (sc.state.kind === "bigstep") {
    return sc.state.fairSteps.length * 23.61 - Number(beforeActive) + Number(active);
  }
  throw new Error("bla");
}

function estimateHeight(item: DEVSTraceItem<CoupledState, RaisedEvent>, beforeActive: boolean, active: boolean) {
  let max = 0;
  for (const x of Object.values(item.newState)) {
    const componentState = x.at(-1)?.newState;
    if (Object.hasOwn(componentState, "outputQueue")) {
      // component is a statechart
      max = Math.max(max, estCompHeight((componentState as SC2DEVSState), beforeActive, active));
    }
    else {
      max = Math.max(max, 24.61);
    }
  }
  // console.log(item, 'has est height', max);
  return max+5;
}

export function TracesPanel({
  state,
  setState,
  simulator,
  activePropertyTrace,
  isExpanded,
}: TracesProps) {
  useEffect(() => {
    console.log('mount TracesPanel',);
    return () => console.log('unmount TracesPanel',);
  }, []);  

  const {savedTraces, plants, interactive: {time}} = state.execution;
  const {setSavedTraces, setInteractive: {setTime}} = setState.setExecution;
  const {height} = state.view.trace;
  const {setHeight} = setState.setView.setTrace;
  const { trace } = simulator;

  const now = useContext(NowContext);

  const onSaveTrace = useCallback(() => {
    if (trace) {
      const extTrace = saveExtTransitions(trace.trace, getSimTime(time, now()));
      setSavedTraces(savedTraces => [
        ...savedTraces, 
        ["", extTrace] as const,
      ])
    }
  }, [trace, setSavedTraces, now]);

  const scrollRef = useRef<any>(null);
  const refHandle = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.view.trace.autoScroll) {
      // because effects run *after* re-render, we should find our possibly newly added trace item with the following querySelector:
      if (trace) {
        // setTimeout(() => {
        //   virt.scrollToIndex(trace.idx, {
        //     align: "auto",
        //     behavior: "smooth",
        //   })
        // })
        const el = document.querySelector(`#trace-item-${trace.idx}`);
        el?.scrollIntoView({
          block: "nearest",
          behavior: "smooth",
          // @ts-ignore
          container: "nearest", // <-- only scroll the innermost scrollable view - not supported in FF :(
        });
        // scrollRef.current?.scrollToIndex({
        //   index: trace?.idx,
        //   behavior: 'smooth',
        // })
      }
    }
  }, [trace?.idx]);

  // console.log(height);


  // const innerRef = useRef(null);
  // const rowRefsMap = useRef(new Map<number, HTMLDivElement>())

  // const virt = useVirtualizer({
  //   count: trace ? trace.trace.length : 0,
  //   getScrollElement: () => scrollRef.current,
  //   estimateSize: (i) => trace && estimateHeight(trace?.trace[i], i===trace.idx-1, i===trace.idx) || 0,
  //   // estimateSize: () => 25,
  //   enabled: trace !== undefined,
  //   directDomUpdates: true,
  //   // directDomUpdatesMode: "position",
  //   overscan: 20,
  //   onChange: instance => {
  //     // innerRef.current!.style.height = `${instance.getTotalSize()}`;
  //     instance.getVirtualItems().forEach(virtualRow => {
  //       const rowRef = rowRefsMap.current.get(virtualRow.index);
  //       if (!rowRef) return
  //       rowRef.style.transform = `translateY(${virtualRow.start}px)`;
  //     })
  //   },
  //   getItemKey: (i) => i,
  // })

  // useEffect(() => {
  //   virt.measure();
  // }, [])

// const sizes = virt.measurementsCache.map(m => m.size);
// console.log(sizes.reduce((a, b) => a + b, 0) / sizes.length);

// if (trace) {
//   const items = virt.getVirtualItems();
//   console.log(items.at(-1)?.index, trace.trace.length - 1);

//   // console.log(scrollRef.current?.scrollHeight, virt.getTotalSize());

//   const wrapper = scrollRef.current?.firstElementChild;      // the div with height: getTotalSize()
//   console.log("wrapper height:", wrapper.offsetHeight);
//   console.log("wrapper bottom:", wrapper.offsetTop + wrapper.offsetHeight);
//   console.log("scrollHeight:", scrollRef.current?.scrollHeight);

//   const last = wrapper.lastElementChild.getBoundingClientRect();
//   const w = wrapper.getBoundingClientRect();
//   console.log("last item overflows wrapper by:", last.bottom - w.bottom);
// }

  return <Col>
    <Hug className={appStyles.shadowBelow}>
      <SavedTracesView
        savedTraces={savedTraces}
        setSavedTraces={setSavedTraces}
        onReplayTrace={simulator.simulatorCallbacks.onReplayTrace}
      />
      <Checkboxes
        state={state.view.trace}
        setState={setState.setView.setTrace}
        disableSave={trace === undefined}
        onSaveTrace={onSaveTrace}
      />
    </Hug>
    {trace && isExpanded &&
      <Scrollable
        style={{display: 'flow', contain: 'strict', minHeight: height}}
        state={state.view.scroll.trace}
        setState={setState.setView.setScroll.setTrace._setShallow}
        ref={scrollRef}
      >
        {trace.trace.map((item, i) =>
          <CoupledDEVSTraceItem
            key={i}
            id={`trace-item-${i}`}
            className={
              ((i === trace.idx) ? classes.active : (i === trace.idx-1) ? classes.beforeActive : '')
              + ' ' + ((i === 0) ? classes.first : '')
            }
            isActive={i === trace.idx}
            i={i}
            item={trace.trace[i]}
            prevItem={trace.trace[i-1]}
            plantsState={plants}
            propertyTrace={activePropertyTrace}
            selectItem={simulator.selectItem}
          />
        )}
      </Scrollable> 
     || <NicelyCentered style={{backgroundColor: 'var(--statusbar-bg-color)'}}>
          <div style={{
            display: 'flex',
            justifyContent: 'center',
            flexDirection: 'column',
            rowGap: '1 em',
          }}>
            <div>Execution trace will appear here.</div>
            <button onClick={simulator.simulatorCallbacks.onInit}>
              <FlareIcon fontSize='small'/>&nbsp;
              initialize execution
            </button>
          </div>
        </NicelyCentered>
    }
    <ResizeHandle
      className={appStyles.shadowAbove}
      ref={refHandle}
      getDelta={e => e.movementY}
      setSize={callback => {
        setHeight(oldSize => {
          const newSize = callback(Number.isNaN(oldSize) ? 80 : oldSize);
          refHandle.current?.scrollIntoView({
            behavior: 'instant',
            block: "end",
          });
          return newSize;
        });
      }}
      horizontal
      minSize={80}
    />

  </Col>;
}

const SavedTracesView = memo(function SavedTracesView({savedTraces, setSavedTraces, onReplayTrace}: {
  savedTraces: SavedTraces,
  setSavedTraces: Dispatch<SetStateAction<SavedTraces>>,
  onReplayTrace: (t: ExtTransitionTrace) => void,
}) {
  return <Col>
    {savedTraces.map((savedTrace, i) =>
      <ButtonGroup key={i}>
        <Hug>
          <Tooltip tooltip="replay trace" align="left">
            <button
              onClick={() => onReplayTrace(savedTrace[1])}>
              <CachedOutlinedIcon fontSize="small"/>
            </button>
          </Tooltip>
          <Tooltip tooltip='duration' align='left'>
            <div style={{width: 22, fontSize: 9, textAlign: 'center'}}>
              {(Math.floor(savedTrace[1].lastSimTime/1000))}s
            </div>
          </Tooltip>
          <Tooltip tooltip='number of input events' align='left'>
            <div style={{width: 22, fontSize: 9, textAlign: 'center'}}>
              ({savedTrace[1].trace.length})
            </div>
          </Tooltip>
        </Hug>
        <Tooltip tooltip='does not have to be unique, can be empty...' align='left' showWhen='focus'>
          <input
            placeholder="description"
            type="text"
            size={4}
            value={savedTrace[0]}
            className={appStyles.description}
            onChange={e => setSavedTraces(savedTraces => savedTraces.toSpliced(i, 1, [e.target.value, savedTraces[i][1]]))}/>
        </Tooltip>
        <Hug>
          {/* @ts-ignore */}
          <MoveUpDown i={i} ls={savedTraces} setter={setSavedTraces}/>
          <DoubleClickButton
            tooltip="forget this trace"
            onDoubleClick={() => setSavedTraces(savedTraces => savedTraces.toSpliced(i, 1))}
            align="right">
              <DeleteOutlineIcon fontSize="small"/>
          </DoubleClickButton>
        </Hug>
      </ButtonGroup>
    )}
  </Col>
});

const Checkboxes = memo(function Checkboxes({state, setState, disableSave, onSaveTrace}: {
  state: TraceView,
  setState: DeepSetter<TraceView>,
  disableSave: boolean,
  onSaveTrace: () => void,
}) {
  return <Toolbar style={{justifyContent: 'space-around', columnGap: '1em'}}>
    <Tooltip tooltip="scroll down upon new events" align="left">
      <Label>
        <input type="checkbox" checked={state.autoScroll} onChange={e => setState.setAutoScroll(e.target.checked)}/>
        auto-scroll
      </Label>
    </Tooltip>
    <button
      disabled={disableSave}
      onClick={() => onSaveTrace()}
      style={{marginLeft: 'auto', flexGrow: 1}}
      >
      <SaveOutlinedIcon fontSize="small"/> save trace
    </button>
  </Toolbar>
});
