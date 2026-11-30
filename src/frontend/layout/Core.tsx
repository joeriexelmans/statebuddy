import { Children, createContext, Ref, useContext, useId, type CSSProperties, type HTMLAttributes, type PropsWithChildren } from "react";

import classes from "./Core.module.css";

type CoreProps = PropsWithChildren<HTMLAttributes<HTMLDivElement>> & {
  ref?: Ref<HTMLDivElement>;
};

// To use LayoutBuddy, you must wrap your DOM tree in LayoutBuddy.
// The reason is that I don't like "global CSS" (or anything global, for that matter).
export function LayoutBuddy({children, className, ...rest}: CoreProps) {
  return <div className={classes.layoutBuddy + ' ' + className} {...rest}>
    {children}
  </div>
}

type WrapType = boolean | CSSProperties['flexWrap'];
type StackProps = {wrap?: WrapType} & CoreProps;

function expandWrap(wrap: WrapType) {
  return wrap === true ? "wrap" : wrap === false ? undefined : wrap;
}

export function Row({children, wrap, style, ref, ...rest}: StackProps) {
  return <div
    ref={ref}
    className={classes.row}
    style={{flexWrap: expandWrap(wrap), ...style, }}
    {...rest}
  >
    {children}
  </div>
}
export function Col({children, wrap, style, ref, ...rest}: StackProps) {
  return <div
    ref={ref}
    className={classes.col}
    style={{flexWrap: expandWrap(wrap), ...style, }}
    {...rest}
  >
    {children}
  </div>
}

// Divide space equally among children
export function Equally({children}: CoreProps) {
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
} & CoreProps;

export function SizeHint({w, h, children, style, ref, ...rest}: SizedProps) {
  return <div
    ref={ref}
    className={classes.sizeHint}
    style={{width: w, height: h, ...style, }}
    {...rest}
  >
    {children}
  </div>
}
export function Confine({w, h, children, style, ref, ...rest}: SizedProps) {
  return <div
    ref={ref}
    className={classes.confine}
    style={{ maxWidth: w, maxHeight: h, ...style, }}
    {...rest}
  >
    {children}
  </div>
}
export function Occupy({w, h, children, style, ref, ...rest}: SizedProps) {
  return <div
    ref={ref}
    className={classes.occupy}
    style={{minWidth: w, minHeight: h, ...style}}
    {...rest}
  >
    {children}
  </div>
}

export function Hug({children, ref, ...rest}: CoreProps) {
  return <div
    ref={ref}
    className={classes.hug}
    {...rest}
  >
    {children}
  </div>
}

export function HoldFirm({children, ref, ...rest}: CoreProps) {
  return <div
    ref={ref}
    className={classes.holdfirm}
    {...rest}
  >
    {children}
  </div>
}

export function Viewport({children, ref, ...rest}: CoreProps) {
  return <div
    ref={ref}
    className={classes.viewport}
    {...rest}
  >
    {children}
  </div>
}
export function ViewportInline({children, ref, ...rest}: CoreProps) {
  return <div
    ref={ref}
    className={classes.viewport + ' ' + classes.inline}
    {...rest}
  >
    {children}
  </div>
}

const AnchorContext = createContext<string|null>(null);

export function Anchor({children, style, ref, ...rest}: CoreProps) {
  const id = useId();
  return <span
    ref={ref}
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


export function Attach({children, style, p, ref, ...rest}: CoreProps & {p: CSSProperties['positionArea']}) {
  const id = useContext(AnchorContext);
  return <div
    ref={ref}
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
