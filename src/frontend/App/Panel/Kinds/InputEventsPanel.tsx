import styles from "../../Trace/Trace.module.css";

import AddIcon from '@mui/icons-material/Add';
import BoltIcon from '@mui/icons-material/Bolt';
import CancelIcon from '@mui/icons-material/Cancel';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';

import { DoubleClickButton } from "@/frontend/App/Components/DoubleClickButton";
import { ButtonGroup, Toolbar } from "@/frontend/App/Components/Toolbar";
import { DeclaredInput } from "@/frontend/App/migrations/v4_types";
import { evalExpr } from "@/languages/actionlang/interpreter";
import { RaisedEvent } from "@/languages/devs/devs_types";
import { ParsedText, TransitionLabel } from "@/languages/statecharts/text/abstract_syntax";
import { memo, PropsWithChildren, ReactNode, useCallback, useState } from "react";
import { FlatEnvironment } from "../../../../languages/statecharts/interpreter/environment";
// import { cachedParseLabel } from "../../../languages/statecharts/parser/parser";
import { syntaxHighlight } from "../../../../languages/statecharts/text/syntax_higlight";
import { WithSetters } from "../../../util/partial_setter";
import { objectsEqual, setsEqual } from "@/util/is_equal";
import { Overlay } from "../../Components/Overlay";
import { Tooltip } from "../../Components/Tooltip";
import { codeStyle } from "../../Modals/TextDialog";
import { SyntaxHighlightedText } from "../../VisualEditor/SyntaxHiglightedText";
import { useDetectChange2 } from "@/hooks/useDetectChange";
import { parseText } from "@/languages/statecharts/text/parser/parser";
import { evalSCExpr } from "@/languages/statecharts/text/interpreter";
import { prefixCoupledInputEvent } from "@/frontend/hooks/useCoupledExecution";
import { Col, Hug, Row } from "@/frontend/layout/Core";
import classes from "./InputEventsPanel.module.css";

type ShowInputEventsProps = {
  inputEvents: Set<string>, // <-- input events from the abstract syntax
  onRaise: (bag: RaisedEvent[]) => void,
  disabled: boolean,
} & WithSetters<{
  declaredInputs: DeclaredInput[], // <-- 'pinned' inputs (they remain visible in the panel even if they disappear from abstract syntax and plant UI)
}>;

