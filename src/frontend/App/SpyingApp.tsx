import { downloadArrayBuffer } from "@/frontend/util/download_file";
import { useShortcuts } from "@/hooks/useShortcuts";
import { deflateBuffer, inflateBuf } from "@/util/deflate";
import { diffJSON } from "@/util/json_diff";
import FiberManualRecordIcon from '@mui/icons-material/FiberManualRecord';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import SaveIcon from '@mui/icons-material/Save';
import { Encoder } from "cbor-x";
import { ChangeEvent, MouseEvent, SetStateAction, useCallback, useEffect, useMemo, useState } from "react";
import cursorSVG from "../assets/cursor.svg";
import { Col, Hug, Row, Viewport } from "../layout/Core";
import { AppState } from "./App.state";
import { ButtonGroup, Toolbar } from "./Components/Toolbar";
import { NowContext } from "./NowContext";
import { PersistentApp } from "./PersistentApp";
import { MouseIcon } from "./TopPanel/MouseIcon";

import * as PL from "../../util/persistent_list";
import { makeCachedStore } from "@/serializer/cache";
import { blake3hash } from "@/serializer/hash/blake3";
import { makeInMemoryStore } from "@/serializer/store/memory";
import { PRIM_SHAPES } from "@/serializer/common";

const store = makeInMemoryStore(blake3hash)

const CBOR = new Encoder({
  structuredClone: true,
  // useRecords: true, // <-- no difference in size, not compatible with other CBOR implementations
  // pack: true, // <-- packing only slightly reduces encoded size, and if we DEFLATE the resulting buffer, there is no difference!
});

type AppSnapshot = {
  s: AppState | undefined,
  c: {x: number, y: number, buttons: number}, // <-- cursor state
  w: {width: number, height: number}, // <-- window inner size
  t: number, // Unix timestamp
}

type SpyingAppState = {
  h: PL.List<AppSnapshot>,
  idx: number,
  paused: boolean,
}

const appStart = Date.now();

