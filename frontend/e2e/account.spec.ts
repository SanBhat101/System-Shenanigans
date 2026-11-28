import { expect, test } from "@playwright/test";
import { joinAsGuest } from "./helpers";

test("save-progress sheet covers the viewport, not just the top bar", async ({ page }) => {
  await joinAsGuest(page);
  await page.getByRole("button", { name: "Save progress" }).click();
  const dialog = page.getByRole("dialog", { name: "Save your progress" });
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  const bar = (await page.locator(".topbar").boundingBox())!;
  expect(box.y).toBeGreaterThan(bar.y + bar.height); // fully below the bar, not clipped inside it
  await expect(page.getByLabel("Username")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Save account" })).toBeInViewport();
});

test("a guest can sign out after a warning", async ({ page }) => {
  await joinAsGuest(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("dialog", { name: "Sign out of this guest?" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out anyway" }).click();
  await expect(page.getByRole("button", { name: "Play as guest" })).toBeVisible();
});
