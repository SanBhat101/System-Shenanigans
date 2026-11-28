// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { advance, apply, newState, rand, type Action, type TState, type TycoonContent } from "./tycoonSim";

const root = resolve(__dirname, "../../../backend/app/content/tycoon");
const content = JSON.parse(readFileSync(resolve(root, "tycoon.json"), "utf8")) as TycoonContent;
// Fill pydantic defaults the raw JSON omits.
for (const c of content.components) { c.growth ??= 1.15; c.concepts ??= []; }
for (const u of content.upgrades) { u.growth ??= 3; u.max_level ??= 1; u.mitigates ??= null; u.bonus ??= {}; u.concepts ??= []; }
for (const e of content.eras) { e.locked ??= false; e.concepts ??= []; }
for (const i of content.incidents) { i.era ??= 1; i.mitigated_effect ??= {}; i.random ??= true; i.concepts ??= []; }

const golden = JSON.parse(readFileSync(resolve(root, "golden.json"), "utf8")) as {
  name: string; seed: number; insight?: number; prestige?: number; actions: [number, Action][]; checkpoints: TState[];
}[];

describe("tycoon sim matches the Python reference", () => {
  it("mulberry32", () => {
    const s = { rng: 1 };
    expect([rand(s), rand(s), rand(s)].map((x) => x.toFixed(10))).toEqual(["0.6270739406", "0.0027357212", "0.5274470400"]);
  });

  for (const g of golden) {
    it(g.name, () => {
      let s = newState(content, g.seed, g.insight ?? 0, g.prestige ?? 0);
      const actions = [...g.actions];
      for (const cp of g.checkpoints) {
        while (actions.length && actions[0][0] <= cp.t) {
          const [t, a] = actions.shift()!;
          s = advance(content, s, t);
          s = apply(content, s, a);
        }
        s = advance(content, s, cp.t);
        expect(s).toEqual(cp);
      }
    });
  }
});
