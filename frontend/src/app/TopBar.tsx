import { useEffect, useRef, useState } from "react";
import { NavLink, Link, useLocation } from "react-router";
import { useMotionPref, useReducedMotion } from "../anim/motion";
import { useGfx, type GfxSetting } from "../gfx/quality";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { AuthSheet } from "../ui/AuthSheet";
import { Sheet } from "../ui/Sheet";
import "./shell.css";

const GFX_LABEL: Record<GfxSetting, string> = { auto: "Auto", low: "Low", medium: "Medium", high: "High" };
const GFX_ORDER: GfxSetting[] = ["auto", "low", "medium", "high"];

export function TopBar() {
  const user = useAuth((s) => s.user);
  const clear = useAuth((s) => s.clear);
  const { override, setOverride } = useMotionPref();
  const reduced = useReducedMotion();
  const gfx = useGfx((s) => s.setting);
  const setGfx = useGfx((s) => s.setSetting);
  const [sheet, setSheet] = useState<null | "claim" | "login" | "leave">(null);
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const loc = useLocation();

  useEffect(() => { document.documentElement.dataset.motion = reduced ? "reduced" : "full"; }, [reduced]);
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => !menu.current?.contains(e.target as Node) && setOpen(false);
    addEventListener("keydown", onKey);
    addEventListener("pointerdown", onDown);
    return () => { removeEventListener("keydown", onKey); removeEventListener("pointerdown", onDown); };
  }, [open]);

  async function signOut() {
    setSheet(null);
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    clear();
  }

  const nextGfx = GFX_ORDER[(GFX_ORDER.indexOf(gfx) + 1) % GFX_ORDER.length];
  return (
    <header className="topbar">
      <Link to="/" className="brand" aria-label="System Shenanigans home">
        <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden>
          <defs>
            <linearGradient id="brand-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffd27a" /><stop offset="1" stopColor="#ff8a3d" /></linearGradient>
          </defs>
          <path d="M6 10h20l-7 7v8l-6-3v-5z" fill="url(#brand-g)" />
        </svg>
        <span>System Shenanigans</span>
      </Link>
      {user && (
        <div className="topnav-wrap" ref={menu}>
          <button className="menu-btn" aria-expanded={open} aria-controls="topnav" onClick={() => setOpen((o) => !o)}>
            <span className="menu-icon" aria-hidden><i /><i /><i /></span>
            <span className="sr-only">Menu</span>
          </button>
          <nav id="topnav" className={`topnav ${open ? "open" : ""}`}>
            <NavLink to="/codex">Codex</NavLink>
            <NavLink to="/leaderboards">Leaderboards</NavLink>
            <span className="topnav-sep" aria-hidden />
            <button className="linkish" onClick={() => setGfx(nextGfx)} title="Picks resolution, glow and shadow quality">
              Graphics: {GFX_LABEL[gfx]}
            </button>
            <button className="linkish" onClick={() => setOverride(override === true ? null : true)} aria-pressed={override === true}>
              {override === true ? "Motion: reduced" : "Motion: full"}
            </button>
            <span className="topnav-sep" aria-hidden />
            <span className="who">{user.display_name}{user.is_guest && " (guest)"}</span>
            {user.is_guest && <button className="btn btn-sm" onClick={() => setSheet("claim")}>Save progress</button>}
            <button className="btn btn-sm btn-quiet" onClick={() => (user.is_guest ? setSheet("leave") : signOut())}>Sign out</button>
          </nav>
        </div>
      )}
      {(sheet === "claim" || sheet === "login") && <AuthSheet open initial={sheet} onClose={() => setSheet(null)} />}
      <Sheet open={sheet === "leave"} onClose={() => setSheet(null)} title="Sign out of this guest?" color="var(--warn)">
        <p style={{ color: "var(--dim)" }}>
          Guest progress is tied to this browser. Sign out without saving and you can't get back to it.
        </p>
        <div style={{ display: "grid", gap: 10 }}>
          <button className="btn" onClick={() => setSheet("claim")}>Save progress first</button>
          <button className="btn btn-quiet" onClick={signOut}>Sign out anyway</button>
        </div>
      </Sheet>
    </header>
  );
}
