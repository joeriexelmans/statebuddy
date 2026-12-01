import { useResizeable } from "@/hooks/useResizeable";
import { Dispatch, HTMLAttributes, RefObject, SetStateAction, useCallback } from "react";
import styles from "../App.module.css";

const thickness = 4;

export function ResizeHandle({className, ref, setSize, getDelta, horizontal, minSize, maxSize, style}: {
  ref?: RefObject<HTMLDivElement|null>,
  setSize: (callback: (oldSize: number) => number) => void,
  getDelta: (e: MouseEvent) => number,
  horizontal?: boolean,
  minSize?: number,
  maxSize?: number,
} & HTMLAttributes<HTMLDivElement>) {
  const cb = useCallback(
    (e: MouseEvent) => {
      setSize((oldSize: number) => {
        const delta = getDelta(e);
        let newSize = Math.max(minSize || 0, oldSize + delta);
        if (maxSize) newSize = Math.min(maxSize, newSize);
        return newSize;
      });
    },
    [getDelta, setSize, minSize, maxSize]);

  const [resizing, beginResize] = useResizeable(cb);

  return <>
      <div
        ref={ref}
        className={styles.resizeHandle + ' ' + className}
        style={{
          flexGrow: 0,
          height: horizontal ? thickness : '100%',
          width: horizontal ? '100%' : thickness,
          backgroundColor: resizing ? 'var(--accent-border-color)' : undefined,
          cursor: horizontal ? 'row-resize' : 'col-resize',
          ...style,
        }}
        onMouseDown={beginResize}
      />
  </>;
}
