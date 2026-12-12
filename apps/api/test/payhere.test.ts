import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig, payHereConfig } from "../src/config.js";
import { checkoutHash, formatAmount, isGenuineNotification, notifySignature, type PayHereConfig } from "../src/payhere.js";
import { MemoryRideRepository, MemoryTripRepository } from "../src/repository.js";
import { estimateRouter } from "../src/routing.js";

// Made-up test values, not a real PayHere account.
const payhere: PayHereConfig = {
  merchantId: "1211149",
  merchantSecret: "test-secret-not-real",
  publicApiUrl: "https://api.samaride.example",
  publicWebUrl: "https://samaride.example",
};
const md5 = (t: string) => createHash("md5").update(t).digest("hex").toUpperCase();
const campus = { lat: 6.9022, lng: 79.8607, label: "University of Colombo" };
const maharagama = { lat: 6.8481, lng: 79.9265, label: "Maharagama" };

describe("PayHere signatures", () => {
  it("formats amounts the way the docs ask: two decimals, no thousands separator", () => {
    expect(formatAmount(1000)).toBe("1000.00");
    expect(formatAmount(276)).toBe("276.00");
    expect(formatAmount(1234567.5)).toBe("1234567.50");
    expect(() => formatAmount(0)).toThrow();
  });

  it("builds the checkout hash from merchant id, order id, amount, currency and the hashed secret", () => {
    const expected = md5("1211149" + "ORDER1" + "1000.00" + "LKR" + md5("test-secret-not-real"));
    expect(checkoutHash("1211149", "ORDER1", "1000.00", "LKR", "test-secret-not-real")).toBe(expected);
  });

  it("accepts only notifications signed with our secret, for our merchant", () => {
    const n = { merchant_id: "1211149", order_id: "ORDER1", payhere_amount: "1000.00", payhere_currency: "LKR", status_code: "2", md5sig: "" };
    n.md5sig = notifySignature(n, payhere.merchantSecret);
    expect(n.md5sig).toBe(md5("1211149ORDER11000.00LKR2" + md5("test-secret-not-real")));
    expect(isGenuineNotification(n, payhere)).toBe(true);
    expect(isGenuineNotification({ ...n, md5sig: n.md5sig.toLowerCase() }, payhere)).toBe(true);
    expect(isGenuineNotification({ ...n, payhere_amount: "1.00" }, payhere)).toBe(false); // amount changed after signing
    expect(isGenuineNotification({ ...n, status_code: "-2" }, payhere)).toBe(false);
    expect(isGenuineNotification({ ...n, merchant_id: "999" }, payhere)).toBe(false);
    expect(isGenuineNotification({ ...n, md5sig: "" }, payhere)).toBe(false);
    expect(isGenuineNotification(n, { ...payhere, merchantSecret: "other" })).toBe(false);
  });
});

describe("PayHere config", () => {
  it("stays off until the merchant id, secret and public API address are all set", () => {
    expect(payHereConfig(loadConfig({}))).toBeUndefined();
    expect(payHereConfig(loadConfig({ PAYHERE_MERCHANT_ID: "1", PAYHERE_MERCHANT_SECRET: "s" }))).toBeUndefined();
    expect(
      payHereConfig(loadConfig({ PAYHERE_MERCHANT_ID: "1", PAYHERE_MERCHANT_SECRET: "s", PUBLIC_API_URL: "https://api.example.com" })),
    ).toMatchObject({ merchantId: "1", publicApiUrl: "https://api.example.com" });
  });
});

interface Trip { id: string; riderId: string; payments: { passengerId: string; provider: string; reference?: string }[]; pool: { settlement: { passengerId: string; pays: number }[] } }

function server(withPayHere: boolean) {
  let s: Server;
  let base = "";
  beforeAll(async () => {
    const app = createApp({
      router: estimateRouter,
      rides: new MemoryRideRepository(),
      trips: new MemoryTripRepository(),
      corsOrigins: ["http://localhost:5173"],
      ...(withPayHere ? { payhere } : {}),
    });
    s = app.listen(0);
    await new Promise((r) => s.once("listening", r));
    base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    s.close();
  });
  const json = (path: string, data: unknown) =>
    fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const form = (path: string, data: Record<string, string>) =>
    fetch(base + path, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(data) });
  const book = async (paymentMethod: string) => {
    const res = await json("/api/trips", { vehicle: "tuk", mode: "share", pickup: campus, dropoff: maharagama, riderName: "Dilini Perera", paymentMethod, seed: 7 });
    return ((await res.json()) as { trip: Trip }).trip;
  };
  const get = async (id: string) => ((await (await fetch(`${base}/api/trips/${id}`)).json()) as { trip: Trip }).trip;
  return { json, form, book, get };
}

