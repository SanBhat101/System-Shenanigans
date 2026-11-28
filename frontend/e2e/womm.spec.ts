import { expect, test } from "@playwright/test";
import { joinAsGuest } from "./helpers";

test("solve case 1 and unlock case 2", async ({ page }) => {
  await joinAsGuest(page);
  await page.goto("/womm");
  await page.getByRole("link", { name: /The Phantom API Key/ }).click();
  await page.getByRole("button", { name: /Environment variables/ }).click();
  await expect(page.getByText("PAYMENTS_KEY exists on the laptop")).toBeVisible();
  await page.getByLabel(/payment provider is blocking/).check();
  await page.getByLabel(/secret manager/).check();
  await page.getByRole("button", { name: "Deploy the fix" }).click();
  await expect(page.getByRole("alert")).toContainText("Still broken");
  await page.getByLabel(/only in a local .env file/).check();
  await page.getByRole("button", { name: "Deploy the fix" }).click();
  await expect(page.getByText(/belongs in the environment/)).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Open the next case" }).click();
  await expect(page.getByRole("heading", { name: "The Case of the Case" })).toBeVisible();
});
