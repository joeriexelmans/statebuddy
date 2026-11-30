import { useEffect, useState } from "react";
import { Logo } from "../Logo/Logo";
import { CorporateLogo } from "../Logo/CorporateLogo";
import { Trial } from "@/frontend/hooks/useTrial";
import { Col, Hug, Row } from "@/frontend/layout/Core";

export function Greeter(props: {trial: Trial}) {
  const [showGreeting, setShowGreeting] = useState(true);

  useEffect(() => {
    setTimeout(() => setShowGreeting(false), 1000);

    console.info(`Welcome to ${props.trial.appName}!`);
    return () => {
      console.info("Goodbye!");
    }
  }, []);

  return <>
    {showGreeting &&
      <Hug>
        <Row style={{justifyContent: 'center'}} onClick={() => setShowGreeting(false)}>
          {props.trial.trialStarted
            ? <CorporateLogo width="auto" height={100} style={{verticalAlign: 'center', display: 'inline-block'}}/>
            : <Logo width="auto" height={100} style={{verticalAlign: 'center', display: 'inline-block'}}/>
          }
        </Row>
      </Hug>
    }
  </>;
}
