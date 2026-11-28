import { expect, test, type Page } from "@playwright/test";
import { joinAsGuest } from "./helpers";

// Fast-forward Acts I and II through the API (the UI path for them is covered elsewhere), then fight the final boss in the UI.
const ACT1 = ["modular", "horizontal", "shared_store", "eager", "index", "write_through", "invalidate", "warehouse", "queue", "dlq", "idempotency", "rate_limit", "herd_shield"];
const ACT2 = ["shard", "ring", "salt", "active_active", "crdt", "fencing", "cqrs", "outbox", "saga", "breakers", "game_day"];
const ACT3 = ["tracing", "slo", "hedging", "replay", "flags", "cells", "priority", "ownership", "final_game_day"];

async function api(page: Page, path: string, json?: unknown) {
  return page.evaluate(async ([path, json]) => {
    const tok = JSON.parse(localStorage.getItem("shenanigans-auth")!).state.access;
    const r = await fetch(path as string, { method: json === undefined ? "GET" : "POST", headers: { "content-type": "application/json", authorization: `Bearer ${tok}` }, body: json === undefined ? undefined : JSON.stringify(json) });
    return r.json();
  }, [path, json] as const);
}

async function readAll(page: Page) {
  const next = page.getByRole("button", { name: "Next line" });
  await next.waitFor();
  while (await next.count()) await next.click().catch(() => {});
}

async function play(page: Page, ids: string[]) {
  let v = await api(page, "/api/story");
  for (const c of ids) v = (await api(page, "/api/story/choose", { scene_id: v.scene.id, choice_id: c })).view;
  return v;
}

test("three acts carry over, and the final boss is fought round by round", async ({ page }) => {
  await joinAsGuest(page, "Saga");
  await play(page, ACT1);
  await api(page, "/api/story/resolve", {});
  await page.goto("/bottleneck");
  await readAll(page);
  await page.getByRole("button", { name: /Continue to Act II/ }).click();
  await expect(page.getByRole("heading", { name: "Act II: Partition Lines" })).toBeVisible();
  await play(page, ACT2);
  await api(page, "/api/story/resolve", {});
  await api(page, "/api/story/next-act", {});
  await play(page, ACT3);
  await page.goto("/bottleneck");
  const boss = page.getByRole("region", { name: "Boss battle: The Big Bottleneck" });
  await expect(boss).toBeVisible();
  for (let round = 0; round < 4; round++) {
    const move = ["Open another cell", "Shed low-priority work", "Flip expensive features off", "Scale a tier"][round];
    await page.getByRole("button", { name: new RegExp(move) }).click();
    if (move === "Scale a tier") await page.locator(".tier.narrow").click();
    await page.locator(".tactics > .btn").click();
    await expect(page.locator(".round-log li")).toHaveCount(round + 1);
  }
  await page.getByRole("button", { name: "See what happens next" }).click();
  await expect(page.getByRole("heading", { name: "Ahead of the Narrowest Point" })).toBeVisible();
  await readAll(page);
  await expect(page.getByText("There is always a narrowest point.").last()).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("button", { name: "Act II", exact: true })).toBeVisible();
});
