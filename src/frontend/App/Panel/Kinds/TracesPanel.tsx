import appStyles from "../../App.module.css";

import CachedOutlinedIcon from '@mui/icons-material/CachedOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import FlareIcon from '@mui/icons-material/Flare';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';

import { Scrollable } from "@/frontend/App/Components/Scrollable";
import { NowContext } from "@/frontend/App/NowContext";
import { getSimTime } from '@/frontend/App/time';
import { SimulatorStuff, StateBuddyTraceState } from "@/frontend/hooks/useInteractiveSimulator";
import { Col, Hug } from "@/frontend/layout/Core";
import { saveExtTransitions } from '@/languages/devs/serialize_trace';
import { PropertyTrace } from "@/mtl-checker/mtl_types";
import { Dispatch, memo, SetStateAction, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DeepSetter } from "../../../util/partial_setter";
import { AppState } from '../../App.state';
import { DoubleClickButton } from '../../Components/DoubleClickButton';
import { MoveUpDown } from '../../Components/MoveUpDown';
import { NicelyCentered } from '../../Components/NicelyCentered';
import { ButtonGroup, Label, Toolbar } from "../../Components/Toolbar";
import { Tooltip } from "../../Components/Tooltip";
import { ExtTransitionTrace, SavedTraces } from '../../migrations/v1_types';
import { TraceView } from '../../migrations/v2_types';
import { CoupledDEVSTraceItem } from '../../Trace/CoupledDEVSTrace';
import classes from "../../Trace/CoupledDEVSTrace.module.css";
import { ResizeHandle } from '../ResizeHandle';
import { useIncrementalMemo } from "@/hooks/useIncrementalMemo";
import { monotonicPrefix } from "@/util/array_utils";
import { useProgressiveList } from "@/hooks/useProgressiveList";
import { useDetectChange2 } from "@/hooks/useDetectChange";

type TracesProps = {
  state: AppState,
  setState: DeepSetter<AppState>,
  simulator: SimulatorStuff,
  activePropertyTrace?: PropertyTrace;
  isExpanded: boolean,
};

const RENDER_CHUNK_SIZE = 100;
const INITIAL_CHUNK_SIZE = 0;

export function TracesPanel({
  state,
  setState,
  simulator,
  activePropertyTrace,
  isExpanded,
}: TracesProps) {

  const {savedTraces, plants, interactive: {time}} = state.execution;
  const {setSavedTraces, setInteractive: {setTime}} = setState.setExecution;
  const {height} = state.view.trace;
  const {setHeight} = setState.setView.setTrace;
  const { trace } = simulator;

  const now = useContext(NowContext);

  const sliced = useProgressiveList(trace?.trace||[]);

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
    let canceled = false;
    if (state.view.trace.autoScroll) {
      // because effects run *after* re-render, we should find our possibly newly added trace item with the following querySelector:
      if (trace) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (!canceled) {
              const el = document.querySelector(`#trace-item-${Math.min(trace.idx, sliced.length-1)}`);
              el?.scrollIntoView({
                block: "nearest",
                behavior: "smooth",
                // @ts-ignore
                container: "nearest", // <-- only scroll the innermost scrollable view - not supported in FF :(
              });
            }
          })
        })
      }
    }
    return () => { canceled = true };
  }, [trace?.idx, sliced.length === trace?.trace.length || sliced?.length]);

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
        style={{
          display: 'flow',
          contain: 'strict',
          minHeight: height,
        }}
        state={state.view.scroll.trace}
        setState={setState.setView.setScroll.setTrace._setShallow}
        ref={scrollRef}
      >
        {sliced.map((item, i) =>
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
      ref={refHandle}
      style={{
        boxShadow: '0 -2px 8px 0 rgba(0,0,0,0.2)',
        zIndex: 2,
      }}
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
