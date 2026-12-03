// In this module, React components for rendering DEVS execution traces that contain Statechart execution steps.

import { Col, Hug, Row } from "@/frontend/layout/Core";
import { actionLangValToText } from "@/languages/actionlang/prettyprinter";
import { RaisedEvent } from "@/languages/devs/devs_types";
import { DEVSTrace } from "@/languages/devs/trace";
import { stateDescription } from "@/languages/statecharts/abstract_syntax";
import { RT_Event } from "@/languages/statecharts/interpreter/runtime_types";
import { TraceAction, TraceBigStep, TraceEnter, TraceExit, TraceFairStep, TraceInit, TraceSmallStep } from "@/languages/statecharts/interpreter/trace_types";
import { getOutputEventsFromFairSteps, getOutputEventsFromInit, SC2DEVSState } from "@/languages/statecharts/sc2devs";
import { jsonDeepEqual } from "@/util/is_equal";
import { MyDetails, MyDetailsProps } from "../Components/MyDetails";
import { EventParam, InitCause, InputCause, TimerCause } from "./Common";
import classes from "./SC2DEVSTrace.module.css";
import styles from "./Trace.module.css";

export function SCInitializationTrace({init, open, setOpen}: {init: TraceInit} & MyDetailsProps) {
  return <Col>
    <MyDetails
      className={classes.scMicrosteps}
      {...{open, setOpen}}
      summary={<InitCause/>}
    >
      <Row className={classes.enter}>enter <SCEntered entered={init.enteredRoot} /></Row>
    </MyDetails>
    {init.fairSteps.map((step, i) => <Row key={i}><SCFairStep fairstep={step} open={open} setOpen={setOpen}/></Row>)}
  </Col>;
}

export function SCBigStepTrace({bigstep, open, setOpen}: {bigstep: TraceBigStep} & MyDetailsProps) {
  return <>
    <Col>
      {bigstep.fairSteps.map((step, i) => <Row key={i}><SCFairStep fairstep={step} open={open} setOpen={setOpen}/></Row>)}
    </Col>
  </>;
}

function SCFairStep({fairstep, open, setOpen}: {fairstep: TraceFairStep} & MyDetailsProps) {
  return <MyDetails
    className={classes.scMicrosteps}
    {...{open, setOpen}}
    summary={
      <ShowRTEvent rt_event={fairstep.event}/>
    }
    ><>
    <>
      {fairstep.fired.map((fired, i) => <Row key={i}><SCFiredTransition fired={fired}/></Row>)}
    </>
  </></MyDetails>;
}

function ShowRTEvent({rt_event}: {rt_event: RT_Event}) {
  if (rt_event.kind === "event") {
    return <InputCause e={rt_event}/>;
  }
  else {
    return <TimerCause/>;
  }
}

const greyStyle = {color: 'light-dark(#666, #aaa)'};

function SCFiredTransition({fired}: {fired: TraceSmallStep}) {
  return <div>
    <div style={greyStyle}>
      fire {stateDescription(fired.transition.src)} → {stateDescription(fired.transition.tgt)}
    </div>
    <Col className={classes.tree}>
      <Row className={classes.exit}>exit <SCExited exited={fired.exited} /></Row>
      <Col>{fired.transitionActions.map((action, i) => <Row key={i}><SCExecutedAction action={action} /></Row>)}</Col>
      <Row className={classes.enter}>enter <SCEntered entered={fired.entered} /></Row>
    </Col>
  </div>;
}

function SCExited({exited}: {exited: TraceExit}) {
  const children = exited.childrenExited.map(child => <SCExited exited={child} key={child.state.uid}/>);
  return <Hug><Col>
    <Row style={greyStyle}>
      {stateDescription(exited.state)}
    </Row>
    <Col className={classes.tree}>
      {children}
      {exited.exitActions.map((action, i) => <Row key={i}><SCExecutedAction action={action} /></Row>)}
    </Col>
  </Col></Hug>;
}


function SCEntered({entered}: {entered: TraceEnter}) {
  const children = entered.childrenEntered.children.map(child => <SCEntered entered={child} key={child.state.uid}/>);
  return <Hug><Col>
    <Row style={greyStyle}>
      {stateDescription(entered.state)}
    </Row>
    <Col className={classes.tree}>
      {entered.enterActions.map((action, i) => <Row key={i}><SCExecutedAction action={action} /></Row>)}
      {children}
    </Col>
  </Col></Hug>;
}

function SCExecutedAction({action}: {action: TraceAction}) {
  if (action.kind === "assigned") {
    return <Row className={classes.assign}>assign {action.variableName} ← {actionLangValToText(action.value)}</Row>;
  }
  else {
    return <Row className={classes.raise}>raise <SCRaisedEvent action={action}/></Row>
  }
}

function SCRaisedEvent({action}: {action: RaisedEvent & {kind: "raisedOutput" | "raisedInternal"}}) {
  return <div className={action.kind === "raisedOutput" ?  styles.outputEvent : styles.internalEvent}>
    {action.kind === "raisedOutput" ? '↗' : ''}
    {action.name}<EventParam param={action.param}/>
  </div>;
}

// function SCEnvironment({item, prevItem}: {item: DEVSTraceItem<SC2DEVSState, RaisedEvent>, prevItem?: DEVSTraceItem<SC2DEVSState, RaisedEvent>}) {
//   const state = item.newState.state;
//   const prevState = prevItem?.newState.state;
//   if (state instanceof RuntimeError || prevState instanceof RuntimeError) {
//     return <></>;
//   }
//   const prevEnvironment = prevState?.rtconfig?.environment || new Map();
//   const environment = state.rtconfig?.environment;
//   if (environment) {
//     return [...environment.entries()].map(([name, value]) => {
//       if ( name.startsWith('(root)._') // <-- hide hidden variables
//         // only show changed variables:
//         || [...prevEnvironment.entries()||[]].some(([earlierName, earlierValue]) => earlierName === name && earlierValue === value)
//       ) {
//         return <div key={name}></div>;
//       }
//       return <div key={name}>
//         {name} = {actionLangValToText(value)}
//       </div>
//     })
//   }
//   else return <></>;
// }

const hiddenListStyle = {
  listStyleType: 'none',
  paddingLeft: 10,
}

// An 'output step' is when a Statechart performs an intTransition immediately after handling an input event (extTransition), with the purpose of only outputting some events.
// If a Statechart makes an output step, we render that step slightly differently (we hide the timer icon), so it becomes a bit clearer that in the world of Statecharts, the output step was caused by (or even stronger: is part of) the previous step.
// This heuristic (hopefully) works for our Statechart and also for plants that are implemented as a Statechart.
export function isSCOutputStep(trace: DEVSTrace<SC2DEVSState, RaisedEvent>) {
  const itemState = trace.at(-1)!;
  const prevItemState = trace.at(-2);
  const prevState = prevItemState?.newState;
  const newState = itemState.newState;
  const prevScheduledOutputs = prevState?.outputQueue; // <-- could also be undefined if newState does not have property 'outputQueue'...
  const curOutputs = itemState.kind === "intTransition" && itemState.outputEvents;
  const isOutputStep = jsonDeepEqual(prevScheduledOutputs, curOutputs) // the scheduled outputs of previous SC step are equal to the current outputs
    && prevItemState?.simtime === itemState.simtime // <-- time didn't change
    && newState.outputQueue?.length === 0; // <-- our current output queue is empty (because we outputted all of our outputs)
  return isOutputStep;
}
