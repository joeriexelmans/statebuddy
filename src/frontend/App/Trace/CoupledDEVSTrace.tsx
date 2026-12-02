import styles from "./Trace.module.css";

import { whoMadeExtTransition, whoMadeIntTransition } from "@/languages/devs/coupled_trace";
import { DEVSTrace, DEVSTraceItem, DEVSTraceItemExtTransition, DEVSTraceItemInit, DEVSTraceItemIntTransition } from "@/languages/devs/trace";
import { actionLangValToText } from "@/languages/actionlang/prettyprinter";
import { RuntimeError } from "@/languages/statecharts/interpreter/interpreter";
import { TraceInit } from "@/languages/statecharts/interpreter/trace_types";
import NotInterestedIcon from '@mui/icons-material/NotInterested';
import { Dispatch, HTMLAttributes, memo, Profiler, ReactNode, SetStateAction, useCallback, useEffect, useLayoutEffect, useState } from "react";
import { AbstractSyntax } from "../../../languages/statecharts/abstract_syntax";
import { TimeMode } from "../time";
import { formatTime } from "@/util/format_time";
import { objectsEqual } from "@/util/is_equal";
import { StatusType } from "../Components/StatusIndicator";
import { Tooltip } from "../Components/Tooltip";
import { PlantsState } from "../migrations/v1_types";
import { TraceView } from "../migrations/v2_types";
import { statebuddyPlants } from "../plants";
import { PropertyStatusIndicator } from "../SideBar/PropertyStatusIndicator";
import { InitCause, InputCause, TimerCause } from "./Common";
import { isSCOutputStep, SCBigStepTrace, SCInitializationTrace } from "./SC2DEVSTrace";
import { RaisedEvent } from "@/languages/devs/devs_types";
import { useDetectChange2 } from "@/hooks/useDetectChange";
import { StateBuddyTraceState, CoupledState, SimulatorStuff } from "@/frontend/hooks/useInteractiveSimulator";
import { PropertyTrace } from "@/mtl-checker/mtl_types";
import { Col, Hug, Row } from "@/frontend/layout/Core";
import { Toolbar } from "../Components/Toolbar";
import classes from "./CoupledDEVSTrace.module.css";

type TraceProps = {
  currentTrace: StateBuddyTraceState,
  selectItem: (idx: number) => void,

  traceView: TraceView,

  // clicking on an item in the trace will jump to it so we need to set the time to that point.
  setTime: Dispatch<SetStateAction<TimeMode>>,
  // result of checking a property is a trace of booleans which we display in the trace
  propertyTrace?: PropertyTrace,
  plantsState: PlantsState,
}

// function onRender(id, phase, actualDuration, baseDuration, startTime, commitTime) {
//   console.log(`${id} ${phase}: render ${actualDuration.toFixed(2)}ms`);
// }

// // Things are a bit funny here. We want to render the execution history of our Statechart, but we have a Coupled DEVS trace containing all the steps made by both the Statechart and the plant(s). We offer the user to hide steps made by the plant(s).
// export const CoupledDEVSTrace = memo(function CoupledDEVSTrace({
//   currentTrace,
//   selectItem,
//   setTime,
//   traceView: {
//     autoScroll,
//   },
//   propertyTrace,
//   plantsState,
// }: TraceProps) {
//   // Auto-scroll when trace item changes
//   useEffect(() => {
//     if (autoScroll) {
//       // because effects run *after* re-render, we should find our possibly newly added trace item with the following querySelector:
//       const el = document.querySelector(`#traceItem-${currentTrace.idx}`);
//       el?.scrollIntoView({
//         block: "nearest",
//         behavior: "smooth",
//         // @ts-ignore
//         container: "nearest", // <-- only scroll the innermost scrollable view - not supported in FF :(
//       });
//     }
//   }, [currentTrace.idx]);

//   let j=0;
//   return (
//     <Profiler id="table" onRender={onRender}>
//   <table>
//     <tbody>
//     {currentTrace.trace.map((item, i) => {
//       const prevItem = currentTrace.trace[i-1];

//       let satisfied;
//       [j, satisfied] = lookupPropertyStatus(item.simtime, propertyTrace || [], j);
//       let propertyStatus: StatusType = "pending";
//       if (satisfied !== null && satisfied !== undefined) {
//         propertyStatus = (satisfied ? "ok" : "nok");
//       }

//       return <tr
//           key={i}
//           id={`traceItem-${i}`}
//           className={styles.traceItem
//                     + ' ' + ((currentTrace.idx === i) ? styles.active : "")
//                     }
//           style={{alignItems: 'center'}}
//           onMouseDown={e => {
//             if (e.button === 0) {
//               selectItem(i);
//               setTime(prev => ({kind: "paused", simtime: item.simtime, scale: prev.scale}));
//             }
//           }}
//         >
//         <>
//           <CoupledDEVSTraceItem
//             item={item}
//             prevItem={prevItem}
//             status={propertyStatus}
//             plantsState={plantsState}
//           />
//         </>
//       </tr>;
//     })}
//     </tbody>
//   </table>
//   </Profiler>
//   );
// }, objectsEqual);



