import { MtlWorkerPoolState } from "@/frontend/hooks/useMtlWorkerPool";
import { ModelSize } from "@/hooks/useUrlHashState";
import { AbstractSyntax } from "@/languages/statecharts/abstract_syntax";
import { prettyNumber } from "@/util/pretty";
import { Dispatch, SetStateAction } from "react";
import { gitRev } from "virtual:git-rev";
import { TraceableError } from "../../../languages/statecharts/parser/parser";
import { WithSetters } from "../../util/partial_setter";
import appStyles from "../App.module.css";
import styles from "./BottomPanel.module.css";
import { MyDetails } from "../Components/MyDetails";
import { ButtonGroup, Label, Toolbar } from "../Components/Toolbar";
import { Tooltip } from "../Components/Tooltip";
import { Selection } from "../VisualEditor/VisualEditor.state";
import { Stats } from "./Stats";
import { Col, Hug, Row } from "@/frontend/layout/Core";

type BottomPanelProps = WithSetters<{
  errorsExpanded: boolean,
}> & {
  modelSize: ModelSize,
  errors: TraceableError[],
  abstractSyntax: AbstractSyntax,
  workerPoolState: MtlWorkerPoolState,
  setNWorkers: Dispatch<SetStateAction<number>>,
  setExtraHighlight: Dispatch<SetStateAction<Set<string>>>,
  setSelection: Dispatch<SetStateAction<Selection>>;
}

let versions: [string, string][];
try {
  versions = await (await fetch("../versions.json")).json();
}
catch (e) {
  // fallback (versions.json is not bundled, so it is realistic that fetching it fails)
  versions = [];
}

export function BottomPanel({
  modelSize,
  errorsExpanded,
  setErrorsExpanded,
  errors,
  abstractSyntax,
  workerPoolState,
  setNWorkers,
  setExtraHighlight,
  setSelection
}: BottomPanelProps) {
  const nBooting = workerPoolState.workers.filter(w => w.state === "booting").length;
  const nReady = workerPoolState.workers.filter(w => w.state === "ready").length;
  const nWorking = workerPoolState.workers.filter(w => w.state === "working").length;

  return (
    <Row className={''
            + ' ' + appStyles.statusBar
            // + ' ' + styles.bottom
            + ' ' + (errors.length ? appStyles.error : ""
          )}
          // style={{alignItems: 'start'}}
    >
      <MyDetails
        open={errorsExpanded}
        setOpen={setErrorsExpanded}
        summary={<>
          {errors.length} errors
        </>}
      >
        <Col style={{maxHeight: '20vh', overflow: 'auto'}}>
        {errors.map(({message, shapes}, i)=>
          <Row
            key={`${i}-${message}`}
            style={{cursor: 'pointer'}}
            onMouseEnter={() => setExtraHighlight(() => new Set(shapes))}
            onMouseLeave={() => setExtraHighlight(() => new Set())}
            onClick={() => setSelection(new Map(shapes.map(shapeUid => [shapeUid, new Set(["start", "end", "left", "right", "top", "bottom", "text"])] as const)))}
          >
            {shapes.join(', ')}: {message}
          </Row>)}
        </Col>
      </MyDetails>
      <Toolbar hug>
        <Stats abstractSyntax={abstractSyntax}/>

        <Tooltip
          tooltip={`model size\nuncompressed: ${prettyNumber(modelSize.original)} bytes`}
          above
        >
          {prettyNumber(modelSize.compressed)} bytes zipped
          ({Math.round(modelSize.compressed/modelSize.original*100)}%)
        </Tooltip>

        <Row>
          <Tooltip tooltip="MTL properties are checked with a Python library, which runs in your browser via Pyodide. Each worker is an instance of Python running in its own thread." above>
            MTL worker pool:
            &nbsp;
            <span>{nBooting} booting / {nReady} idle / {nWorking} working</span>
          </Tooltip>
          &nbsp;
          <ButtonGroup>
            <Tooltip above tooltip="remove worker">
              <button onClick={() => setNWorkers(n => Math.max(0, n-1))} style={{height: 20}}>-</button>
            </Tooltip>
            <Tooltip above tooltip="add worker">
              <button onClick={() => setNWorkers(n => Math.min(n+1, 8))} style={{height: 20}}>+</button>
            </Tooltip>
          </ButtonGroup>
          &nbsp;
          {workerPoolState.queue.length} jobs queued
        </Row>
        
        {versions.length && <>
          <select value={location.protocol+'//'+location.host+location.pathname} onChange={e => location.href = e.target.value+location.search+location.hash}>
            {versions.map(([url, description]) =>
              <option key={url} value={url}>{description}</option>)
            }
          </select>
        </>}

        <Label>
          Rev:&nbsp;
          <Tooltip tooltip="view source code" align="right" above={true}>
            <a href={`https://deemz.org/git/research/statebuddy/commit/${gitRev}`} target="_blank">
              {gitRev.slice(0,8)}
            </a>
          </Tooltip>
        </Label>
      </Toolbar>
    </Row>
  );
}