export const InputEventsPanel = memo(function ShowInputEvents({
  inputEvents,
  onRaise,
  disabled,
  declaredInputs,
  setDeclaredInputs,
}: ShowInputEventsProps) {
  // console.log('render input events');
  //   useDetectChange2({
  //   inputEvents,
  //   onRaise,
  //   disabled,
  //   declaredInputs,
  //   setDeclaredInputs,
  // })
  
  const [declareTxt, setDeclareTxt] = useState("");
  
  const raiseOneEvent = useCallback((e: RaisedEvent) => onRaise([e]), [onRaise]);

  const allInputEvents = new Set([...inputEvents, ...declaredInputs.map(e => e.event)]);

  const putDI = (event: string, update: (i?: DeclaredInput) => DeclaredInput) => {
    setDeclaredInputs(ins => {
      const idx = declaredInputs.findIndex(e => e.event === event);
      if (idx === -1) {
        return [...ins, update()];
      }
      else {
        return ins.with(idx, update(declaredInputs[idx]));
      }
    })
  }

  const everything = [...allInputEvents].sort((a,b) => a.localeCompare(b)).map(eventName => {
    const found = declaredInputs.find(e => e.event === eventName);
    if (found) {
      return found;
    }
    else {
      return { event: eventName, paramTxt: "", savedParams: [] };
    }
  });

  const saveParam = (event: string, paramTxt: string) => {
    const value = evalActionLangExpr(paramTxt)
    if (value !== undefined) {
      putDI(event, (di?: DeclaredInput) => {
        if (di) {
          return {...di, savedParams: [...new Set([...(di.savedParams||[]), paramTxt])].sort(), paramTxt: ""};
        }
        else {
          return {event, savedParams: [paramTxt], paramTxt: ""};
        }
      });
    }
  }

  const delParam = (event: string, paramTxt: string) => {
    setDeclaredInputs(ins => ins.map(i => {
      if (i.event === event) {
        return {...i, savedParams: i.savedParams.filter(p => p!==paramTxt)};
      }
      return i;
    }))
  }

  return <>
    <Col style={{
      overflowX: 'clip',
      alignItems: 'start',
    }}>
    {everything.map(inputToRender => {
      const occursInAST = inputEvents.has(inputToRender.event);
      const raiseThisEvent = (param?: string) => raiseOneEvent({
        name: prefixCoupledInputEvent("sc", inputToRender.event),
        param: (param === undefined) ? undefined : evalActionLangExpr(param),
      });
      const raiseButton = (
        <Tooltip tooltip={occursInAST
          ? `raise input event\n(without parameter)`
          : `event does not\noccur in Statechart`} align="left">
          <button
            className={classes.transparentButton}
            style={{
              padding: 0,
              display: 'flex',
              flexWrap: 'nowrap',
              alignItems: 'center',
            }}
            disabled={!occursInAST}
            onClick={() => raiseThisEvent()}
            >
            ↘{inputToRender.event}
            {occursInAST && <span className={classes.hideUnlessParentHover}>
              <BoltIcon fontSize="small"/>
            </span>}
          </button>
        </Tooltip>
      );
      return <Row key={inputToRender.event}>
        <Toolbar className={styles.inputEvent} style={{
          // padding: 0,
          cursor: occursInAST ? undefined : 'not-allowed',
          }}>
          {/* Button to raise the event without parameter */}
          <Hug>
          {occursInAST
            ? raiseButton
            : <TinyDeleteIconHover
                onClick={() => setDeclaredInputs(ins => ins.filter(e => e.event !== inputToRender.event))}
                tooltip="delete declared event"
              >{raiseButton}</TinyDeleteIconHover>}
          </Hug>
          {/* One button for each parameter */}
          {(inputToRender.savedParams || []).map(p =>
            <TinyDeleteIconHover
              tooltip={<>forget <pre>{p}</pre></>}
              onClick={() => delParam(inputToRender.event, p)}
              >
              <Tooltip tooltip={occursInAST ? `raise input event\nwith this parameter` : `event does not\noccur in Statechart`}>
                <Hug>
                <button
                  className={`${classes.eventParam} ${classes.transparentButton}`}
                  style={{
                    fontFamily: 'Roboto Mono, monospace',
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'nowrap',
                    padding: 0,
                  }}
                  disabled={!occursInAST}
                  onClick={() => raiseThisEvent(p)}
                  >
                  <PreSyntaxHiglighted txt={p}/>
                  {occursInAST && <span className={classes.hideUnlessParentHover}>
                    <BoltIcon fontSize="small"/>
                  </span>}
                </button>
              </Hug>
              </Tooltip>
            </TinyDeleteIconHover>
          )}
        </Toolbar>
        {/* Input element for adding parameter */}
        {/* <Hug> */}
          <Tooltip tooltip={`add event parameter\n<Enter> to add`}>
            <Toolbar>
              <form
                onSubmit={e => {e.preventDefault(); saveParam(inputToRender.event, inputToRender.paramTxt)}}
                style={{display: 'flex'}}
              >
                <Tooltip>
                  <SyntaxHighlightedInput
                    placeholder="add ..."
                    value={inputToRender.paramTxt}
                    setValue={(paramTxt) => {
                      const idx = declaredInputs.findIndex(f => f.event === inputToRender.event);
                      if (idx === -1) {
                        setDeclaredInputs(ins => [...ins, {event: inputToRender.event, savedParams: [], paramTxt}]);
                      }
                      else {
                        const found = declaredInputs[idx];
                        setDeclaredInputs(ins => ins.with(idx, {...found, paramTxt}));
                      }
                    }}
                  />
                </Tooltip>
              </form>
            </Toolbar>
          </Tooltip>
        {/* </Hug> */}
      </Row>;
    })}
    </Col>
    {/* Manually declare event */}
    <Toolbar>
      <ButtonGroup style={{flexGrow: 2}}>
        <form
          onSubmit={e => {e.preventDefault(); setDeclaredInputs(ins => ins.some(e => e.event === declareTxt) ? ins : [...ins, {event: declareTxt, savedParams: [], paramTxt: ""}])}}
          style={{display: 'flex', flexGrow: 1}}
        >
          <Tooltip>
          <input
            type="text"
            style={{flexGrow: 1}}
            placeholder="declare input event ..."
            value={declareTxt}
            onChange={e => setDeclareTxt(e.target.value)}
            />
          </Tooltip>
          <Hug>
          <Tooltip tooltip="add declaration">
            <button type="submit" disabled={declaredInputs.some(e => e.event === declareTxt)}>
              <AddIcon fontSize="small"/>
            </button>
          </Tooltip>
          </Hug>
        </form>
      </ButtonGroup>
      <ButtonGroup>
        <DoubleClickButton tooltip="forget all manually declared inputs, parameters" onClick={() => setDeclaredInputs([])} align="right" style={{flexGrow: 1}}>
          <DeleteOutlineIcon fontSize="small"/> reset inputs
        </DoubleClickButton>
      </ButtonGroup>
    </Toolbar>
  </>;
}, ({inputEvents: prevInputEvents, ...prevRest}, {inputEvents: nextInputEvents, ...nextRest}) => {
  return objectsEqual(prevRest, nextRest)
     && setsEqual(prevInputEvents, nextInputEvents);
});

