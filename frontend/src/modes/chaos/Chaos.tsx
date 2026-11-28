import { AnimatePresence, motion } from "motion/react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router";
import { useReducedMotion } from "../../anim/motion";
import {
  componentCost, engineerCost, legacyUnits, migrationCost, replatformGain, upgradeCost,
  type Resource, type TState, type TycoonContent,
} from "../../sim/tycoonSim";
import { logText, RESOURCE_LABEL } from "./copy";
import { Monkey } from "./Monkey";
import { fmt, useTycoon } from "./store";
import "./chaos.css";

const Floor = lazy(() => import("./Floor"));
type Tab = "build" | "upgrades" | "ops" | "future";
const RES: Resource[] = ["compute", "memory", "storage", "bandwidth"];

function Capacity({ s }: { s: TState }) {
  const d = s.last!;
  const need: Record<Resource, number> = {
    compute: d.demand, memory: d.demand, storage: d.storage_need, bandwidth: d.demand,
  };
  return (
    <div className="capacity" aria-label="Capacity against demand">
      {RES.map((r) => {
        const cap = d.capacity[r];
        const pct = need[r] > 0 ? Math.min(100, (need[r] / Math.max(cap, 1e-9)) * 100) : 0;
        return (
          <div key={r} className={`cap ${d.bottleneck === r ? "bn" : ""}`}>
            <span className="cap-name">{RESOURCE_LABEL[r]}{d.bottleneck === r && " is your bottleneck"}</span>
            <span className="cap-track"><motion.span animate={{ width: `${pct}%` }} transition={{ duration: 0.4 }} /></span>
            <span className="cap-num">{fmt(cap)} capacity</span>
          </div>
        );
      })}
    </div>
  );
}

