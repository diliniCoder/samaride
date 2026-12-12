import { describe, expect, it } from "vitest";
import { payHereResult, waitForPayment } from "../src/lib/payhere";

describe("PayHere return", () => {
  it("reads only the two values PayHere's return and cancel links carry", () => {
    expect(payHereResult("?payhere=return")).toBe("return");
    expect(payHereResult("?payhere=cancel")).toBe("cancel");
    expect(payHereResult("?payhere=paid")).toBeNull();
    expect(payHereResult("")).toBeNull();
  });

  it("asks again until the payment shows, then stops", async () => {
    let calls = 0;
    const result = await waitForPayment(async () => ++calls, (n) => n >= 3, 10, 0);
    expect(result).toBe(3);
    expect(calls).toBe(3);
  });

  it("gives up after the last try and keeps going past errors", async () => {
    let calls = 0;
    const result = await waitForPayment(async () => {
      calls++;
      throw new Error("offline");
    }, () => true, 4, 0);
    expect(result).toBeNull();
    expect(calls).toBe(4);
  });
});
