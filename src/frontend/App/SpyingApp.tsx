import { downloadArrayBuffer } from "@/frontend/util/download_file";
import { useShortcuts } from "@/hooks/useShortcuts";
import { chunkedIdxToFlat, chunkedLength, chunkedPush, flatIdxToChunked } from "@/util/chunked_array";
import { deflateBuffer, inflateBuf } from "@/util/deflate";
import { diffJSON } from "@/util/json_diff";
import FiberManualRecordIcon from '@mui/icons-material/FiberManualRecord';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import FileUploadIcon from '@mui/icons-material/FileUpload';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { Encoder } from "cbor-x";
import { ChangeEvent, MouseEvent, SetStateAction, useCallback, useEffect, useMemo, useState } from "react";
import cursorSVG from "../assets/cursor.svg";
import { Col, Hug, Row, Viewport } from "../layout/Core";
import { AppState } from "./App.state";
import { NowContext } from "./NowContext";
import { PersistentApp } from "./PersistentApp";
import { MouseIcon } from "./TopPanel/MouseIcon";

const CBOR = new Encoder({
  structuredClone: true,
  // useRecords: true, // <-- no difference in size, not compatible with other CBOR implementations
  // pack: true, // <-- packing only slightly reduces encoded size, and if we DEFLATE the resulting buffer, there is no difference!
});

type AppStateWithCursor = {
  s: AppState | undefined,
  c: {x: number, y: number, buttons: number}, // <-- cursor state
  w: {width: number, height: number}, // <-- window inner size
  t: number, // Unix timestamp
}

const appStart = Date.now();

