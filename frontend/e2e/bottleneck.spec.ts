import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { joinAsGuest } from "./helpers";

async function readAll(page: Page) {
  const next = page.getByRole("button", { name: "Next line" });
  await next.waitFor();
  while (await next.count()) await next.click().catch(() => {});
}

const PATH = [
  "A modular monolith", "scale out", "shared store", "Eager-load", "composite index", "Write-through",
  "Invalidate the key", "Nightly ETL", "message queue", "dead-letter queue", "Idempotency keys", "Token-bucket", "TTL jitter",
];

test("play Act I through the Thundering Herd to an ending", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await joinAsGuest(page);
  await page.goto("/bottleneck");
  await page.getByRole("button", { name: "Begin" }).click();
  for (const text of PATH) {
    const choice = page.getByRole("button", { name: new RegExp(text) });
    await readAll(page);
    await choice.click();
    await page.getByRole("button", { name: "Continue" }).click();
  }
  await expect(page.getByRole("region", { name: /Boss battle/ })).toBeVisible();
  await page.getByRole("button", { name: "See what happens next" }).click();
  await expect(page.getByRole("heading", { name: "The Steady State Holds" })).toBeVisible();
  await readAll(page);
  await expect(page.getByText(/Architecture Health/)).toBeVisible();
  await expect(page.getByText(/Your queue workers|your (app servers|primary database|read replicas|queue workers)/i).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Replay Act I" })).toBeVisible();
});
