import { Col, Hug, Row } from "@/frontend/layout/Core";
import { CSSProperties, Dispatch, HTMLAttributes, PropsWithChildren, ReactNode, SetStateAction, useRef } from "react";
import classes from "./MyDetails.module.css";

export type MyDetailsProps = {
  open: boolean,
  setOpen: Dispatch<SetStateAction<boolean>>,
}

// I gave up trying to render with native <details> and <summary> because there were too many "surprises".
// Root problem is that the browser already implements open/close and React has to "fight" it.
// So we just 'emulate' it with flexbox.
export function MyDetails({className, summary, open, setOpen, children, style, ...rest}: PropsWithChildren<{summary: ReactNode} & MyDetailsProps> & HTMLAttributes<HTMLDivElement>) {
  return <Col className={classes.myDetails + (open?(' ' + classes.open):'') + ' ' + className} style={style} {...rest}>
    <Hug>
      <Row
        className={classes.mySummary}
        style={{justifyContent: 'start', ...style}}
        onMouseDown={e => {e.button === 0 && setOpen(o => !o) || e.stopPropagation()}}
      >
        <Hug style={{paddingLeft: '0.1em', paddingRight: '0.2em'}}>{open ? '▾' : '▸'}</Hug>
        <Row>{summary}</Row>
      </Row>
    </Hug>
    {open && children}
  </Col>;
}
