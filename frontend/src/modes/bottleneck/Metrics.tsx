import { motion } from "motion/react";
import { METRICS, type Metric } from "../../lib/types";

const LABEL: Record<Metric, string> = {
  speed: "Speed", throughput: "Throughput", consistency: "Consistency", availability: "Availability",
  budget: "Budget left", maintainability: "Maintainability", morale: "Team morale",
};

export function Metrics({ metrics, deltas }: { metrics: Record<Metric, number>; deltas?: Partial<Record<Metric, number>> }) {
  return (
    <dl className="metrics">
      {METRICS.map((m) => {
        const v = metrics[m];
        const d = deltas?.[m];
        return (
          <div key={m} className="metric">
            <dt>{LABEL[m]}</dt>
            <dd>
              <span className="bar"><motion.span className={v < 30 ? "low" : ""} animate={{ width: `${v}%` }} transition={{ type: "spring", stiffness: 120, damping: 18 }} /></span>
              <span className="num">{v}</span>
              {d ? <motion.span className={`delta ${d > 0 ? "up" : "down"}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>{d > 0 ? `+${d}` : d}</motion.span> : <span className="delta" />}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export { LABEL as METRIC_LABEL };
