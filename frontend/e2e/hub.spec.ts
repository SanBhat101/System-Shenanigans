import { expect, test } from "@playwright/test";
import { joinAsGuest } from "./helpers";

test("hub shows three bays and navigates to the codex", async ({ page }) => {
  await joinAsGuest(page);
  for (const name of ["The Great Bottleneck", "Works On My Machine", "Chaos Monkey Inc."]) {
    await expect(page.getByRole("button", { name: new RegExp(name) })).toBeVisible();
  }
  await page.getByRole("link", { name: "Codex" }).click();
  await expect(page.getByText(/0 of \d+ unlocked/)).toBeVisible();
});
