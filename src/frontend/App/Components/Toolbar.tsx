import { HTMLAttributes, PropsWithChildren } from "react";

import styles from "./Toolbar.module.css";

export function Toolbar({children, ...rest}: PropsWithChildren<HTMLAttributes<HTMLDivElement>>) {
  return <div className={styles.toolbar} {...rest}>
    {children}
  </div>
}
