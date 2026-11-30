import { memo, useCallback } from "react";
import { UndoCallbacks } from "../../../../../hooks/useUndo";
import { rotateSelection } from "../../../VisualEditor/transformations/rotate";
import { VisualEditorState } from "../../../VisualEditor/VisualEditor.state";
import { ButtonGroup, Toolbar } from "../../../Components/Toolbar";
import { CopyPasteButtons, PasteCallback } from "./CopyPasteButtons";
import { RotateButtons } from "./RotateButtons";
import { UndoRedoButtons } from "./UndoRedoButtons";
import { SyntaxStateV4 } from "@/frontend/App/migrations/v4_types";
import { Hug } from "@/frontend/layout/Core";

type EditorToolbarProps = {
  KeyInfo: any,
  syntax: SyntaxStateV4,
  historyCallbacks: UndoCallbacks<VisualEditorState>,
  paste: PasteCallback,
}

export const EditorToolbar = memo(function EditorToolbar({syntax, KeyInfo, historyCallbacks, paste}: EditorToolbarProps) {
  return <Toolbar hug>
    {/* undo / redo */}
    <ButtonGroup>
      <UndoRedoButtons
        KeyInfo={KeyInfo}
        historyCallbacks={historyCallbacks}
        historyLength={syntax.editorState.history.length}
        futureLength={syntax.editorState.future.length}
      />
    </ButtonGroup>

    {/* copy / paste */}
    <ButtonGroup>
      <CopyPasteButtons
        // @ts-ignore
        KeyInfo={KeyInfo}
        current={syntax.editorState.current}
        commit={historyCallbacks.commit}
        paste={paste}
      />
    </ButtonGroup>

    {/* rotate */}
    <ButtonGroup>
      <RotateButtons
        disabled={syntax.editorState.current.selection.size === 0}
        onRotate={useCallback((direction: "ccw"|"cw") =>
          historyCallbacks.commit(editorState =>
            rotateSelection(editorState, direction)),
          [historyCallbacks.commit])}
      />
    </ButtonGroup>
  </Toolbar>
});
