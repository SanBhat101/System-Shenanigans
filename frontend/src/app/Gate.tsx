import type { ReactNode } from "react";
import { useAuth } from "../lib/auth";
import { AuthSheet } from "../ui/AuthSheet";
import "./shell.css";

/** Nothing below renders until the player has at least a guest identity. */
export function Gate({ children }: { children: ReactNode }) {
  const user = useAuth((s) => s.user);
  if (user) return <>{children}</>;
  return (
    <main className="gate">
      <h1 className="gate-title">System<br />Shenanigans</h1>
      <p className="gate-sub">Three games about building systems that survive real traffic: a branching saga, a set of deployment mysteries, and a datacenter you grow from a garage.</p>
      <AuthSheet open onClose={() => {}} />
    </main>
  );
}
