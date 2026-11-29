import { HTMLAttributes, PropsWithChildren } from "react";

import styles from "./Toolbar.module.css";
import { Row } from "@/frontend/layout/Core";

export function Toolbar({children, style, ...rest}: PropsWithChildren<HTMLAttributes<HTMLDivElement>>) {
  return <Row style={{flexWrap: 'wrap', ...style}} {...rest}>{children}</Row>;
  // return <div className={styles.toolbar} {...rest}>
  //   {children}
  // </div>
}
