import { expect, type Page } from "@playwright/test";

export async function joinAsGuest(page: Page, name = "Tester") {
  await page.goto("/");
  await page.fill("#dn", name);
  await page.getByRole("button", { name: "Play as guest" }).click();
  await expect(page.getByRole("heading", { name: "The Ops Deck" })).toBeVisible();
}
