import { HTMLAttributes, PropsWithChildren, ReactNode, useState } from "react";

import classes from "./Tooltip.module.css";
import { Hug, Row } from "@/frontend/layout/Core";

export type TooltipProps = {
  tooltip?: string | ReactNode,
  align?: 'center' | 'left' | 'right';
  error?: boolean,
  above?: boolean,
  showWhen?: 'hover' | 'focus' | 'always';
}

export function Tooltip({tooltip, children, align, error, above, showWhen, style}: PropsWithChildren<TooltipProps> & HTMLAttributes<Element>) {
  const [hidden, setHidden] = useState(false);
  // return children;
  return <span
    className={[
      classes.tooltipOuter,
      ...[align !== undefined ? [classes[align]] : []],
      ...[error ? [classes.error] : []],
      ...[above ? [classes.above] : []],
      ...[showWhen === undefined ? [classes.onhover] : [classes['on'+showWhen]]],
    ].join(' ')}
    style={style}
    onMouseEnter={() => setHidden(false)}
  >
    {children}
    {!hidden && tooltip &&
      <span className={classes.blurOnHover} onClick={() => setHidden(true)}>
        <div className={classes.tooltipArrow}/>
        <div className={classes.tooltipInner}>
          {tooltip}
        </div>
      </span>}
  </span>;
}
