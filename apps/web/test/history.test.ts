import { describe, expect, it } from "vitest";
import { HISTORY_KEY, isFinished, loadRides, removeRide, saveRide, type RideSummary } from "../src/lib/history";

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};
const ride = (id: string, createdAt: string, extra: Partial<RideSummary> = {}): RideSummary => ({
  id,
  createdAt,
  vehicle: "tuk",
  mode: "share",
  from: "Borella",
  to: "Nugegoda",
  soloFare: 470,
  ...extra,
});

describe("ride history", () => {
  it("lists rides newest first", () => {
    const store = memory();
    saveRide(ride("a", "2026-12-10T08:00:00Z"), store);
    saveRide(ride("b", "2026-12-12T08:00:00Z"), store);
    expect(loadRides(store).map((r) => r.id)).toEqual(["b", "a"]);
  });

  it("updates a ride once its slip is shown instead of listing it twice", () => {
    const store = memory();
    saveRide(ride("a", "2026-12-10T08:00:00Z"), store);
    expect(isFinished("a", store)).toBe(false);
    saveRide(ride("a", "2026-12-10T08:00:00Z", { share: 310 }), store);
    expect(loadRides(store)).toEqual([expect.objectContaining({ id: "a", share: 310 })]);
    expect(isFinished("a", store)).toBe(true);
    expect(isFinished("b", store)).toBe(false);
  });

  it("takes a cancelled ride off the list", () => {
    const store = memory();
    saveRide(ride("a", "2026-12-10T08:00:00Z"), store);
    saveRide(ride("b", "2026-12-12T08:00:00Z"), store);
    expect(removeRide("b", store).map((r) => r.id)).toEqual(["a"]);
    expect(loadRides(store).map((r) => r.id)).toEqual(["a"]);
    expect(removeRide("missing", store).map((r) => r.id)).toEqual(["a"]);
  });

  it("copes with broken or missing storage", () => {
    const store = memory();
    store.setItem(HISTORY_KEY, "{not json");
    expect(loadRides(store)).toEqual([]);
    expect(loadRides(null)).toEqual([]);
    expect(saveRide(ride("a", "2026-12-10T08:00:00Z"), null)).toHaveLength(1);
  });
});