export function SpyingApp() {
  const [appHistory, setAppHistory] = useState<{h: (AppStateWithCursor)[][], i: number, j: number}>({h:[[{s: undefined, c: {x:-100,y:-100,buttons:0}, w: {width:window.innerWidth, height:window.innerHeight},  t: appStart}]], i:0, j:0});
  const appState = appHistory.h[appHistory.i]?.[appHistory.j]?.s;

  const [paused, setPaused] = useState(false);

  const togglePaused = useCallback(() => {setAppHistory(h => ({...h, i: h.h.length-1, j: h.h.at(-1)!.length-1})); setPaused(p => !p)}, [setAppHistory, setPaused]);

  useShortcuts([
    {keys: ["Ctrl", "."], action: togglePaused},
  ]);

  const setAppStateButKeepHistory = useCallback((value: SetStateAction<AppState|undefined>) => {
    setAppHistory(({h, i, j}) => {
      if (i !== h.length-1 || j !== h[i].length-1 || paused) {
        // you're looking at an old state -> app is read-only
        return {h, i, j};
      }

      const t = Date.now();
      const oldState = h[i][j];
      let newAppState;
      if (typeof value === 'function') {
        newAppState = value(oldState.s!);
      }
      else {
        newAppState = value;
      }
      const newState = {s: newAppState, c: oldState.c, t, w: oldState.w};
      const diff = diffJSON(oldState.s, newState.s);
      if (diff.kind === "nochange") return {h, i, j};
      else {
        // console.log(explainDiff(diff).join('\n'), diff, oldState, newState);
        const newHistory = chunkedPush(h, newState);
        return {
          h: newHistory,
          i: newHistory.length-1,
          j: newHistory.at(-1)!.length-1,
        };
      }
    })
  }, [setAppHistory, paused]);

  const pushState = useCallback((state: (old: AppStateWithCursor) => AppStateWithCursor) => {
    setAppHistory(({h, i, j}) => {
      if (i !== h.length-1 || j !== h[i].length-1 || paused) {
        // you're looking at an old state -> app is read-only
        return {h, i, j};
      }
      const newHistory = chunkedPush(h, state(h[i][j]));
      return {
        h: newHistory,
        i: newHistory.length-1,
        j: newHistory.at(-1)!.length-1,
      }
    })
  }, [setAppHistory, paused]);

  const cur = appHistory.h[appHistory.i][appHistory.j];

  const mouseEventHandler = (e: MouseEvent<HTMLDivElement>) => !paused && pushState(({s, w}) => ({
    s,
    c: {x: e.clientX, y: e.clientY, buttons: e.buttons},
    t: Date.now(),
    w,
  }));

  const now = new Date(appHistory.h[appHistory.i][appHistory.j].t);

  const onExport = useCallback(async () => {
    console.time('export')
    // @ts-ignore: this works...
    const cborBuf = CBOR.encode(appHistory.h) as ArrayBuffer;
    const cborZipBuf = await deflateBuffer(new Uint8Array(cborBuf));
    console.timeEnd('export');
    downloadArrayBuffer(cborZipBuf, "application/cbor", (appState?.view.topPanel.modelName||"untitled") + ".sblog");
  }, [appHistory.h]);

  const onImport = useCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    try {
      const file = e.target.files?.[0];
      if (!file) {
        alert('no file!!');
        return;
      }
      const cborZipBuf = await file.arrayBuffer();
      const cborBuf = await inflateBuf(new Uint8Array(cborZipBuf));
      const h = CBOR.decode(new Uint8Array(cborBuf));
      setAppHistory({h, i: h.length-1, j: h.at(-1).length-1});
      // setPaused(true);
    } catch (e) {
      // @ts-ignore
      alert('import failed!! ' + e.message);
    }
  }, [setAppHistory, setPaused]);

  const onResize = useCallback(() => {
    pushState(({s, c}) => ({
      s,
      c,
      t: Date.now(),
      w: {width: window.innerWidth, height: window.innerHeight},
    }))
  }, [pushState])

  useEffect(() => {
    if (!paused) {
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }
  }, [paused]);

  // The time-function we pass to the app.
  const getNow = useMemo(() => {
    if (paused) return () => cur.t; // time of current snapshot
    else return () => Date.now(); // system time
  }, [paused ? cur.t : Date.now]);

  useShortcuts([
    {keys: ["Ctrl", "s"], action: onExport},
    {keys: ["Ctrl", "o"], action: () => {document.getElementById("fileInput")?.click()}},
  ]);

  if (!paused) {
    return <Col
      onMouseMove={mouseEventHandler}
      onMouseDown={mouseEventHandler}
      onMouseUp={mouseEventHandler}
    >
      <NowContext value={getNow}>
        <PersistentApp appState={appState} setAppState={setAppStateButKeepHistory} />
      </NowContext>
    </Col>
  }

  return (
    <Col>
      <Viewport
        onMouseMove={mouseEventHandler}
        onMouseDown={mouseEventHandler}
        onMouseUp={mouseEventHandler}
        style={{
          display: 'grid',
          placeItems: 'center',
          backgroundColor: 'light-dark(#1b45ff52, rgba(28, 71, 100, 0.377))',
        }}
      >
        <div style={{
          position: 'relative',
          display: 'flex',
          width: cur.w.width,
          height: cur.w.height,
        }}>
          {/* If we are paused, must make the app think the system time is the recorded time: */}
          <NowContext value={getNow}>
            <PersistentApp appState={appState} setAppState={setAppStateButKeepHistory} />
          </NowContext>
          {/* Render recorded cursor */}
          {cur && paused &&
            <div style={{position: 'absolute', left: cur.c.x-4, top: cur.c.y-2, fontSize: 24, pointerEvents: 'none', zIndex: 1000000}}>
              <img src={cursorSVG} width={cur.c.buttons ? 28 : 24}/>
              {cur.c.buttons && <MouseIcon
                left={Boolean(cur.c.buttons & 1)}
                right={Boolean(cur.c.buttons & 2)}
                middle={Boolean(cur.c.buttons & 4)}
                /> || <></>}
            </div>
          }
        </div>
      </Viewport>
      <Hug>
      {paused && cur && <Row style={{alignItems: 'center', backgroundColor: 'var(--background-color)'}}>
        <Hug>app paused</Hug>
        &emsp;
        <Hug>{chunkedLength(appHistory.h)} snapshots</Hug>
        &nbsp;
        <input
          disabled={!paused}
          type="range"
          min={0}
          max={chunkedLength(appHistory.h)-1}
          value={chunkedIdxToFlat(appHistory)}
          onChange={e => {
            const target = Math.round(Number(e.target.value));
            setAppHistory(({h}) => ({
              h,
              ...flatIdxToChunked(target)
            }));
          }}
          // onChange={e => {
          //   const targetTimestamp = Number(e.target.value);
          //   const found = chunkedBinarySearch(
          //     appHistory.h,
          //     {t: Infinity} as AppStateWithCursor,
          //     (s, n) => {
          //       if (targetTimestamp < s.t) {return "toobig"}
          //       else if (targetTimestamp >= n.t) {return "toosmall"}
          //       else if (targetTimestamp - s.t < n.t - targetTimestamp) return "eq-smaller"; else return "eq-bigger";
          //     });
          //   setAppHistory(({h}) => ({
          //     h,
          //     ...found,
          //   }))}}
        />
        <Hug>
          <button disabled={!paused} onClick={togglePaused} title="jump to most recent snapshot and resume app">
            <PlayArrowIcon fontSize="small"/>
            <FiberManualRecordIcon fontSize="small"/>
          </button>
          &nbsp;
          <div title="timestamp of current snapshot">{now.toISOString()}</div>
          &emsp;
          <div title="window size (in CSS pixels) of current snapshot">{cur.w.width}x{cur.w.height}</div>
          &nbsp;
          <button
            title="import recording"
            onClick={() => {document.getElementById("fileInput")?.click()}}>
              <FileUploadIcon fontSize="small"/>
          </button>
          <button
            title="export recording"
            onClick={onExport}>
              <FileDownloadIcon fontSize="small"/>
          </button>
        </Hug>
      </Row>}
      </Hug>
    {/* Hidden input, needed for upload */}
    <input type="file" id="fileInput" hidden onChange={onImport}/>
  </Col>
  );
}
