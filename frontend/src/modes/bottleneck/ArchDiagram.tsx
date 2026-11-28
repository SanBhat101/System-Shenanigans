import { BaseEdge, getSmoothStepPath, Handle, Position, ReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { animate, svg } from "animejs";
import { useEffect, useMemo, useRef } from "react";
import { gsap, isReduced } from "../../anim/motion";
import type { StoryComponent } from "../../lib/types";

type NData = { label: string; count: number; tier: string; hot: number; fresh: boolean };

// Column, then row within the column. Columns with nothing built collapse away.
const SLOT: Record<string, [number, number]> = {
  users: [0, 0], cdn: [1, -1], rate_limiter: [1, 0], lb: [2, 0], region: [2, 1], app: [3, 0], cell: [3, 1], tracer: [3, 2],
  cache: [4, 0], read_model: [4, -1], queue: [4, 1], db: [5, 0], shard: [5, -1], workers: [5, 1], event_log: [5, 2],
  replica: [6, 0], warehouse: [6, 1], dlq: [6, 2],
};
const COL_W = 150, ROW_H = 78;
const LINKS: [string, string][] = [
  ["users", "rate_limiter"], ["rate_limiter", "lb"], ["lb", "app"], ["app", "cache"], ["cache", "db"], ["app", "db"],
  ["db", "replica"], ["db", "warehouse"], ["app", "queue"], ["queue", "workers"], ["workers", "db"], ["workers", "dlq"],
  ["lb", "region"], ["lb", "cell"], ["app", "tracer"], ["app", "read_model"], ["db", "shard"], ["db", "event_log"], ["event_log", "read_model"],
];

function TierNode({ data }: NodeProps<Node<NData>>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (data.fresh && ref.current && !isReduced())
      gsap.fromTo(ref.current, { scale: 0.2, opacity: 0, rotate: -12 }, { scale: 1, opacity: 1, rotate: 0, duration: 0.7, ease: "back.out(2.2)" });
  }, [data.fresh]);
  const hot = data.hot > 1 ? "over" : data.hot > 0.8 ? "warm" : "";
  return (
    <div ref={ref} className={`arch-node tier-${data.tier} ${hot}`}>
      <Handle type="target" position={Position.Left} />
      <span className="arch-name">{data.label}</span>
      {data.count > 1 && <span className="arch-count">×{data.count}</span>}
      {data.hot > 0 && <span className="arch-util">{Math.round(data.hot * 100)}%</span>}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

/** Edge with a packet dot that rides the path via Anime.js motion paths. */
function PacketEdge(props: EdgeProps) {
  const [path] = getSmoothStepPath(props);
  const pathRef = useRef<SVGPathElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  useEffect(() => {
    if (!pathRef.current || !dotRef.current || isReduced()) return;
    const a = animate(dotRef.current, {
      ...svg.createMotionPath(pathRef.current),
      duration: 1400 + (props.id.length % 5) * 260, loop: true, ease: "linear", delay: (props.id.length % 7) * 120,
    });
    return () => { a.revert(); };
  }, [path, props.id]);
  return (
    <>
      <BaseEdge id={props.id} path={path} style={{ stroke: "var(--ink-4)", strokeWidth: 2 }} />
      <path ref={pathRef} d={path} fill="none" stroke="none" />
      <circle ref={dotRef} r={3.5} fill="var(--order)" cx={0} cy={0} />
    </>
  );
}

const nodeTypes = { tier: TierNode };
const edgeTypes = { packet: PacketEdge };

export function ArchDiagram({ architecture, components, fresh, util }: {
  architecture: Record<string, number>; components: StoryComponent[]; fresh: string[]; util?: Partial<Record<string, number>>;
}) {
  const { nodes, edges } = useMemo(() => {
    const present = new Set(["users", ...Object.keys(architecture).filter((k) => architecture[k] > 0)]);
    const byId = Object.fromEntries(components.map((c) => [c.id, c]));
    const cols = [...new Set([...present].map((id) => SLOT[id][0]))].sort((a, b) => a - b);
    const rowsIn = (col: number) => [...present].filter((id) => SLOT[id][0] === col).sort((a, b) => SLOT[a][1] - SLOT[b][1]);
    const pos = (id: string) => {
      const col = SLOT[id][0];
      const rows = rowsIn(col);
      return { x: cols.indexOf(col) * COL_W, y: (rows.indexOf(id) - (rows.length - 1) / 2) * ROW_H };
    };
    const nodes: Node<NData>[] = [...present].map((id) => ({
      id, type: "tier", position: pos(id), draggable: false,
      data: { label: id === "users" ? "Forty worlds" : byId[id]?.name ?? id, count: architecture[id] ?? 1, tier: id === "users" ? "users" : byId[id]?.tier ?? "app", hot: util?.[id] ?? 0, fresh: fresh.includes(id) },
    }));
    // route around missing hops: users→(rate_limiter)→(lb)→app
    const edges: Edge[] = [];
    const chain = ["users", "cdn", "rate_limiter", "lb", "app"].filter((x) => present.has(x));
    for (let i = 0; i < chain.length - 1; i++) edges.push({ id: `${chain[i]}-${chain[i + 1]}`, source: chain[i], target: chain[i + 1], type: "packet" });
    for (const [a, b] of LINKS.slice(3)) {
      if (!present.has(a) || !present.has(b)) continue;
      if (a === "app" && b === "db" && present.has("cache")) continue;
      edges.push({ id: `${a}-${b}`, source: a, target: b, type: "packet" });
    }
    return { nodes, edges };
  }, [architecture, components, fresh, util]);

  return (
    <div className="arch" role="img" aria-label={`Architecture: ${nodes.map((n) => `${n.data.label}${n.data.count > 1 ? ` ×${n.data.count}` : ""}`).join(", ")}`}>
      <ReactFlow key={nodes.length} nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} fitView fitViewOptions={{ padding: 0.12, maxZoom: 1.3 }}
        nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} panOnDrag={false} zoomOnScroll={false}
        zoomOnPinch={false} zoomOnDoubleClick={false} preventScrolling={false} />
    </div>
  );
}
