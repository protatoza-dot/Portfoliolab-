import { MotionConfig } from "framer-motion";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider } from "./lib/i18n";
import { resolveRoute } from "./lib/route";
import "./styles.css";

// "/" is the intro page, "/app" the tool. Each loads only its own code.
const App = lazy(() => import("./App"));
const Intro = lazy(() => import("./Intro"));

const route = resolveRoute(location.pathname, location.search);
if (route.kind === "redirect") history.replaceState(null, "", route.to); // old "/?t=…" share links
const Page = route.kind === "intro" ? Intro : App;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* reducedMotion="user": every framer-motion animation honours prefers-reduced-motion */}
    <MotionConfig reducedMotion="user">
      <I18nProvider>
        <Suspense fallback={<div className="boot" aria-busy="true" />}>
          <Page />
        </Suspense>
      </I18nProvider>
    </MotionConfig>
  </StrictMode>,
);