type ThingsToPassOn = {
  i: number,
  plantsState: PlantsState,
}

export const CoupledDEVSTraceItem = memo(function CoupledDEVSTraceItem({isActive, item, prevItem, propertyTrace, i, plantsState, selectItem, className, ...rest}: {
  isActive: boolean,
  item: DEVSTraceItem<CoupledState, RaisedEvent>,
  prevItem: DEVSTraceItem<CoupledState, RaisedEvent>,
  propertyTrace?: PropertyTrace,
  selectItem: SimulatorStuff['selectItem'],
} & ThingsToPassOn & HTMLAttributes<HTMLDivElement>) {
  let j, satisfied;
  [j, satisfied] = lookupPropertyStatus(item.simtime, propertyTrace || [], j);
  let status: StatusType = "pending";
  if (satisfied !== null && satisfied !== undefined) {
    status = (satisfied ? "ok" : "nok");
  }
  const commonArgs = {status, i, plantsState};
  let domNode: ReactNode;
  if (item.kind === "init") {
    domNode = <CoupledDEVSInitialization item={item} {...commonArgs} />;
  }
  else if (item.kind === "intTransition") {
    domNode = <CoupledDEVSInternalTransition item={item} prevItem={prevItem} {...commonArgs} />;
  }
  else if (item.kind === "extTransition") {
    domNode = <CoupledDEVSExternalTransition item={item} prevItem={prevItem} {...commonArgs} />;
  }
  return <Row
    className={classes.traceItem + ' ' + (isActive ? classes.active : '') + ' ' + className}
    onMouseDown={() => selectItem(i)}
    {...rest}
  >
    {domNode}
  </Row>
}); // <-- just a shallow comparison already saves us a lot of re-renders

// DEVS components can be statechart instances (white-box -> we show microsteps), or generic (black-box)
function isComponentStatechart(componentId: string, plantsState: PlantsState) {
  if (componentId === "sc") {
    return true;
  }
  const plantType = plantsState.plants.find(({id}) => id === componentId)?.type;
  if (plantType) {
    return Boolean(statebuddyPlants[plantType].as);
  }
  return false;
}

function DEVSRuntimeError({error}: {error: RuntimeError}) {
  return <>
    <span style={{
      backgroundColor: 'var(--error-bg-color',
      color: 'var(--error-color)',
      borderRadius: '4px', // <-- make it look pretty
      paddingLeft: 4,
      paddingRight: 4,
    }}>
      {error.message}
    </span>
  </>;
}

function CoupledDEVSInitialization({i, item, status, plantsState}: {
  item: DEVSTraceItemInit<CoupledState>,
  status: StatusType,
} & ThingsToPassOn) {
  const [open, setOpen] = useState(false);
  // just show the initialization of every component:
  return <>
    <TraceItemHeader i={i} isOutputStep={false} simtime={0} status={status} />
    {Object.entries(item.newState).map(([componentId, componentTrace]) => {
      const componentTraceItem = componentTrace.at(-1)!;
      const error = getRuntimeError(componentTraceItem);
      const plant = plantsState.plants.find(({id}) => id === componentId);
      const componentDisplayName = plant?.name || componentId;
      const statechart = isComponentStatechart(componentId, plantsState);
      return <Hug key={componentId} className={classes.init}>
        <Row className={classes.namedComponent}>
          <Hug>{componentDisplayName}</Hug>
            {error && <DEVSRuntimeError error={error} />
                   || statechart && <SCInitializationTrace init={componentTraceItem.newState.state as TraceInit} {...{open, setOpen}}/>
                   || <InitCause/>
            }
        </Row>
      </Hug>;
    })}
  </>;
}

// An internal transition step made by Coupled DEVS
function CoupledDEVSInternalTransition({i, item, prevItem, status, plantsState}: {
  item: DEVSTraceItemIntTransition<CoupledState, RaisedEvent>,
  prevItem: DEVSTraceItem<CoupledState, RaisedEvent>,
  status: StatusType,
} & ThingsToPassOn) {
  // one component will have made 1 intTransition, and some other components may have made 1 extTransition.
  const componentMadeIntTransition = whoMadeIntTransition([prevItem, item]);
  const blessedTrace = item.newState[componentMadeIntTransition];
  const blessedItem = blessedTrace.at(-1)! as DEVSTraceItemIntTransition<any, RaisedEvent>;
  const blessedStatechart = isComponentStatechart(componentMadeIntTransition, plantsState);
  const isOutputStep = Boolean(blessedStatechart && isSCOutputStep(blessedTrace));
  const error = getRuntimeError(blessedItem);

  const [open, setOpen] = useState(false);

  return <>
    {/* header */}
    <TraceItemHeader i={i} isOutputStep={isOutputStep} simtime={item.simtime} status={status}/>

    {/* first we show the component that made the intTransition */}
    <Hug className={classes.intTransition}>
      <Row className={classes.namedComponent}>
        <Hug>{lookupName(plantsState, componentMadeIntTransition)}</Hug>
        {error && <DEVSRuntimeError error={error} />
              || <>
                    {blessedStatechart && <Hug><SCBigStepTrace bigstep={blessedItem.newState.state} {...{open, setOpen}}/></Hug>
                                        || <Hug><TimerCause/></Hug>}
                    <Hug><Col>
                      {blessedItem.outputEvents.map((o, i) => <DEVSRaisedOutputEvent key={i} event={o}/>)}
                    </Col></Hug>
                  </>}
      </Row>
    </Hug>

    {/* then we show the components that made an extTransition */}
    <DEVSExternalTransitions i={i}
      components={Object.entries(item.newState).filter(([componentId, componentTrace]) => {
        if (componentId === componentMadeIntTransition) {
          // we've already rendered this one
          return false;
        }
        if (prevItem.newState[componentId] === componentTrace) {
          // component did not step
          return false;
        }
        return true;
      })}
      {...{plantsState}}
    />
  </>;
}