function Build({ c, s, act }: { c: TycoonContent; s: TState; act: (a: { type: string; id?: string }) => void }) {
  return (
    <ul className="shop">
      {c.components.filter((x) => x.era === s.era || (x.era < s.era && (s.components[x.id] ?? 0) > 0)).map((x) => {
        const cost = componentCost(c, s, x.id);
        const legacy = x.era < s.era;
        return (
          <li key={x.id} className={legacy ? "legacy" : ""}>
            <div>
              <strong>{x.name}</strong> <span className="owned">×{s.components[x.id] ?? 0}</span>
              <p>{x.blurb} {Object.entries(x.provides).map(([r, v]) => `+${v! < 1e4 ? v!.toLocaleString() : fmt(v!, 0)} ${r}`).join(", ")}.</p>
              {legacy && <p className="legacy-note">Legacy: {Math.round(c.tuning.legacy_efficiency * 100)}% efficient, {c.tuning.legacy_upkeep}× upkeep, adds debt. Retire it with a migration.</p>}
            </div>
            <button className="btn btn-sm" disabled={legacy || s.credits < cost} onClick={() => act({ type: "buy", id: x.id })}>
              Buy for {fmt(cost)}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Upgrades({ c, s, act }: { c: TycoonContent; s: TState; act: (a: { type: string; id?: string }) => void }) {
  return (
    <ul className="shop">
      {c.upgrades.filter((u) => u.era <= s.era + 1).map((u) => {
        const level = s.upgrades[u.id] ?? 0;
        const maxed = level >= u.max_level;
        const locked = u.era > s.era;
        const cost = upgradeCost(c, s, u.id);
        return (
          <li key={u.id} className={locked ? "locked" : ""}>
            <div>
              <strong>{u.name}</strong> {u.max_level > 1 && <span className="owned">level {level}/{u.max_level}</span>}
              <p>{u.blurb}{u.mitigates && ` Defends against ${c.incidents.find((i) => i.id === u.mitigates)?.name.toLowerCase()}.`}</p>
            </div>
            {locked ? <span className="muted">Era {u.era}</span> : maxed ? <span className="owned-badge">Installed</span> : (
              <button className="btn btn-sm" disabled={s.credits < cost} onClick={() => act({ type: "upgrade", id: u.id })}>Buy for {fmt(cost)}</button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Ops({ c, s, act }: { c: TycoonContent; s: TState; act: (a: { type: string; id?: string }) => void }) {
  const legacy = legacyUnits(c, s);
  const mig = s.migration;
  const migSpec = mig && c.migrations.find((m) => m.id === mig.id);
  return (
    <div className="ops">
      <section>
        <h3>Incidents</h3>
        {s.incidents.length === 0 ? <p className="muted">All quiet. Suspiciously quiet.</p> : (
          <ul className="incidents">
            {s.incidents.map((x) => {
              const inc = c.incidents.find((i) => i.id === x.id)!;
              return (
                <li key={x.id} className={x.mitigated ? "mitigated" : ""}>
                  <div>
                    <strong>{inc.name}</strong> <span className="muted">{x.ends_at - s.t}s left{x.mitigated && ", mitigated"}</span>
                    <p>{x.mitigated ? inc.lesson : inc.blurb}</p>
                  </div>
                  {inc.id !== "migration_outage" && !x.mitigated && (
                    <button className="btn btn-sm btn-danger" disabled={s.eng_hours < inc.resolve_cost} onClick={() => act({ type: "resolve", id: x.id })}>
                      Hotfix ({inc.resolve_cost} eng-h)
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="ops-row">
        <div>
          <h3>Team</h3>
          <p>{s.engineers} engineer{s.engineers > 1 ? "s" : ""}, producing {fmt(s.engineers * c.tuning.engineer_output * 60)} engineer-hours a minute.</p>
          <button className="btn btn-sm" disabled={s.credits < engineerCost(c, s)} onClick={() => act({ type: "hire" })}>Hire for {fmt(engineerCost(c, s))}</button>
        </div>
        <div>
          <h3>Tech debt: {fmt(s.debt)}</h3>
          <p>Raises incident odds and upkeep. Legacy hardware and hotfixes add to it.</p>
          <button className="btn btn-sm" disabled={s.debt <= 0 || s.eng_hours < c.tuning.refactor_cost} onClick={() => act({ type: "refactor" })}>
            Refactor ({c.tuning.refactor_cost} eng-h, −{c.tuning.refactor_amount} debt)
          </button>
        </div>
      </section>
      <section>
        <h3>Migrations</h3>
        {mig && migSpec ? (
          <div className="mig-running">
            <p><strong>{migSpec.name}</strong> in progress. {mig.ends_at - s.t}s to go.</p>
            <span className="cap-track"><span style={{ width: `${Math.min(100, ((s.t - mig.started) / migSpec.duration) * 100)}%` }} /></span>
          </div>
        ) : legacy === 0 ? (
          <p className="muted">{s.era === 1 ? "Nothing is legacy yet. Unlock the next era and your garage hardware will be." : "No legacy hardware left. Clean."}</p>
        ) : (
          <>
            <p>{legacy} legacy unit{legacy > 1 ? "s" : ""} still running. Buy enough new capacity first: migrating retires every legacy unit.</p>
            <ul className="migs">
              {c.migrations.map((m) => {
                const cost = migrationCost(c, s, m.id);
                return (
                  <li key={m.id}>
                    <strong>{m.name}</strong>
                    <p>{m.blurb}</p>
                    <button className="btn btn-sm btn-ghost" disabled={s.eng_hours < cost} onClick={() => act({ type: "migrate", id: m.id })}>
                      Start ({fmt(cost)} eng-h, {m.duration}s)
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function Future({ c, s, act }: { c: TycoonContent; s: TState; act: (a: { type: string; id?: string }) => void }) {
  const gain = replatformGain(c, s);
  return (
    <div className="ops">
      <ol className="eras">
        {c.eras.map((e) => {
          const state = e.id < s.era ? "past" : e.id === s.era ? "now" : e.locked ? "locked" : e.id === s.era + 1 ? "next" : "later";
          return (
            <li key={e.id} className={state}>
              <strong>Era {e.id}: {e.name}</strong>
              <p>{e.tagline} {e.id >= s.era && `Addressable market: ${fmt(e.market, 0)} users.`}</p>
              {state === "next" && (
                <button className="btn btn-sm" disabled={s.credits < e.unlock_cost || s.lifetime < e.unlock_lifetime} onClick={() => act({ type: "unlock_era" })}>
                  Unlock for {fmt(e.unlock_cost)} {s.lifetime < e.unlock_lifetime && `(needs ${fmt(e.unlock_lifetime)} lifetime credits)`}
                </button>
              )}
              {state === "locked" && <span className="muted">Coming in a future update</span>}
            </li>
          );
        })}
      </ol>
      <section>
        <h3>Re-platform</h3>
        <p>Start over on a clean architecture and keep what you learned: each Architecture Insight point adds 10% revenue and 5% user growth, forever. You have {s.insight}.</p>
        <button className="btn btn-sm" disabled={gain <= 0} onClick={() => confirm(`Re-platform for +${gain} Insight? Everything else resets.`) && act({ type: "replatform" })}>
          {gain > 0 ? `Re-platform for +${gain} Insight` : `Needs era 2 and ${fmt(c.tuning.replatform_lifetime)} lifetime credits`}
        </button>
      </section>
    </div>
  );
}

export default function Chaos() {
  const { content: c, state: s, offline, error, load, act, start } = useTycoon();
  const reduced = useReducedMotion();
  const [tab, setTab] = useState<Tab>("build");
  const [rampage, setRampage] = useState(0);
  useEffect(() => { load(); return start(); }, [load, start]);

  if (error) return <main className="page"><p className="error-box" role="alert">{error}</p></main>;
  if (!c || !s || !s.last) return <main className="page muted">Powering up the garage…</main>;
  const d = s.last;
  const era = c.eras.find((e) => e.id === s.era)!;
  const ready = s.t >= s.unleash_ready_at;
  const doAct = (a: { type: string; id?: string }) => { void act(a); };

  return (
    <main className="chaos">
      <header className="chaos-head">
        <div className="title">
          <Link to="/" className="muted">Ops Deck</Link>
          <h1>Chaos Monkey Inc.</h1>
          <span className="era">Era {era.id}: {era.name}</span>
        </div>
        <dl className="kpis">
          <div><dt>Credits</dt><dd>{fmt(s.credits)}<small>{d.revenue - d.upkeep >= 0 ? "+" : ""}{fmt(d.revenue - d.upkeep)}/s</small></dd></div>
          <div className={d.ratio < 0.95 ? "warn" : ""}><dt>Requests served</dt><dd>{fmt(d.served)}<small>of {fmt(d.demand)}/s</small></dd></div>
          <div><dt>Users</dt><dd>{fmt(s.users, 1)}</dd></div>
          <div className={s.trust < 30 ? "warn" : ""}><dt>Trust</dt><dd>{Math.round(s.trust)}<small>/100</small></dd></div>
          <div><dt>Engineer-hours</dt><dd>{fmt(s.eng_hours)}</dd></div>
        </dl>
      </header>

      {offline > 60 && <p className="offline">While you were away, your datacenter ran for {Math.round(offline / 60)} minutes on its own.</p>}

      <div className="chaos-grid">
        <section className="floor-wrap" aria-label="Datacenter floor">
          <Suspense fallback={null}><Floor content={c} components={s.components} era={s.era} incidents={s.incidents} reduced={reduced} /></Suspense>
          <AnimatePresence>
            {s.incidents.filter((i) => !i.mitigated).map((i) => (
              <motion.div key={i.id} className="alarm-banner" initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -30, opacity: 0 }}>
                {c.incidents.find((x) => x.id === i.id)?.name}
              </motion.div>
            ))}
          </AnimatePresence>
          <div className="monkey-dock">
            <Monkey ready={ready} rampage={rampage} />
            <div>
              <button className="btn btn-danger" disabled={!ready} onClick={() => { setRampage((n) => n + 1); doAct({ type: "unleash" }); }}>
                {ready ? "Unleash the monkey" : `Monkey resting, ${s.unleash_ready_at - s.t}s`}
              </button>
              <p className="muted">Trigger a random failure. If you're already defended against it, you earn a permanent 3% bonus ({s.chaos_xp}/{c.tuning.chaos_xp_cap}).</p>
            </div>
          </div>
        </section>

        <section className="console">
          <div className="tabs" role="tablist">
            {(["build", "upgrades", "ops", "future"] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
                {{ build: "Build", upgrades: "Upgrades", ops: `Ops${s.incidents.length ? ` (${s.incidents.length})` : ""}`, future: "Eras" }[t]}
              </button>
            ))}
          </div>
          <div className="console-body" role="tabpanel">
            {tab === "build" && <Build c={c} s={s} act={doAct} />}
            {tab === "upgrades" && <Upgrades c={c} s={s} act={doAct} />}
            {tab === "ops" && <Ops c={c} s={s} act={doAct} />}
            {tab === "future" && <Future c={c} s={s} act={doAct} />}
          </div>
        </section>

        <section className="panel cap-panel">
          <h3>Capacity</h3>
          <Capacity s={s} />
        </section>
        <section className="panel log-panel" aria-live="polite">
          <h3>Pager</h3>
          <ol className="log">
            {[...s.log].reverse().slice(0, 8).map((e, i) => {
              const l = logText(c, e);
              return <li key={`${e.t}-${e.e}-${i}`} className={l.tone}><span className="muted">t+{e.t}s</span> {l.text}</li>;
            })}
            {s.log.length === 0 && <li className="muted">No pages yet. Enjoy it.</li>}
          </ol>
        </section>
      </div>
    </main>
  );
}
