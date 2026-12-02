import { useEffect } from "react";

// useful for debugging
export function useDetectChange(expr: any, name: string) {
  useEffect(() => {
    console.log('changed:', name, 'to:', expr);
  }, [expr]);
}

export function useDetectChange2(obj: {}, prefix?: string) {
  for (const [key,val] of Object.entries(obj)) {
    useDetectChange(val, (prefix||'') + ' ' + key);
  }
}