import { lazy, Suspense } from "react";
const EditorApp = lazy(() => import("./EditorApp").then((module) => ({ default: module.EditorApp })));
const PresentationView = lazy(() => import("./components/PresentationView").then((module) => ({ default: module.PresentationView })));
export function App() {
  return <Suspense fallback={<div style={{ padding: 40 }}>正在连接项目主机…</div>}>
    {window.location.pathname.startsWith("/edit") ? <EditorApp /> : <PresentationView />}
  </Suspense>;
}
