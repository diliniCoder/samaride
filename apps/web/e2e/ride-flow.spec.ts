import { expect, test } from "@playwright/test";

test("book a shared tuk, ride, get your slip at your stop and see it in your rides", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Where to?" })).toBeVisible();

  await page.getByLabel("Your name").fill("Dilini");
  await page.getByLabel("Drop-off", { exact: true }).selectOption("Maharagama");
  await page.getByRole("button", { name: "See prices" }).click();

  await expect(page.getByRole("radio", { name: /^Tuk/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /^Share/ })).toBeChecked();
  await expect(page.getByText("Pay with")).toHaveCount(0); // SamaRide takes no payments
  await page.getByRole("button", { name: "Book shared tuk" }).click();

  await expect(page).toHaveURL(/\/trip\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: /is on the way/ })).toBeVisible();
  await page.getByRole("button", { name: "Start the ride" }).click();
  await expect(page.getByText("Your fare now")).toBeVisible();
  await page.getByRole("button", { name: "Skip to my stop" }).click();

  // At the stop: a slip with the share and how it was worked out, and nothing to pay in the app.
  await expect(page.getByRole("heading", { name: /^Dilini, your share is Rs/ })).toBeVisible();
  await expect(page.getByText("How your fare was worked out")).toBeVisible();

  // Opening the trip again shows the slip.
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Dilini, your share is Rs/ })).toBeVisible();

  await page.getByRole("button", { name: "Your rides" }).click();
  await expect(page.getByRole("heading", { name: "Your rides" })).toBeVisible();
  await expect(page.getByRole("link", { name: /University of Colombo to Maharagama/ })).toBeVisible();
});

test("the driver's view shows the total adding up from each stretch", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Your name").fill("Nethmi");
  await page.getByLabel("Drop-off", { exact: true }).selectOption("Nugegoda");
  await page.getByRole("button", { name: "See prices" }).click();
  await page.getByRole("button", { name: "Book shared tuk" }).click();
  await page.getByRole("button", { name: "Start the ride" }).click();
  await page.getByRole("button", { name: "Skip to my stop" }).click();
  await page.getByRole("link", { name: "See how the driver's total adds up" }).click();

  await expect(page).toHaveURL(/\/trip\/[0-9a-f-]{36}\/driver$/);
  await expect(page.getByRole("heading", { name: /^The driver gets Rs/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Each stretch of road" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Each rider's share" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Checked: the driver gets at least the meter fare");
  await page.getByRole("button", { name: "Back to the slip" }).click();
  await expect(page.getByRole("heading", { name: /^Nethmi, your share is Rs/ })).toBeVisible();
});

test("a bike can only go solo", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Your name").fill("Kasun");
  await page.getByLabel("Drop-off", { exact: true }).selectOption("Borella");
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
  await page.getByLabel("Drop-off", { exact: true }).selectOption("Nugegoda");
  await page.getByRole("button", { name: "See prices" }).click();
  await page.getByRole("button", { name: /^Book / }).click();
  await expect(page.getByText("Enter your name so the driver knows who to pick up.")).toBeVisible();
  await expect(page.getByLabel("Your name")).toBeFocused();
});

test("a ride can be cancelled before it starts", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("samaride.rides"));
  await page.getByLabel("Your name").fill("Amaya");
  await page.getByLabel("Drop-off", { exact: true }).selectOption("Borella");
  await page.getByRole("button", { name: "See prices" }).click();
  await page.getByRole("button", { name: "Book shared tuk" }).click();
  await expect(page.getByRole("heading", { name: /is on the way/ })).toBeVisible();
  await page.getByRole("button", { name: "Cancel ride" }).click();

  await expect(page.getByRole("heading", { name: "Where to?" })).toBeVisible();
  await page.getByRole("link", { name: "Your rides" }).click();
  await expect(page.getByText("No rides yet.")).toBeVisible();
});