function SyntaxHighlightedInput({value, setValue, placeholder}: {value: string, setValue: (value: string) => void, placeholder: string}) {
  // const width = (Math.max(placeholder.length, value.length) +0.5)+'ch';
  return <Overlay background={value && <PreSyntaxHiglighted txt={value}/>}>
    <input
      type="text"
      style={{
        ...codeStyle,
        fieldSizing: 'content',
        height: '2em',
        overflow: 'visible',
        fontFamily: "'Roboto Mono', monospace",
        borderRadius: 6,
        color: value && 'transparent',
        backgroundColor: value && 'transparent',
        caretColor: 'var(--text-color)',
      }}
      placeholder={placeholder}
      spellCheck={false}
      onClick={e => e.stopPropagation()}
      value={value}
      onChange={e => {
        setValue(e.target.value);
      }}
    />
  </Overlay>;
}

function PreSyntaxHiglighted({txt}: {txt: string}) {
  const highlight = syntaxHighlight(`[${txt}]`);
  const ranges = highlight.ranges.map(r => ({...r, start: r.start-1, end: r.end-1})) || [];
  // const width = ((txt.length) +0.5)+'ch';
  return <pre style={{
        ...codeStyle,
        // width,
        borderRadius: 6,
        height: '2em',
        borderColor: 'transparent',
      }}>
        <SyntaxHighlightedText text={txt} ranges={ranges}/>
      </pre>;
}

function evalActionLangExpr(exprTxt: string): any {
  // funny trick to invoke our action language parser: our parser has only one entry point, so to make it parse an expression we must put that expression in a transition label...
  const [{guard: exprParsed}] = parseText(`[${exprTxt}]`) as [TransitionLabel, any];

  return evalSCExpr(exprParsed, new FlatEnvironment(),
    // @ts-ignore
    undefined); // may throw
}

function TinyDeleteIconHover({children, tooltip, onClick}: PropsWithChildren<{onClick: ()=>void, tooltip?: string | ReactNode}>) {
  return <div style={{position: 'relative'}}>
    {children}
    <div className={`${classes.hideUnlessParentHover} ${classes.delIcon}`} style={{position: 'absolute', zIndex: 10, top:-12,left:-6}}>
        <Tooltip tooltip={tooltip} above align="left">
          <CancelIcon fontSize="inherit" onClick={onClick} style={{cursor: 'default'}}/>
        </Tooltip>
    </div>
  </div>
}
