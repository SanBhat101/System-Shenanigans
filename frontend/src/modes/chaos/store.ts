import { create } from "zustand";
import { api, ApiError } from "../../lib/api";
import { useUi } from "../../lib/ui";
import { advanceInPlace, apply, TycoonError, type Action, type TState, type TycoonContent } from "../../sim/tycoonSim";

interface Loaded { state: TState; server_tick: number; content: TycoonContent; offline_seconds: number; new_concepts: string[] }
interface ActOut { state: TState; new_concepts: string[] }

interface TycoonStore {
  content: TycoonContent | null;
  state: TState | null;
  offline: number;
  error: string | null;
  load: () => Promise<void>;
  act: (a: Action) => Promise<boolean>;
  start: () => () => void;
}

// Clock: tick N happens N seconds after the server's tick `baseTick` was observed at `baseAt`.
let baseTick = 0;
let baseAt = 0;
let queue: Promise<unknown> = Promise.resolve();
const nowTick = () => baseTick + Math.floor((performance.now() - baseAt) / 1000);

export const useTycoon = create<TycoonStore>((set, get) => ({
  content: null,
  state: null,
  offline: 0,
  error: null,

  async load() {
    try {
      const r = await api<Loaded>("/api/tycoon");
      baseTick = r.server_tick;
      baseAt = performance.now();
      set({ content: r.content, state: r.state, offline: r.offline_seconds, error: null });
      useUi.getState().unlocked(r.new_concepts);
    } catch (e) {
      set({ error: e instanceof ApiError ? e.message : "Can't reach the datacenter. Check that the server is running." });
    }
  },

  async act(a) {
    const { content, state } = get();
    if (!content || !state) return false;
    try {
      set({ state: apply(content, state, a) }); // instant feedback; the server's answer replaces it
    } catch (e) {
      useUi.getState().say(e instanceof TycoonError ? e.message : "That didn't work.");
      return false;
    }
    const at = state.t;
    queue = queue.then(async () => {
      try {
        const r = await api<ActOut>("/api/tycoon/action", { method: "POST", json: { at, action: a } });
        const c = get().content!;
        advanceInPlace(c, r.state, nowTick());
        set({ state: r.state });
        useUi.getState().unlocked(r.new_concepts);
      } catch (e) {
        if (e instanceof ApiError && e.status !== 409) useUi.getState().say(e.message);
        await get().load();
      }
    });
    await queue;
    return true;
  },

  start() {
    let raf = 0;
    let lastSync = performance.now();
    const frame = () => {
      const { content, state } = get();
      if (content && state) {
        const s = { ...state };
        if (advanceInPlace(content, s, nowTick())) set({ state: s });
        if (performance.now() - lastSync > 15000) {
          lastSync = performance.now();
          const at = s.t;
          queue = queue.then(() => api("/api/tycoon/sync", { method: "POST", json: { at } }).catch(() => {}));
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) hiddenAt = performance.now();
      else if (performance.now() - hiddenAt > 60_000) get().load(); // long absence: let the server do the catch-up
    };
    document.addEventListener("visibilitychange", onVis);
    return () => { cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", onVis); };
  },
}));

export function fmt(n: number, digits = 1): string {
  const a = Math.abs(n);
  if (a >= 1e15) return n.toExponential(digits);
  if (a >= 1e12) return `${(n / 1e12).toFixed(digits)}T`;
  if (a >= 1e9) return `${(n / 1e9).toFixed(digits)}B`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(digits)}M`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(digits)}k`;
  if (a >= 100) return Math.round(n).toLocaleString();
  return n.toFixed(a < 10 ? 2 : 1);
}
