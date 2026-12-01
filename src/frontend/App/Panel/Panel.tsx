import { memo, MouseEventHandler, ReactNode, useMemo } from "react";
import { MoveUpDown } from "../Components/MoveUpDown";
import { DeepSetter, makePartialArraySetter, makePartialSetter, WithSetters } from "../../util/partial_setter"
import { GlobalProps, PanelItem, panelItemInfo, panelTypes } from "./PanelItem"
import { PanelType } from "../migrations/v1_types";
import CloseIcon from '@mui/icons-material/Close';
import { ExpandablePanelItemState } from "../migrations/v1_types";
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { Tooltip } from "../Components/Tooltip";
import { MyDetails } from "../Components/MyDetails";
import { useDetectChange } from "@/hooks/useDetectChange";
import { Col, Hug, Row, Viewport } from "@/frontend/layout/Core";

type PanelProps = {
  items: ExpandablePanelItemState[],
  setItems: DeepSetter<ExpandablePanelItemState[]>,
  globalProps: GlobalProps,
}

const grows: {[K in PanelType]?: boolean} = {
  "execution traces": true,
};

export const Panel = memo(function Panel({items, setItems, globalProps}: PanelProps) {
  const onAddPanel = (type: string) => {
    if (panelTypes.includes(type as PanelType)) {
      setItems(items => [...items, {
        type: type as PanelType,
        expanded: true,
      }]);
    }
  };
  const setters = useMemo(() => items.map((_, i) => makePartialArraySetter(setItems, i)), [items]);
  return <Col style={{justifyContent: 'space-between'}}>
    <Viewport style={{}}>
      {items.map((item, i) => {
        return <ExpandablePanelItem
          key={item.type} // <-- every panel type can only occur once in each panel
          state={item}
          setState={setters[i]}
          globalProps={globalProps}
          // if a button is clicked, stop the 'click' event propagation
          // this prevents the <MyDetails> the button sits in from opening/closing
          extraButtons={<Hug onMouseDown={stopPropagation}>
            {/* @ts-ignore */}
            <MoveUpDown i={i} ls={items} setter={setItems}/>
            <button onClick={() => {setItems(items => items.toSpliced(i, 1))}}>
              <CloseIcon fontSize="small"/>
            </button>
          </Hug>}
        />;
      })}
    </Viewport>

    <Hug>
      <select value={0} onChange={e => onAddPanel(e.target.value)}>
        <option key={'add-panel...'} value={0} disabled>add panel...</option>
        {panelTypes
          .filter(t => !items.some(item => item.type === t))
          .map(t => <option value={t} key={t}>{t}</option>)}
      </select>
    </Hug>
  </Col>;
});

type ExpandablePanelItemProps = WithSetters<{
  state: ExpandablePanelItemState,
}> & {
  extraButtons: ReactNode,
  globalProps: GlobalProps,
}

import detailsCSS from "@/frontend/App/Components/MyDetails.module.css";

export function ExpandablePanelItem({state, setState, globalProps, extraButtons}: ExpandablePanelItemProps) {
  const setExpanded = useMemo(() => makePartialSetter(setState, 'expanded'), [setState]);
  const info = panelItemInfo({type: state.type, globalProps, isExpanded: state.expanded});
  return <MyDetails
    open={state.expanded}
    setOpen={setExpanded}
    style={{flexGrow: grows[state.type] ? 1 : 0}}
    summary={<>
      <div>
        {state.type}
        {info && <>&nbsp;<Tooltip tooltip={info} align="left">
            <WarningAmberIcon fontSize="small" style={{color: 'var(--error-color)'}}/>
          </Tooltip></>}
      </div>
      <Hug className={detailsCSS.visibleOnHover}>{extraButtons}</Hug>
    </>}
  >
    <PanelItem type={state.type} globalProps={globalProps} isExpanded={state.expanded}/>
  </MyDetails>
}

const stopPropagation: MouseEventHandler<any> = (e) => {
  e.stopPropagation();
}
