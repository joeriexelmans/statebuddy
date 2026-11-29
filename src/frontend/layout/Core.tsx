import { Children, createContext, useContext, useId, type CSSProperties, type HTMLAttributes, type PropsWithChildren } from "react";

import classes from "./Layout.module.css";

type DivWithChildren = PropsWithChildren<HTMLAttributes<HTMLDivElement>>;

// To use LayoutBuddy, you must wrap your DOM tree in LayoutBuddy.
// The reason is that I don't like "global CSS" (or anything global, for that matter).
export function LayoutBuddy({children}: DivWithChildren) {
  return <div className={classes.layoutBuddy}>
    {children}
  </div>
}

type WrapType = boolean | CSSProperties['flexWrap'];
type StackProps = {wrap?: WrapType} & DivWithChildren;

function expandWrap(wrap: WrapType) {
  return wrap === true ? "wrap" : wrap === false ? undefined : wrap;
}

export function Row({children, wrap, style, ...rest}: StackProps) {
  return <div
    className={classes.row}
    style={{flexWrap: expandWrap(wrap), ...style, }}
    {...rest}
  >
    {children}
  </div>
}
export function Column({children, wrap, style, ...rest}: StackProps) {
  return <div
    className={classes.column}
    style={{flexWrap: expandWrap(wrap), ...style, }}
    {...rest}
  >
    {children}
  </div>
}

// Divide space equally among children
export function Equally({children}: DivWithChildren) {
  return <>
    {Children.map(children, child =>
      <div className={classes.equally}>
        {child}
      </div>)}
  </>
}


type SizedProps =  {
  w?: CSSProperties['width'],
  h?: CSSProperties['height'],
} & DivWithChildren;

export function SizeHint({w, h, children, style, ...rest}: SizedProps) {
  return <div
    className={classes.sizeHint}
    style={{width: w, height: h, ...style, }}
    {...rest}
  >
    {children}
  </div>
}
export function Confine({w, h, children, style, ...rest}: SizedProps) {
  return <div
    className={classes.confine}
    style={{ maxWidth: w, maxHeight: h, ...style, }}
    {...rest}
  >
    {children}
  </div>
}
export function Occupy({w, h, children, style, ...rest}: SizedProps) {
  return <div
    className={classes.occupy}
    style={{minWidth: w, minHeight: h, ...style}}
    {...rest}
  >
    {children}
  </div>
}

export function Hug({children, ...rest}: DivWithChildren) {
  return <div
    className={classes.hug}
    {...rest}
  >
    {children}
  </div>
}


export function Viewport({children, ...rest}: DivWithChildren) {
  return <div className={classes.viewport} {...rest}>
    {children}
  </div>
}
export function ViewportInline({children, ...rest}: DivWithChildren) {
  return <div className={classes.viewport + ' ' + classes.inline} {...rest}>
    {children}
  </div>
}

const AnchorContext = createContext<string|null>(null);

export function Anchor({children, style, ...rest}: DivWithChildren) {
  const id = useId();
  return <span
    style={{
      anchorName: `--${id}`,
      width: 'fit-content',
    }}
    {...rest}
  >
    <AnchorContext value={id}>
      {children}
    </AnchorContext>
  </span>
}


export function Attach({children, style, p, ...rest}: DivWithChildren & {p: CSSProperties['positionArea']}) {
  const id = useContext(AnchorContext);
  return <div
    style={{
      position: 'fixed',
      positionAnchor: `--${id}`,
      positionArea: p,
      ...style,
    }}
    {...rest}
  >
    {children}
  </div>
}
