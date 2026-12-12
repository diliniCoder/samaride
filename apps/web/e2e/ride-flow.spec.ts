import { expect, test } from "@playwright/test";

test("book a shared tuk paying cash, ride, pay the driver and see it in your rides", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Where to?" })).toBeVisible();

  await page.getByLabel("Your name").fill("Dilini");
  await page.getByLabel("drop-off", { exact: true }).selectOption("Maharagama");
  await page.getByRole("button", { name: "See prices" }).click();

  await expect(page.getByRole("radio", { name: /^Tuk/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /^Share/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /^Cash/ })).toBeChecked();
  await page.getByRole("button", { name: "Book shared tuk" }).click();

  await expect(page).toHaveURL(/\/trip\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: /is on the way/ })).toBeVisible();
  await page.getByRole("button", { name: "Start the ride" }).click();
  await expect(page.getByText("Your fare now")).toBeVisible();
  await page.getByRole("button", { name: "Skip to my stop" }).click();

  await expect(page.getByRole("heading", { name: /You've arrived\. Pay the driver Rs/ })).toBeVisible();
  await page.getByRole("button", { name: /^I paid Rs .* in cash$/ }).click();

  await expect(page.getByRole("heading", { name: /^Dilini paid Rs/ })).toBeVisible();
  await expect(page.getByText("Paid in cash to the driver")).toBeVisible();

  // Opening the trip again shows the summary, without paying twice.
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Dilini paid Rs/ })).toBeVisible();

  await page.getByRole("button", { name: "Your rides" }).click();
  await expect(page.getByRole("heading", { name: "Your rides" })).toBeVisible();
  await expect(page.getByRole("link", { name: /University of Colombo to Maharagama/ })).toBeVisible();
});

test("without PayHere keys, an online payment goes through at the drop-off without a tap", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Your name").fill("Nethmi");
  await page.getByLabel("drop-off", { exact: true }).selectOption("Nugegoda");
  await page.getByRole("button", { name: "See prices" }).click();
  await page.getByText("Online", { exact: true }).click();
  await page.getByRole("button", { name: "Book shared tuk" }).click();
  await page.getByRole("button", { name: "Start the ride" }).click();
  await page.getByRole("button", { name: "Skip to my stop" }).click();
  await expect(page.getByRole("heading", { name: /^Nethmi paid Rs/ })).toBeVisible();
  await expect(page.getByText("Paid online (demo)")).toBeVisible();
});

test("a bike can only go solo", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Your name").fill("Kasun");
  await page.getByLabel("drop-off", { exact: true }).selectOption("Borella");
  await page.getByRole("button", { name: "See prices" }).click();
  await page.getByText("Bike", { exact: true }).click();
  await expect(page.getByRole("radio", { name: /^Share/ })).toBeDisabled();
  await expect(page.getByText("A bike has one passenger seat")).toBeVisible();
  await expect(page.getByRole("button", { name: "Book solo bike" })).toBeEnabled();
});

test("asks for a name before booking", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("samaride.name"));
  await page.reload();
  await page.getByLabel("drop-off", { exact: true }).selectOption("Nugegoda");
  await page.getByRole("button", { name: "See prices" }).click();
  await page.getByRole("button", { name: /^Book / }).click();
  await expect(page.getByText("Enter your name so the driver knows who to pick up.")).toBeVisible();
  await expect(page.getByLabel("Your name")).toBeFocused();
});
