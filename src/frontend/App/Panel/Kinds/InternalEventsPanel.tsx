import styles from "../../Trace/Trace.module.css";

import { Tooltip } from "../../Components/Tooltip";
import { Hug, Row } from "@/frontend/layout/Core";

export function InternalEventsPanel(props: {internalEvents: Set<string>}) {
  return [...props.internalEvents].map((event) => {
    return <Row key={event}><Hug>
      <Tooltip tooltip='internal event' align='left'>
        <div className={styles.internalEvent}>
          {event}
          {/* {param !== undefined && <>({param})</>} */}
        </div>
      </Tooltip>
    </Hug></Row>;
  });
}
