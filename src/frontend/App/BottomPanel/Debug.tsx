import CloseIcon from '@mui/icons-material/Close';
import { Tooltip } from "../Components/Tooltip";
import { DeepSetter, Setters } from "../../util/partial_setter";
import { GRID_CELL_SIZE } from '../parameters';
import { useState } from 'react';
import { DoubleClickButton } from '../Components/DoubleClickButton';
import { DebugState } from '../migrations/v1_types';
import { ButtonGroup, Label, Toolbar } from '../Components/Toolbar';
import { Hug, Row } from '@/frontend/layout/Core';

type DebugProps = {
  state: DebugState,
  setState: DeepSetter<DebugState>,
  onHide: () => void,
};

export function DebugPanel({
  state: {showBBox, showGrid, showCells, showIDs},
  setState: {setShowBBox, setShowCells, setShowGrid, setShowIDs},
  onHide: hide,
}: DebugProps) {
  const [crash, setCrash] = useState(false);
  if (crash) {
    throw new Error("Crashed!");
  }
  return <Toolbar spread>
    <Toolbar>
      <Toolbar>
        <Tooltip tooltip='Show unique identifiers on shapes.' align='left' above>
          <Label>
            <input type="checkbox"
              checked={showIDs}
              onChange={e => setShowIDs(e.target.checked)}
              />
              UIDs
          </Label>
        </Tooltip>

        <Tooltip tooltip='Every shape has a "fat" bounding box. Only if the "fat" bounding boxes of two shapes overlap, can there be an interaction between them.' align='left' above>
        <Label>
          <input type="checkbox"
            checked={showBBox}
            onChange={e  => setShowBBox(e.target.checked)} 
            />
          bounding boxes
        </Label>
        </Tooltip>

        <Tooltip tooltip='The entire canvas is conceptually partitioned into a grid of equally sized cells. Every shape occupies those cells of the grid that overlap with its fat bounding box. We maintain a (sparse) mapping from every cell to a list of shapes occupying that cell. Only when two shapes occupy the same cell, do we check for interactions (e.g., an arrow connecting to the side of a rountangle). This simple trick greatly speeds up "connectedness" and "insideness" detection compared to naively checking every pair of shapes.' align='left' above>
          <Label>
            <input type="checkbox"
              checked={showGrid}
              onChange={e  => {setShowGrid(e.target.checked); setShowCells(e.target.checked)}} 
              />
            grid
          </Label>
        </Tooltip>
      </Toolbar>

      <Tooltip tooltip='This is a hardcoded parameter. Too small a value results in too many "buckets" (degrading performance). Too large a value and many shapes will occupy the same buckets (also degrading performance)' above>
        <Label>
          cell size
          {/* &nbsp; */}
          <input
            type="text"
            disabled={true}
            value={GRID_CELL_SIZE}
            readOnly={true}
            style={{width: 56, cursor: 'not-allowed'}}
            />
        </Label>
      </Tooltip>

      <DoubleClickButton
        onDoubleClick={() => setCrash(true)}
        tooltip="crash the application"
        above
      >
        CRASH!
      </DoubleClickButton>
    </Toolbar>

    <Tooltip tooltip="hide" above={true}>
      <button
          type="button" // <-- prevent form submission on click
          onClick={hide}
          style={{width: 50}}
          >
        <CloseIcon fontSize="small"/>
      </button>
    </Tooltip>
  </Toolbar>;
}
