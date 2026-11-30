import { memo } from "react";
import { ButtonGroup, Toolbar } from "../../../Components/Toolbar";
import { ToolSelect } from "./ToolSelect";
import { ToggleView } from "./ToggleView";
import { ZoomButtons } from "./ZoomButtons";
import { ViewState } from "../../../migrations/v2_types";
import { DeepSetter } from "../../../../util/partial_setter";

export const ModeToolbar = memo(function ViewToolbar({
  KeyInfo,
  view,
  setView,
}: {
  KeyInfo: any,
  view: ViewState,
  setView: DeepSetter<ViewState>,
}) {
  return <Toolbar>
    {/* insert rountangle / arrow / ... */}
    <ButtonGroup>
      <ToolSelect
        mouseMap={view.topPanel.mouseMap}
        setMouseMap={setView.setTopPanel.setMouseMap}
        showKeys={view.visibility.keys}
      />
    </ButtonGroup>

    {/* zoom */}
    <ButtonGroup>
      <ZoomButtons
        showKeys={view.visibility.keys}
        zoom={view.topPanel.zoom}
        setZoom={setView.setTopPanel.setZoom}/>
    </ButtonGroup>

    {/* show/hide find/replace, debug */}
    <ButtonGroup>
      <ToggleView
        KeyInfo={KeyInfo}
        visibility={view.visibility}
        setVisibility={setView.setVisibility}
      />
    </ButtonGroup>
  </Toolbar>
});
