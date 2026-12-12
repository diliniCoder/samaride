import { describe, expect, it } from "vitest";
import { parseRoute } from "../src/lib/router";

const id = "3f2b8c1e-9a4d-4c7e-8b1a-2d5e6f7a8b9c";

describe("routes", () => {
  it("opens the ride flow at the start and the group split at /split", () => {
    expect(parseRoute("/", "")).toEqual({ name: "ride" });
    expect(parseRoute("/split/", "")).toEqual({ name: "split" });
    expect(parseRoute("/rides", "")).toEqual({ name: "rides" });
  });

  it("reads trip and receipt links", () => {
    expect(parseRoute(`/trip/${id}`, "")).toEqual({ name: "trip", tripId: id });
    expect(parseRoute(`/trip/${id}/driver`, "")).toEqual({ name: "driver", tripId: id });
    expect(parseRoute(`/ride/${id}`, "?rider=abc")).toEqual({ name: "receipt", rideId: id, riderId: "abc" });
  });

  it("does not accept broken ids", () => {
    expect(parseRoute("/trip/123", "")).toEqual({ name: "notFound" });
    expect(parseRoute("/anything", "")).toEqual({ name: "notFound" });
  });
});
