import { expect, test } from "@playwright/test";

test("three friends share a tuk and get a fair split", async ({ page }) => {
  await page.goto("/split");
  const submit = page.getByRole("button", { name: "Get fair split" });
  await expect(submit).toBeDisabled();

  await page.getByLabel("Rider 1 name").fill("Dilini");
  await page.getByLabel("rider 1 drop-off", { exact: true }).selectOption("Borella");
  await page.getByLabel("Rider 2 name").fill("Kasun");
  await page.getByLabel("rider 2 drop-off", { exact: true }).selectOption("Nugegoda");
  await page.getByRole("button", { name: "Add a rider" }).click();
  await page.getByLabel("Rider 3 name").fill("Nethmi");
  await page.getByLabel("rider 3 drop-off", { exact: true }).selectOption("Maharagama");
  await submit.click();

  const total = Number((await page.getByTestId("total-fare").innerText()).replace(/[^0-9]/g, ""));
  const cards = page.getByTestId("rider-share");
  await expect(cards).toHaveCount(3);
  const amounts = await cards.evaluateAll((els) =>
    els.map((e) => Number((e.querySelector(".text-2xl")?.textContent ?? "").replace(/[^0-9]/g, ""))),
  );
  expect(amounts.reduce((a, b) => a + b, 0)).toBe(total);

  await page.getByRole("button", { name: "Confirm ride and create receipts" }).click();
  await expect(page.getByText("Ride saved")).toBeVisible();
  await expect(page.getByRole("button", { name: /Copy receipt link/ })).toHaveCount(3);
});

test("a receipt link shows one rider's share", async ({ page, request }) => {
  const res = await request.post("/api/rides", {
    data: {
      vehicle: "tuk",
      pickup: { lat: 6.9022, lng: 79.8607, label: "University of Colombo" },
      riders: [
        { name: "Dilini", dropoff: { lat: 6.9147, lng: 79.8778 } },
        { name: "Kasun", dropoff: { lat: 6.8649, lng: 79.8997 } },
      ],
    },
  });
  const { ride } = await res.json();
  await page.goto(`/ride/${ride.id}?rider=${ride.riders[1].id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kasun's fair share");
});
