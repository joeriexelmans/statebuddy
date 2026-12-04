import { monotonicPrefix } from "@/util/array_utils";
import { useEffect, useMemo, useState } from "react";

type StateType<T> = {
  n: number,
  list: T[],
};

function whatToKeep<T>({n, list: prevList}: StateType<T>, list: T[]) {
  return (list === prevList) ? n : monotonicPrefix(prevList, list);
}

const CHUNK_SIZE = 20;

export function useProgressiveList<T>(list: T[]) {
  const [state, setState] = useState({n: 0, list});

  const N = whatToKeep(state, list);

  useEffect(() => {
    if (N >= list.length && list === state.list) return;
    const id = requestAnimationFrame(() => {
      setState(prev => {
        // if (prev.n >= )
        return ({
        list,
        n: Math.min(
          whatToKeep(prev, list) + CHUNK_SIZE,
          // list.length,
        ),
      })})
    });
    return () => cancelAnimationFrame(id);
  }, [N, list]);

  // console.log({N, state});

  return useMemo(() => list.slice(0, N), [list, N]);
}