describe("Online payment without PayHere keys", () => {
  const api = server(false);

  it("tells the app to simulate the payment", async () => {
    const trip = await api.book("online");
    const res = await api.json(`/api/trips/${trip.id}/payhere/checkout`, {});
    expect(await res.json()).toEqual({ mode: "simulated" });
    expect((await api.json(`/api/trips/${trip.id}/payments`, { passengerId: trip.riderId })).status).toBe(201);
  });

  it("has no notify endpoint", async () => {
    expect((await api.form("/api/payhere/notify", { order_id: "x" })).status).toBe(404);
  });
});

describe("Online payment with the PayHere sandbox", () => {
  const api = server(true);
  const signed = (orderId: string, amount: string, status = "2", currency = "LKR") => {
    const n = { merchant_id: payhere.merchantId, order_id: orderId, payhere_amount: amount, payhere_currency: currency, status_code: status, payment_id: "320025023469", method: "VISA" };
    return { ...n, md5sig: notifySignature(n, payhere.merchantSecret) };
  };

  it("gives signed checkout fields for the rider's share, without the secret", async () => {
    const trip = await api.book("online");
    const me = trip.pool.settlement.find((s) => s.passengerId === trip.riderId)!;
    const res = await api.json(`/api/trips/${trip.id}/payhere/checkout`, {});
    const body = (await res.json()) as { mode: string; action: string; fields: Record<string, string> };
    expect(body.mode).toBe("payhere");
    expect(body.action).toBe("https://sandbox.payhere.lk/pay/checkout");
    expect(body.fields).toMatchObject({
      merchant_id: payhere.merchantId,
      order_id: trip.id,
      amount: formatAmount(me.pays),
      currency: "LKR",
      first_name: "Dilini",
      last_name: "Perera",
      notify_url: "https://api.samaride.example/api/payhere/notify",
      return_url: `https://samaride.example/trip/${trip.id}?payhere=return`,
      cancel_url: `https://samaride.example/trip/${trip.id}?payhere=cancel`,
      hash: checkoutHash(payhere.merchantId, trip.id, formatAmount(me.pays), "LKR", payhere.merchantSecret),
    });
    expect(JSON.stringify(body)).not.toContain(payhere.merchantSecret);
  });

  it("refuses checkout for a cash trip", async () => {
    const trip = await api.book("cash");
    expect((await api.json(`/api/trips/${trip.id}/payhere/checkout`, {})).status).toBe(409);
  });

  it("does not let the app mark an online trip paid by itself", async () => {
    const trip = await api.book("online");
    expect((await api.json(`/api/trips/${trip.id}/payments`, { passengerId: trip.riderId })).status).toBe(409);
    expect((await api.get(trip.id)).payments).toEqual([]);
  });

  it("records the payment once when PayHere's signed notification says success", async () => {
    const trip = await api.book("online");
    const me = trip.pool.settlement.find((s) => s.passengerId === trip.riderId)!;
    const note = signed(trip.id, formatAmount(me.pays));

    const first = await api.form("/api/payhere/notify", note);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true, recorded: true });
    const again = await api.form("/api/payhere/notify", note); // PayHere may send it again
    expect(await again.json()).toEqual({ ok: true, recorded: false });

    const saved = await api.get(trip.id);
    expect(saved.payments).toEqual([expect.objectContaining({ passengerId: trip.riderId, provider: "payhere", reference: "320025023469", amount: me.pays })]);
    expect((await api.json(`/api/trips/${trip.id}/payhere/checkout`, {})).status).toBe(409); // already paid
  });

  it("ignores forged, failed, wrong-amount and wrong-currency notifications", async () => {
    const trip = await api.book("online");
    const me = trip.pool.settlement.find((s) => s.passengerId === trip.riderId)!;
    const amount = formatAmount(me.pays);

    expect((await api.form("/api/payhere/notify", { ...signed(trip.id, amount), md5sig: "0".repeat(32) })).status).toBe(400);
    expect((await api.form("/api/payhere/notify", { ...signed(trip.id, amount), payhere_amount: "1.00" })).status).toBe(400);
    expect(await (await api.form("/api/payhere/notify", signed(trip.id, amount, "-2"))).json()).toEqual({ ok: true, recorded: false });
    expect((await api.form("/api/payhere/notify", signed(trip.id, "1.00"))).status).toBe(400); // signed, but not the fare
    expect((await api.form("/api/payhere/notify", signed(trip.id, amount, "2", "USD"))).status).toBe(400);
    expect((await api.form("/api/payhere/notify", signed("00000000-0000-4000-8000-000000000000", amount))).status).toBe(404);
    expect((await api.form("/api/payhere/notify", { order_id: trip.id })).status).toBe(400);
    expect((await api.get(trip.id)).payments).toEqual([]);
  });
});
