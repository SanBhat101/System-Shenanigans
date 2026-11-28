import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import { Gate } from "./Gate";
import { TopBar } from "./TopBar";
import { Notices } from "./Notices";
import Hub from "../hub/Hub";

const Bottleneck = lazy(() => import("../modes/bottleneck/Bottleneck"));
const CaseList = lazy(() => import("../modes/womm/CaseList"));
const CaseView = lazy(() => import("../modes/womm/CaseView"));
const Chaos = lazy(() => import("../modes/chaos/Chaos"));
const Codex = lazy(() => import("../codex/Codex"));
const Leaderboards = lazy(() => import("../leaderboard/Leaderboards"));

export default function App() {
  return (
    <BrowserRouter>
      <TopBar />
      <Gate>
        <Suspense fallback={<div className="route-loading" role="status"><span>Loading…</span></div>}>
          <Routes>
            <Route path="/" element={<Hub />} />
            <Route path="/bottleneck" element={<Bottleneck />} />
            <Route path="/womm" element={<CaseList />} />
            <Route path="/womm/:caseId" element={<CaseView />} />
            <Route path="/chaos" element={<Chaos />} />
            <Route path="/codex" element={<Codex />} />
            <Route path="/leaderboards" element={<Leaderboards />} />
            <Route path="*" element={<Hub />} />
          </Routes>
        </Suspense>
      </Gate>
      <Notices />
    </BrowserRouter>
  );
}
