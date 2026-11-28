import { expect, test } from "@playwright/test";
import { joinAsGuest } from "./helpers";

test("buy hardware, unleash the monkey, and keep progress after reload", async ({ page }) => {
  await joinAsGuest(page);
  await page.goto("/chaos");
  await expect(page.getByText("Era 1: Garage Server")).toBeVisible();
  await page.getByRole("button", { name: /^Buy for 10/ }).click(); // RAM kit
  await expect(page.getByText("RAM Kit ×1")).toBeVisible();
  await page.getByRole("button", { name: "Unleash the monkey" }).click();
  await expect(page.getByText(/Chaos experiment/)).toBeVisible();
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.getByText("RAM Kit ×1")).toBeVisible();
  await expect(page.getByRole("button", { name: /Monkey resting/ })).toBeVisible();
});
