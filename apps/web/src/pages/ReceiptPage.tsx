import { lazy, Suspense, useEffect, useState } from "react";
import SplitResults from "../components/SplitResults";
import { api, type Ride } from "../lib/api";
import { riderColour } from "../lib/format";

const MapView = lazy(() => import("../components/MapView"));

/** A rider's receipt, opened from the link shared after a ride is saved. */
export default function ReceiptPage({ rideId, riderId }: { rideId: string; riderId: string | null }) {
  const [ride, setRide] = useState<Ride | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.ride(rideId).then(setRide).catch((e: Error) => setError(e.message));
  }, [rideId]);

  if (error) return <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>;
  if (!ride) return <p className="text-slate-600">Loading receipt…</p>;

  const rider = ride.riders.find((r) => r.id === riderId);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <p className="text-sm text-slate-600">{new Date(ride.createdAt).toLocaleString("en-LK")}</p>
        <h1 className="text-2xl font-bold text-slate-900">{rider ? `${rider.name}'s fair share` : "Shared ride receipt"}</h1>
        <p className="text-sm text-slate-600">
          From {ride.pickup.label ?? "the pickup"} with {ride.riders.map((r) => r.name).join(", ")}
        </p>
      </header>
      <div className="h-[300px]">
        <Suspense fallback={<div className="h-full animate-pulse rounded-xl bg-slate-100" />}>
          <MapView
            path={ride.path}
            markers={[
              { key: "p", place: ride.pickup, colour: "#111827", label: "Pickup", kind: "pickup" },
              ...ride.riders.map((r, i) => ({ key: r.id, place: r.dropoff, colour: riderColour(i), label: r.name, kind: "dropoff" as const })),
            ]}
          />
        </Suspense>
      </div>
      <SplitResults quote={ride} focusRiderId={rider?.id} />
    </div>
  );
}
