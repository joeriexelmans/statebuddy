/**
 * This file is the entry point for the React app, it sets up the root
 * element and renders the App component to the DOM.
 *
 * It is included in `src/index.html`.
 */

import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "react-error-boundary";
import { CrashScreen } from "../App/CrashScreen";
import { SpyingApp } from "../App/SpyingApp";
import { NonSpyingApp } from "../App/NonSpyingApp";
import { LayoutBuddy } from "../layout/Core";
import styles from "../App/App.module.css";

const searchParams = new URLSearchParams(window.location.search);

const elem = document.getElementById("root")!;
const app = (
  // I disabled strict mode because the double rendering is annoying to debug.
  // <StrictMode>
  <LayoutBuddy className={styles.App}>
    <ErrorBoundary fallback={
      // I'm (ab)using ModalOverlay here to render something centered on the page.
      <CrashScreen>
        <style>{`
          h1 + h3 { visibility: hidden; }
          h1:hover + h3, h3:hover { visibility: visible; }
        `}</style>
        <h1>StateBuddy crashed! :(</h1>
        <h3>... and went to <a href="https://static1.squarespace.com/static/50e08e65e4b0c2f4976972df/t/588a2e70725e25b6981e64d1/1485450864394/Chiang+Hell+Is+the+Absence+of+God.pdf">heaven</a>.</h3>
      </CrashScreen>
    }>
      <SpyingApp/>
      {/* {searchParams.get("spy")==="1" ? <SpyingApp/> : <NonSpyingApp />} */}
    </ErrorBoundary>
  </LayoutBuddy>
  // </StrictMode>
);

if (import.meta.hot) {
  // With hot module reloading, `import.meta.hot.data` is persisted.
  const root = (import.meta.hot.data.root ??= createRoot(elem));
  root.render(app);
} else {
  // The hot module reloading API is not available in production.
  createRoot(elem).render(app);
}