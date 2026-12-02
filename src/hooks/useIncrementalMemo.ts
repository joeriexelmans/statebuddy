import { useCallback, useRef } from "react";

// Incremental memoization function that computes an output based on an input. The function also has access to the previous input and the previous output, which it can use to (optionally) compute the new output more efficiently.
export function useIncrementalMemo<I, O>(
  computeIncremental: (oldInput: I, newInput: I, oldOutput: O) => O,
  initial: (input: I) => O,
) {
  const ref = useRef<{input: I, output: O}>(undefined);
  
  return useCallback((newInput: I) => {
    let newOutput;
    if (ref.current === undefined) {
      newOutput = initial(newInput);
    }
    else {      
      newOutput = computeIncremental(ref.current.input, newInput, ref.current.output);
    };
    ref.current = {input: newInput, output: newOutput};
    return newOutput;
  }, [ref, computeIncremental, initial]);
}
