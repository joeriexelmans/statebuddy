import { HTMLAttributes, PropsWithChildren, ReactElement } from "react";

import styles from "./ModalOverlay.module.css";
import { Col, Hug } from "@/frontend/layout/Core";

export function ModalOverlay(props: PropsWithChildren<{modal: ReactElement|null, closeModal: () => void}>) {
  return <>
    {props.modal && <Centered
      className={styles.modalOuter}
      onMouseDown={props.closeModal}>
      <Hug
        className={styles.modalInner}
        onMouseDown={e => e.stopPropagation()}
      >
        {props.modal}
      </Hug>
    </Centered>}
    {props.children}
  </>;
}

export function Centered({children, style, ...rest}: PropsWithChildren<HTMLAttributes<HTMLDivElement>>) {
  return <div
    style={{
      display: 'grid',
      placeItems: 'center',
      ...style,
    }}
    {...rest}
  >
    <Col style={{maxHeight: '100vh', overflow: 'auto'}}>
      {children}
    </Col>
  </div>;
}
