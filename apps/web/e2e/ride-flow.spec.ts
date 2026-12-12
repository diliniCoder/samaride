import { expect, test } from "@playwright/test";

test("book a shared tuk, ride, pay at the drop-off and get a receipt", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Where to?" })).toBeVisible();

  await page.getByLabel("Your name").fill("Dilini");
  await page.getByLabel("drop-off", { exact: true }).selectOption("Maharagama");
  await page.getByRole("button", { name: "See prices" }).click();

  await expect(page.getByRole("radio", { name: /^Tuk/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /^Share/ })).toBeChecked();
  await page.getByRole("button", { name: "Book shared tuk" }).click();

  await expect(page).toHaveURL(/\/trip\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: /is on the way/ })).toBeVisible();
  await page.getByRole("button", { name: "Start the ride" }).click();
  await expect(page.getByText("Your fare now")).toBeVisible();
  await page.getByRole("button", { name: "Skip to my stop" }).click();

  await expect(page.getByRole("heading", { name: /You've arrived\. Pay Rs/ })).toBeVisible();
  await page.getByText("QR (LankaQR)").click();
  await page.getByRole("button", { name: /^Pay Rs/ }).click();

  await expect(page.getByRole("heading", { name: /^Dilini paid Rs/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Share on WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);

  // The receipt link opens the receipt again, without paying twice.
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Dilini paid Rs/ })).toBeVisible();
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
