// icons
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import TableViewIcon from '@mui/icons-material/TableView';
import VisibilityIcon from '@mui/icons-material/Visibility';

import { Dispatch, memo, SetStateAction } from "react";
import { DoubleClickButton } from "../../Components/DoubleClickButton";
import { MoveUpDown } from "../../Components/MoveUpDown";
import { Tooltip } from "../../Components/Tooltip";
import { TwoStateButton } from "../../Components/TwoStateButton";
import { WithSetters } from "../../../util/partial_setter";
import { PropertyCheckResult2 } from "../../SideBar/PropertyCheckResult";
import { PropertyCheckStatus } from "@/mtl-checker/mtl_types";
import { ButtonGroup, Toolbar } from "../../Components/Toolbar";
import { Hug } from '@/frontend/layout/Core';

type PropertyEditorProps = WithSetters<{
  properties: string[],
  activeProperty: number,
  showTable: boolean,
}> & {
  propertyResults: PropertyCheckStatus[] | undefined;
}

export const PropertiesPanel = memo(function PropertiesPanel({
  properties,
  setProperties,
  activeProperty,
  setActiveProperty,
  propertyResults,
  showTable,
  setShowTable,
}: PropertyEditorProps) {
  const disableTable = properties.length === 0;

  return <>
    {properties.map((property, i) => {
      const result = propertyResults && propertyResults[i];
      return <ButtonGroup key={i}>
        {result && <SingleProperty
          i={i}
          state={result}
          property={property}
          isActive={activeProperty === i}
          setActiveProperty={setActiveProperty}
          setProperties={setProperties}
        />}
        <Hug>
          {/* @ts-ignore */}
          <MoveUpDown i={i} ls={properties} setter={setProperties}/>
          <DoubleClickButton
            tooltip="delete this property"
            onDoubleClick={() => setProperties(properties => properties.toSpliced(i, 1))}
            align="right">
            <DeleteOutlineIcon fontSize="small"/>
          </DoubleClickButton>
        </Hug>
      </ButtonGroup>;
    })}
    <Toolbar>
    <ButtonGroup style={{flexGrow: 8}}>
      <button onClick={() => setProperties(properties => [...properties, ""])} style={{flexGrow:1}}>
        <AddIcon fontSize="small"/> add property
      </button>
    </ButtonGroup>
    <ButtonGroup>
      <Tooltip tooltip="show table view">
        <TwoStateButton active={showTable} onClick={() => setShowTable(s => !s)} disabled={disableTable}>
          <TableViewIcon fontSize='small'/>
          Table
        </TwoStateButton>
      </Tooltip>
      <Tooltip tooltip='see MTL examples' align='right'>
        <button onClick={() => window.open("https://github.com/mvcisback/py-metric-temporal-logic/blob/ceb2567ef90f3bd5d7a8d607806a9d2e7021639e/README.md#string-based-api", "_blank")?.focus()}><HelpOutlineIcon fontSize='small'/> help</button>
      </Tooltip>
    </ButtonGroup>
    </Toolbar>
  </>
});

const SingleProperty = memo(function SingleProperty({i, state, property, isActive, setActiveProperty, setProperties}: {
  i: number,
  state: PropertyCheckStatus,
  property: string,
  isActive: boolean,
  setActiveProperty: (i: number) => void,
  setProperties: Dispatch<SetStateAction<string[]>>,
}) {
  const error = state && state.kind === "nok" && state.errorMsg || "";
  return <>
    <Hug>
      P{i}
      {true && <PropertyCheckResult2 state={state} />}
      <Tooltip tooltip="see in panel: execution traces" align="left">
        <TwoStateButton active={isActive} onClick={() => setActiveProperty(isActive ? -1 : i)}>
          <VisibilityIcon fontSize="small"/>
        </TwoStateButton>
      </Tooltip>
    </Hug>
    <Tooltip
      tooltip={error}
      align='left'
      error={true}
      showWhen='hover'
      >
      <input
        className={error && "error" || ""}
        type="text"
        style={{flexGrow: 1, backgroundColor: error ? 'var(--error-bg-color)' : undefined}}
        value={
          property
          // .replaceAll('G', '□')
          // .replaceAll('F', '◇')
          // .replaceAll('X', '○')
        }
        size={1}
        onChange={e => setProperties(properties => properties.toSpliced(i, 1, e.target.value))} 
        placeholder='write MTL property...'
      />
    </Tooltip>
  </>;
});
