import { ReactNode } from "react";

export function Overlay({background, children}: {background: ReactNode, children: ReactNode}) {
  return <div style={{position: 'relative'}}>
    <div style={{position: 'absolute', pointerEvents: 'none'}}>
      {background}
    </div>
    {children}
  </div>
}
