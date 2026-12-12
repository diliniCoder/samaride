import { useEffect, useState } from "react";

/** A tiny router: the app has a handful of screens, so a router library is not needed. */
export type Route =
  | { name: "ride" }
  | { name: "split" }
  | { name: "rides" }
  | { name: "receipt"; rideId: string; riderId: string | null }
  | { name: "trip"; tripId: string }
  | { name: "driver"; tripId: string }
  | { name: "notFound" };

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export function parseRoute(pathname: string, search: string): Route {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return { name: "ride" };
  if (path === "/split") return { name: "split" };
  if (path === "/rides") return { name: "rides" };
  const ride = path.match(new RegExp(`^/ride/(${UUID})$`, "i"));
  if (ride) return { name: "receipt", rideId: ride[1]!, riderId: new URLSearchParams(search).get("rider") };
  const trip = path.match(new RegExp(`^/trip/(${UUID})$`, "i"));
  if (trip) return { name: "trip", tripId: trip[1]! };
  const driver = path.match(new RegExp(`^/trip/(${UUID})/driver$`, "i"));
  if (driver) return { name: "driver", tripId: driver[1]! };
  return { name: "notFound" };
}

export function navigate(to: string) {
  window.history.pushState(null, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}

export function useRoute(): Route {
  const read = () => parseRoute(window.location.pathname, window.location.search);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => setRoute(read());
    window.addEventListener("popstate", onChange);
    return () => window.removeEventListener("popstate", onChange);
  }, []);
  return route;
}
