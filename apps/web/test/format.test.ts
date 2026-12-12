import { describe, expect, it } from "vitest";
import { PRESET_PLACES, RIDER_COLOURS, km, lkr, riderColour } from "../src/lib/format";

describe("format helpers", () => {
  it("formats rupees with grouping", () => {
    expect(lkr(1940)).toBe("Rs 1,940");
    expect(lkr(393.4)).toBe("Rs 393.4");
  });

  it("formats kilometres with one decimal", () => {
    expect(km(12.345)).toBe("12.3 km");
  });

  it("gives each of four riders a different colour", () => {
    expect(new Set([0, 1, 2, 3].map(riderColour)).size).toBe(4);
    expect(riderColour(4)).toBe(RIDER_COLOURS[0]);
  });

  it("keeps preset places inside Sri Lanka", () => {
    for (const p of PRESET_PLACES) {
      expect(p.lat).toBeGreaterThan(5.8);
      expect(p.lat).toBeLessThan(9.9);
      expect(p.lng).toBeGreaterThan(79.5);
      expect(p.lng).toBeLessThan(82);
    }
  });
});
