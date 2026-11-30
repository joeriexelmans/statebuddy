import { CSSProperties, PropsWithChildren } from "react";

export function NicelyCentered({children, style}: PropsWithChildren<{style: CSSProperties}>) {
  return <div style={{
    display: 'grid',
    placeItems: 'center',
    // height: '100%',
    ...style,
  }}>
    {children}
  </div>
}