function CoupledDEVSExternalTransition({i, item, prevItem, status, ...rest}: {
  item: DEVSTraceItemExtTransition<CoupledState, RaisedEvent>,
  prevItem: DEVSTraceItem<CoupledState, RaisedEvent>,
  status: StatusType,
} & ThingsToPassOn) {
  const components = whoMadeExtTransition([prevItem, item]);
  return <>
    <TraceItemHeader i={i} isOutputStep={false} simtime={item.simtime} status={status} />
    {(components.length > 0)
      ? <DEVSExternalTransitions i={i} components={components} {...rest} />
      // if there was an extTransition, but no component made extTransition, just display the (ignored) bag of inputs:
      : 
          <Tooltip tooltip="External inputs were received, but all components ignored it.">
            <NotInterestedIcon fontSize="small"/>
            {item.bagOfInputs.map((e, i) => <InputCause key={`${i}-${e.name}`} e={e}/>)}
          </Tooltip>
    }
  </>;
}

function DEVSRaisedOutputEvent({event: {name, param}}: {event: RaisedEvent}) {
  return <Tooltip tooltip='output event' align='left'>
    <div className={styles.outputEvent} >
      &#8599;
      {name}
      {param !== undefined && <>({actionLangValToText(param)})</>}
    </div>
  </Tooltip>
}


function DEVSExternalTransitions({components, plantsState}: {
  components: [string, DEVSTrace<any, any>][],
} & ThingsToPassOn) {
  const [open, setOpen] = useState(false);
  return components.map(([componentId, componentTrace]) => {
    const item = componentTrace.at(-1)! as DEVSTraceItemExtTransition<any, any>;
    const statechart = isComponentStatechart(componentId, plantsState);
    const error = getRuntimeError(item);
    return <Hug key={componentId} >
      <Row className={classes.namedComponent}>
        <Hug>{lookupName(plantsState, componentId)}</Hug>
        {error && <DEVSRuntimeError error={error} />
              || (statechart && <SCBigStepTrace bigstep={item.newState.state} {...{open, setOpen}}/>
                              || item.bagOfInputs.map(e => <InputCause e={e}/>))}
      </Row>
    </Hug>
  });
}

function TraceItemHeader({i, status, simtime, isOutputStep}: {i: number, status: StatusType, simtime: number, isOutputStep: boolean}) {
  return <Hug className={classes.header}>
    <div style={{width: 20}}>
      {!isOutputStep && <PropertyStatusIndicator status={status}/>}
    </div>
    <div style={{minWidth: 40, textAlign: 'right'}}>#{i}</div>
    {/* property check result */}

    {/* timestamp */}
    <Tooltip align="left" tooltip={isOutputStep ? "output events from previous step" : "timestamp"}>
      <Row style={{minWidth: 60, justifyContent: 'right'}}>
        {isOutputStep ? '└─>' : formatTime(simtime)}
      </Row>
    </Tooltip>
  </Hug>;
}

function getRuntimeError(item: DEVSTraceItem<any, any>): (RuntimeError | undefined) {
  const e = item.newState.state;
  if (e instanceof RuntimeError) {
    return e;
  }
}

function lookupName(plantsState: PlantsState, plantId: string) {
  return plantsState.plants.find(({id}) => id === plantId)?.name || plantId;
}

function lookupPropertyStatus(simtime: number, propertyTrace: PropertyTrace, startAt=0): [number, boolean | undefined] {
  let i = startAt;
  while (i >= 0 && i < propertyTrace.length) {
    const [timestamp] = propertyTrace[i];
    if (timestamp === simtime) {
      // exact match
      break;
    }
    else if (timestamp > simtime) {
      i--;
      // too far
      break;
    }
    // continue...
    i++;
  }
  i = Math.min(i, propertyTrace.length-1);
  return [i, propertyTrace[i] && propertyTrace[i][1]];
}
