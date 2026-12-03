import { Children, HTMLAttributes, PropsWithChildren } from "react";

import classes from "./Toolbar.module.css";
import { Hug, Row } from "@/frontend/layout/Core";

type ToolbarProps = PropsWithChildren<HTMLAttributes<HTMLDivElement>> & {
  hug?: boolean,
}

// A <label> for use within toolbars
export function Label({children, style, ...rest}: PropsWithChildren<HTMLAttributes<HTMLLabelElement>>) {
  return <label
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: '0.5ch',
      ...style,
    }}
    {...rest}
  >
    {children}
  </label>
}

// A row of buttons that doesn't wrap
// No gaps between buttons, and rounded outer edges
export function ButtonGroup({hug, children, style, ...rest}: ToolbarProps) {
  return <Row
    className={classes.buttonGroup}
    style={{
      flexGrow: hug ? 0 : undefined,
      alignItems: 'center',
      ...style,
    }}
    {...rest}>
    {children}
  </Row>
}

// What I call a 'Toolbar' is really just a wrapping Row with wide gaps between its elements...
// A row of (typically) button groups with gaps in between the groups.
// Will wrap where the gaps are.
export function Toolbar({hug, spread, children, style, ...rest}: ToolbarProps & {spread?: boolean}) {
  return <Row
    className={classes.toolbar}
    style={{
      flexGrow: hug ? 0 : undefined,
      justifyContent: spread ? 'space-between' : undefined,
      flexWrap: 'wrap',
      columnGap: '2em',
      alignItems: 'center',
      ...style,
    }}
    {...rest}>
    {spread ? Children.map(children, child => <Hug>{child}</Hug>) : children}
  </Row>;
  // return <div className={styles.toolbar} {...rest}>
  //   {children}
  // </div>
}
