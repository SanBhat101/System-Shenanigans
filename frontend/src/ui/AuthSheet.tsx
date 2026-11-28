import { useState, type FormEvent } from "react";
import { api, ApiError } from "../lib/api";
import { useAuth, type User } from "../lib/auth";
import { Sheet } from "../ui/Sheet";

type Tab = "guest" | "login" | "register" | "claim";
type Pair = { access_token: string; refresh_token: string; user: User };

export function AuthSheet({ open, onClose, onDone, initial = "guest" }: {
  open: boolean; onClose: () => void; onDone?: () => void; initial?: Tab;
}) {
  const setAuth = useAuth((s) => s.set);
  const [tab, setTab] = useState<Tab>(initial);
  const [form, setForm] = useState({ display_name: "", username: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (k: keyof typeof form) => ({
    value: form[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value }),
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body =
        tab === "guest" ? { display_name: form.display_name }
        : tab === "login" ? { username: form.username, password: form.password }
        : { username: form.username, password: form.password, display_name: form.display_name || undefined };
      setAuth(await api<Pair>(`/api/auth/${tab}`, { method: "POST", json: body }));
      onDone?.();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Can't reach the server. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  const titles: Record<Tab, string> = {
    guest: "Pick a name to play",
    login: "Sign in",
    register: "Create an account",
    claim: "Save your progress",
  };
  const cta: Record<Tab, string> = { guest: "Play as guest", login: "Sign in", register: "Create account", claim: "Save account" };

  return (
    <Sheet open={open} onClose={onClose} title={titles[tab]}>
      {tab !== "claim" && (
        <div className="tabs" role="tablist">
          {(["guest", "login", "register"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} type="button">
              {{ guest: "Guest", login: "Sign in", register: "New account" }[t]}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
        {(tab === "guest" || tab === "register" || tab === "claim") && (
          <div className="field">
            <label htmlFor="dn">Display name{tab !== "guest" && " (optional)"}</label>
            <input id="dn" maxLength={32} required={tab === "guest"} autoComplete="nickname" {...field("display_name")} />
          </div>
        )}
        {tab !== "guest" && (
          <>
            <div className="field">
              <label htmlFor="un">Username</label>
              <input id="un" required minLength={3} maxLength={32} pattern="[A-Za-z0-9_]+" autoComplete="username" {...field("username")} />
            </div>
            <div className="field">
              <label htmlFor="pw">Password</label>
              <input id="pw" type="password" required minLength={tab === "login" ? 1 : 8}
                autoComplete={tab === "login" ? "current-password" : "new-password"} {...field("password")} />
            </div>
          </>
        )}
        {tab === "guest" && <p style={{ color: "var(--dim)", fontSize: "var(--t-0)" }}>You can save a guest to a full account later and keep your progress in all three modes.</p>}
        {error && <p className="field-error" role="alert">{error}</p>}
        <button className="btn" disabled={busy}>{busy ? "One sec…" : cta[tab]}</button>
      </form>
    </Sheet>
  );
}
