import { HTMLAttributes, PropsWithChildren, ReactNode, useState } from "react";

import classes from "./Tooltip.module.css";

export type TooltipProps = {
  tooltip?: string | ReactNode,
  align?: 'center' | 'left' | 'right';
  fullWidth?: boolean,
  error?: boolean,
  above?: boolean,
  showWhen?: 'hover' | 'focus' | 'always';
}

export function Tooltip({tooltip, children, align, fullWidth, error, above, showWhen, style}: PropsWithChildren<TooltipProps> & HTMLAttributes<Element>) {
  const [hidden, setHidden] = useState(false);
  return <span className={[
    classes.tooltipOuter,
    ...[align !== undefined ? [classes[align]] : []],
    ...[fullWidth ? [classes.fullWidth] : []],
    ...[error ? [classes.error] : []],
    ...[above ? [classes.above] : []],
    ...[showWhen === undefined ? [classes.onhover] : [classes['on'+showWhen]]],
  ].join(' ')}

                            // + (align !== undefined ? align : "")
                            // + (fullWidth ? " fullWidth" : "")
                            // + (error ? " error" : "")
                            // + (above ? " above" : "")
                            // + (showWhen === undefined ? " onhover" : " on"+showWhen)}
                style={style}
                onMouseEnter={() => setHidden(false)}
              >
    {children}
    {!hidden && tooltip && <div className={classes.blurOnHover} onClick={() => setHidden(true)}>
      <div className={classes.tooltipArrow}/>
      <div className={classes.tooltipInner}>
        {tooltip}
      </div>
    </div>}
  </span>;
}
