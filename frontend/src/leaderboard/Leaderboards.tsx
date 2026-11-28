import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { api } from "../lib/api";
import type { Board } from "../lib/types";
import "./leaderboard.css";

const BOARDS = [
  { mode: "bottleneck", board: "health", name: "The Great Bottleneck", unit: "Architecture Health", fmt: (n: number) => n.toLocaleString() },
  { mode: "womm", board: "stars", name: "Works On My Machine", unit: "Stars", fmt: (n: number) => `${n} ★` },
  { mode: "chaos", board: "peak_rps", name: "Chaos Monkey Inc.", unit: "Peak requests/s", fmt: (n: number) => Math.round(n).toLocaleString() },
];

const ACT_BOARDS = [{ board: "health", name: "Act I" }, { board: "health_act2", name: "Act II" }, { board: "health_act3", name: "Act III" }];

export default function Leaderboards() {
  const [params, setParams] = useSearchParams();
  const mode = BOARDS.find((b) => b.mode === params.get("mode")) ?? BOARDS[0];
  const actBoard = mode.mode === "bottleneck" ? ACT_BOARDS.find((a) => a.board === params.get("board")) ?? ACT_BOARDS[0] : null;
  const current = actBoard ? { ...mode, board: actBoard.board } : mode;
  const [data, setData] = useState<Board | null>(null);
  useEffect(() => { setData(null); api<Board>(`/api/leaderboards/${current.mode}/${current.board}`).then(setData); }, [current.mode, current.board]);
  return (
    <main className="page lb">
      <h1>Leaderboards</h1>
      <div className="tabs lb-tabs" role="tablist">
        {BOARDS.map((b) => (
          <button key={b.mode} role="tab" aria-selected={b.mode === current.mode} onClick={() => setParams({ mode: b.mode })}>{b.name}</button>
        ))}
      </div>
      {actBoard && (
        <div className="lb-acts" role="group" aria-label="Act">
          {ACT_BOARDS.map((a) => (
            <button key={a.board} className={`btn btn-sm ${a.board === actBoard.board ? "" : "btn-ghost"}`} aria-pressed={a.board === actBoard.board}
              onClick={() => setParams({ mode: "bottleneck", board: a.board })}>{a.name}</button>
          ))}
        </div>
      )}
      {!data ? <p className="muted">Loading…</p> : data.entries.length === 0 ? (
        <p className="muted">No scores yet. Be the first on the board.</p>
      ) : (
        <div className="lb-table"><table>
          <thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">{current.unit}</th></tr></thead>
          <tbody>
            {data.entries.map((e) => (
              <tr key={e.rank} className={e.me ? "me" : ""}>
                <td>{e.rank}</td>
                <td><span className="av" style={{ background: `#${e.avatar_seed.slice(0, 6)}` }} aria-hidden />{e.name}{e.me && " (you)"}</td>
                <td>{current.fmt(e.score)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {data?.me.rank && !data.entries.some((e) => e.me) && <p>You're ranked {data.me.rank} with {current.fmt(data.me.score!)}.</p>}
    </main>
  );
}
