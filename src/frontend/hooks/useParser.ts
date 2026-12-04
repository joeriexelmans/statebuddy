import { useMemo } from "react";
import { computeTopology, topologiesEqual } from "@/languages/statecharts/parser/detect_topology";
import { parseStatechart } from "@/languages/statecharts/parser/parser";
import { useCustomMemo } from "@/hooks/useCustomMemo";
import { DeclaredInput } from "../App/migrations/v4_types";
import { VisualEditorState } from "../App/VisualEditor/VisualEditor.state";
import { arraysEqual } from "@/util/is_equal";

export function useParser(
  editorState: VisualEditorState,
  declaredInputs: DeclaredInput[],
  declaredOutputs: string[],
) {
  // Re-compute the topology whenever there is any change to the concrete syntax.
  // This is quite fast because it's quite optimized and internally shit is memoized as well.
  const topology = useMemo(() => computeTopology(editorState), [editorState]);

  // Custom memo to only call the parser after either the topology changes, or when there is a sufficient change to the concrete syntax (e.g., an AND-state becoming an OR-state).
  // This stage of parsing is fast (so no problem here), but we don't want to trigger a re-render of everything that depends on the abstract syntax, because that is A LOT and it is SLOW.
  const [abstractSyntax, syntaxErrors] = useCustomMemo(
    () => {
      const [abstractSyntax, syntaxErrors] = parseStatechart(topology);

      // explicitly declared in/out events are added to the abstract syntax's list of in/out events
      // abstractSyntax.inputEvents = abstractSyntax.inputEvents.union(new Set(declaredInputs.map(i => i.event)));
      // abstractSyntax.outputEvents = abstractSyntax.outputEvents.union(new Set(declaredOutputs.map(out => out.event)));
      return [abstractSyntax, syntaxErrors] as const;
    },

    // dependencies:
    [topology, declaredInputs, declaredOutputs] as const,

    // custom compare fn:
    ([prevTopo, prevDeclaredInputs, prevDeclaredOutputs], [nextTopo, nextDeclaredInputs, nextDeclaredOutputs]) => {
      if (!arraysEqual(prevDeclaredInputs, nextDeclaredInputs, (a, b) => a.event === b.event)) return false;
      if (prevDeclaredOutputs !== nextDeclaredOutputs) return false;
      return topologiesEqual(prevTopo, nextTopo);
  });

  return useMemo(() => ({
    topology,
    abstractSyntax,
    syntaxErrors,
  }), [topology, abstractSyntax, syntaxErrors]);
}