export function SpyingApp() {
  const [state, setState] = useState<SpyingAppState>({
    h: PL.from<AppSnapshot>({
        s: undefined,
        c: {x:-100, y:-100, buttons:0},
        w: {width:window.innerWidth, height:window.innerHeight},
        t: appStart,
      }),
    idx: 0,
    paused: false,
  });

  const appState = PL.get(state.h, state.idx)?.s;

  const togglePaused = useCallback(() => {
    setState(({h, idx, paused}) => {
      const toggled = {
        h,
        paused: !paused,
        idx: paused ? h.len-1 : idx,
      };
      if (!toggled.paused && (window.innerWidth !== PL.last(h)?.w.width || window.innerHeight !== PL.last(h)?.w.height)) {
        // special case: window was resized while we were paused
        return append(makeResizedState)(toggled);
      }
      return toggled;
    });
  }, [setState]);

  const [_escTimeout, setEscTimeout] = useState<NodeJS.Timeout|null>(null);
  const onKeyDown = useCallback((e: globalThis.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      setEscTimeout(timeout => {
        if (timeout === null) {
          return setTimeout(() => {
            togglePaused();
          }, 200);
        }
        return timeout;
      })
    }
  }, [setEscTimeout]);
  
  const onKeyUp = useCallback((e: globalThis.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      setEscTimeout(timeout => {
        if (timeout !== null) {
          clearTimeout(timeout);
        }
        return null;
      });
    }
  }, [setEscTimeout]);
  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  const pushAppState = useCallback((value: SetStateAction<AppState|undefined>) => {
    setState(state => {
      const {h, idx, paused} = state;
      if (paused) return state;
      
      if (idx !== h.len-1) return state;

      const t = Date.now();
      const oldState = PL.last(h)!;
      let newAppState;
      if (typeof value === 'function') {
        newAppState = value(oldState.s!);
      }
      else {
        newAppState = value;
      }
      const newState = {s: newAppState, c: oldState.c, t, w: oldState.w};
      const diff = diffJSON(oldState.s, newState.s);
      if (diff.kind === "nochange") return state;
      else {
        const newH = PL.push(h, newState);
        return {
          h: newH,
          idx: newH.len-1,
          paused,
        };
      }
    })
  }, [setState]);

  const pushSnapshot = useCallback((fn: (prev: AppSnapshot) => AppSnapshot) => {
    setState(append(fn));
  }, [setState]);

  const append = useCallback((fn: (prev: AppSnapshot) => AppSnapshot) => {
    return (state: SpyingAppState) => {
      if (state.paused) return state;
      const l = PL.last(state.h)!;
      const next = fn(l);
      return {
        ...state,
        h: PL.push(state.h, next),
        idx: state.idx+1,
      };
    };
  }, []);

  const mouseEventHandler = useCallback((e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect(); // the DOM node on which the mouse event listener is registered
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const c = {x, y, buttons: e.buttons};
    
    pushSnapshot(last => ({
      s: last.s,
      c,
      t: Date.now(),
      w: last.w,
    }));
  }, [pushSnapshot]);

  const makeResizedState = useCallback(({s, c}: AppSnapshot) => {
    return {
      s,
      c,
      t: Date.now(),
      w: {width: window.innerWidth, height: window.innerHeight},
    };
  }, [])

  const onResize = useCallback(() => {
    pushSnapshot(makeResizedState);
  }, [pushSnapshot]);

  const now = new Date(PL.last(state.h)!.t);

  const onExport = useCallback(async () => {
    console.time('export')
    // @ts-ignore: this works...
    const cborBuf = CBOR.encode(state.h) as ArrayBuffer;
    const cborZipBuf = await deflateBuffer(new Uint8Array(cborBuf));
    console.timeEnd('export');
    downloadArrayBuffer(cborZipBuf, "application/cbor", (appState?.view.topPanel.modelName||"untitled") + ".sblog3");
  }, [state]);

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
      console.log(h);
      
      // const flattened = h.flatMap(arr => arr); 
      setState({h, idx: h.len-1, paused: true});
    } catch (e) {
      // @ts-ignore
      alert('import failed!! ' + e.message);
      throw e;
    }
  }, [setState]);

  useEffect(() => {
    if (!state.paused) {
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }
  }, [state.paused]);

  const [stored, setStored] = useState<Promise<[Uint8Array<ArrayBuffer>,SpyingAppState]>|null>(null);
  useShortcuts([
    {keys: ["9"], action: () => {
      // @ts-ignore
      setStored(async (prev) => {
        const hash = store.pin(state);
        console.log('stored', hash.toHex());
        
        const restored = await store.get(hash);
        console.log('restored', {restored});
        console.log('deleteing ...');
        
        store.unpin(hash);

        

        // // console.log(getShape(state));
        // const {buf, m} = writeRoot(state)(PRIM_SHAPES.ANY);
        // console.log(
        //   {buf, m}
        // );
        // const restored = await readRoot(buf, PRIM_SHAPES.ANY, async (hash) => {
        //   const hex = hash.toHex();
        //   const found = m.get(hex);
        //   if (found) return found.buf;
        //   throw new Error("hash not found!! " + hex);
        // });
        // console.log(
        //   restored
        // );
        // const header = getHeader(state, []);
        // console.log(header)
        // console.log(parseHeader(new ByteReader(header)));
        return state;
        // const thirtyDays = new Date();
        // thirtyDays.setDate(thirtyDays.getDate() + 30);
        // let prevBuf, prevState;
        // if (prev) {
        //   [prevBuf, prevState]= await prev;
        // }
        // if (prevState !== state) {
        //   const stored = await store.put(state, thirtyDays);
        //   console.log('stored:', stored);
        //   const restored = await store.get(stored);
        //   console.log('restored:', restored);
        //   const snapshot = await store.exportClosureSnapshot(stored);
        //   const stats = statsCSV(snapshot);
        //   const csv = (
        //     'numDeps;count\n'+stats.dpBuckets
        //     +'\n\nbyteLen;count\n'+stats.lenBuckets
        //     +'\n\nrefCount;count\n'+stats.rcBuckets
        //   );
        //   console.log(csv);

        //   if (prevBuf) {
        //     console.log('forgetting...');
        //     store.forget(prevBuf);
        //     console.log('forgotten!');
        //   }
        //   return [stored, state];
        // }
        // return [prevBuf, prevState];
      })
    }},
  ]);

  const cur = PL.get(state.h, state.idx)!;

  // The time-function we pass to the app.
  const getNow = useMemo(() => {
    if (state.paused) return () => cur.t; // time of current snapshot
    else return () => Date.now(); // system time
  }, [state.paused ? cur.t : Date.now]);

  useShortcuts([
    {keys: ["Ctrl", "s"], action: onExport},
    {keys: ["Ctrl", "o"], action: () => {document.getElementById("fileInput")?.click()}},
  ]);

  return (
    <Col style={{
            backgroundColor: 'var(--tooltip-bg-color)',
            color: 'var(--tooltip-fg-color)',
    }}>
      {/* the app */}
      <Viewport
        style={{
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <div
          style={{
            position: 'relative',
            display: 'flex',
            width: state.paused ? cur.w.width : '100%',
            height: state.paused ? cur.w.height : '100%',
            backgroundColor: 'var(--background-color)',
            color: 'var(--text-color)',
          }}
          onMouseMove={mouseEventHandler}
          onMouseDown={mouseEventHandler}
          onMouseUp={mouseEventHandler}
        >
          {/* If we are paused, must make the app think the system time is the recorded time: */}
          <NowContext value={getNow}>
            <PersistentApp
              appState={appState}
              setAppState={pushAppState}
            />
          </NowContext>
          {/* Render recorded cursor */}
          {cur && state.paused &&
            <div style={{position: 'absolute', left: cur.c.x-4, top: cur.c.y-2, fontSize: 24, pointerEvents: 'none', zIndex: 1000000}}>
              <img src={cursorSVG} width={24}/>
              {cur.c.buttons && <MouseIcon
                left={Boolean(cur.c.buttons & 1)}
                right={Boolean(cur.c.buttons & 2)}
                middle={Boolean(cur.c.buttons & 4)}
                /> || <></>}
            </div>
          }
        </div>
      </Viewport>

      {/* slider at the bottom */}
      {state.paused && <Hug>
        {state.paused && cur &&
          <Toolbar style={{
            alignItems: 'center',
          }}>
            <Hug>app paused &mdash; long press&nbsp;<kbd>Esc</kbd>&nbsp;to resume</Hug>
            <input
              disabled={!state.paused}
              type="range"
              min={0}
              max={state.h.len - 1}
              value={state.idx}
              onChange={e => {
                const target = Math.round(Number(e.target.value));
                setState(state => ({...state, idx: target}));
              }}
              style={{
                accentColor: 'var(--statusbar-error-bg-color)',
                
              }}
            />
            <Hug>snapshot {state.idx}/{state.h.len} </Hug>
            <Toolbar hug>
              <Row title="timestamp of current snapshot">{now.toISOString()}</Row>
              <Row title="window size (in CSS pixels) of current snapshot">{cur.w.width}x{cur.w.height}</Row>
              <ButtonGroup>
              <button onClick={togglePaused}>
                <FiberManualRecordIcon fontSize="small"/>
                resume</button>
              <button
                title="import recording"
                onClick={() => {document.getElementById("fileInput")?.click()}}>
                  <FolderOpenIcon fontSize="small"/>
                  open
              </button>
              <button
                title="export recording"
                onClick={onExport}>
                  <SaveIcon fontSize="small"/>
                  save
              </button>
              </ButtonGroup>
          </Toolbar>
        </Toolbar>}
        {/* Hidden input, needed for upload */}
        <input type="file" id="fileInput" hidden onChange={onImport}/>
      </Hug>}
    </Col>
  );
}
