import { useState } from "react";
import VehicleIcon from "../components/VehicleIcon";
import { Card, PrimaryButton } from "../components/ui";
import { loadRides } from "../lib/history";
import { lkr } from "../lib/format";
import { navigate } from "../lib/router";

const VEHICLE_NAMES: Record<string, string> = { bike: "Bike", tuk: "Tuk", mini: "Mini car", car: "Car" };

/** Your rides on this device, newest first. Opening one shows its trip summary. */
export default function HistoryPage() {
  const [rides] = useState(loadRides);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Your rides</h1>
        <p className="mt-1 text-sm text-slate-600">Kept on this device only. Open a ride to see how its fare was worked out.</p>
      </div>
      {rides.length === 0 ? (
        <Card>
          <p className="text-slate-700">No rides yet.</p>
          <PrimaryButton type="button" className="mt-4" onClick={() => navigate("/")}>
            Book a ride
          </PrimaryButton>
        </Card>
      ) : (
        <ul className="space-y-2">
          {rides.map((r) => (
            <li key={r.id}>
              <a
                href={`/trip/${r.id}`}
                onClick={(e) => (e.preventDefault(), navigate(`/trip/${r.id}`))}
                className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-teal-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                <VehicleIcon id={r.vehicle} className="shrink-0 text-slate-600" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-900">
                    {r.from} to {r.to}
                  </span>
                  <span className="block text-xs text-slate-600">
                    {new Date(r.createdAt).toLocaleString("en-LK", { dateStyle: "medium", timeStyle: "short" })} · {VEHICLE_NAMES[r.vehicle] ?? r.vehicle} ·{" "}
                    {r.mode === "share" ? "shared" : "solo"}
                  </span>
                </span>
                <span className="text-right">
                  {r.share !== undefined ? (
                    <>
                      <span className="block font-semibold text-slate-900">{lkr(r.share)}</span>
                      {r.share < r.soloFare && <span className="block text-xs text-teal-800">saved {lkr(r.soloFare - r.share)}</span>}
                    </>
                  ) : (
                    <span className="block text-sm text-slate-600">Not finished</span>
                  )}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
