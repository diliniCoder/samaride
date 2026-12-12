import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type { VehicleType } from "@samaride/fare-engine";
import PlaceField from "../components/PlaceField";
import SplitResults from "../components/SplitResults";
import { LinkIcon, PlusIcon, TrashIcon } from "../components/icons";
import { Card, ErrorBox, inputClass, MapFallback, PrimaryButton, SecondaryButton } from "../components/ui";
import type { MapMarker } from "../components/MapView";
import { api, ApiError, type Place, type Quote, type QuoteRequest, type Ride } from "../lib/api";
import { PRESET_PLACES, lkr, riderColour } from "../lib/format";

const MapView = lazy(() => import("../components/MapView"));

interface RiderDraft {
  key: number;
  name: string;
  dropoff: Place | null;
}

const MIN_RIDERS = 2;
const MAX_RIDERS = 4;
let nextKey = 3;

const preset = (label: string) => ({ ...PRESET_PLACES.find((p) => p.label === label)! });

export default function BookingPage() {
  const [vehicles, setVehicles] = useState<VehicleType[]>([]);
  const [vehicle, setVehicle] = useState("tuk");
  const [pickup, setPickup] = useState<Place | null>(preset("University of Colombo"));
  const [riders, setRiders] = useState<RiderDraft[]>([
    { key: 1, name: "", dropoff: null },
    { key: 2, name: "", dropoff: null },
  ]);
  const [roundTo, setRoundTo] = useState<1 | 5 | 10>(10);
  const [picking, setPicking] = useState<"pickup" | number | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [ride, setRide] = useState<Ride | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"quote" | "save" | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    api.vehicles().then((v) => setVehicles(v.filter((x) => x.canShare))).catch((e: Error) => setError(e.message));
  }, []);

  // Any change to the trip makes an old quote out of date.
  const edit = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setQuote(null);
    setRide(null);
  };
  const updateRider = (key: number, patch: Partial<RiderDraft>) =>
    edit(setRiders)(riders.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const pickOnMap = (place: Place) => {
    if (picking === "pickup") edit(setPickup)(place);
    else if (typeof picking === "number") updateRider(picking, { dropoff: place });
    setPicking(null);
  };

  const selected = vehicles.find((v) => v.id === vehicle);
  const maxRiders = selected?.seats ?? MAX_RIDERS;

  const problems = useMemo(() => {
    const list: string[] = [];
    if (riders.length > maxRiders) list.push(`A ${selected?.label.toLowerCase() ?? "vehicle"} has ${maxRiders} passenger seats. Remove a rider or choose a car.`);
    if (!pickup) list.push("Set the pickup point.");
    riders.forEach((r, i) => {
      if (!r.name.trim()) list.push(`Enter a name for rider ${i + 1}.`);
      if (!r.dropoff) list.push(`Set a drop-off for rider ${i + 1}.`);
    });
    return list;
  }, [pickup, riders, maxRiders, selected]);

  const request = (): QuoteRequest => ({
    vehicle,
    pickup: pickup!,
    riders: riders.map((r) => ({ name: r.name.trim(), dropoff: r.dropoff! })),
    roundTo,
  });

  const run = async (kind: "quote" | "save") => {
    setError(null);
    setBusy(kind);
    try {
      if (kind === "quote") setQuote(await api.quote(request()));
      else {
        const saved = await api.saveRide(request());
        setRide(saved);
        setQuote(saved);
      }
    } catch (e) {
      const err = e as ApiError;
      setError([err.message, ...(err.issues ?? []).map((i) => i.message)].join(" · "));
    } finally {
      setBusy(null);
    }
  };

  const receiptUrl = (rideId: string, riderId: string) => `${window.location.origin}/ride/${rideId}?rider=${riderId}`;
  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      window.prompt("Copy this link", text);
    }
  };

  const markers: MapMarker[] = [
    ...(pickup ? [{ key: "pickup", place: pickup, colour: "#111827", label: "Pickup", kind: "pickup" as const }] : []),
    ...riders.flatMap((r, i) =>
      r.dropoff ? [{ key: `r${r.key}`, place: r.dropoff, colour: riderColour(i), label: r.name.trim() || `Rider ${i + 1}`, kind: "dropoff" as const }] : [],
    ),
  ];
  const pickingLabel =
    picking === "pickup" ? "the pickup" : typeof picking === "number" ? `${riders.find((r) => r.key === picking)?.name || "the rider"}'s drop-off` : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:gap-6">
      <Card className="self-start">
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!problems.length) void run("quote");
          }}
        >
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Split a fare with friends</h1>
            <p className="mt-1 text-sm text-slate-600">Already riding together from one place? Each person pays a fair part for the distance they use.</p>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-slate-700">Vehicle</legend>
            <div className="grid grid-cols-3 gap-2">
              {(vehicles.length ? vehicles : [{ id: "tuk", label: "Tuk" } as VehicleType]).map((v) => (
                <label
                  key={v.id}
                  className={`cursor-pointer rounded-xl border px-3 py-2.5 text-center text-sm transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-600 ${
                    vehicle === v.id ? "border-teal-600 bg-teal-50 font-medium text-teal-800" : "border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <input type="radio" name="vehicle" value={v.id} checked={vehicle === v.id} onChange={() => edit(setVehicle)(v.id)} className="sr-only" />
                  {v.label}
                  {v.perKm !== undefined && <span className="block text-xs text-slate-600">{lkr(v.perKm)}/km</span>}
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="pickup" className="mb-2 block text-sm font-medium text-slate-700">
              Everyone is picked up at
            </label>
            <PlaceField hasVisibleLabel id="pickup" label="pickup" value={pickup} onChange={edit(setPickup)} onPickOnMap={() => setPicking(picking === "pickup" ? null : "pickup")} picking={picking === "pickup"} />
          </div>

          <fieldset className="space-y-3">
            <legend className="mb-1 text-sm font-medium text-slate-700">Riders and where they get off</legend>
            {riders.map((r, i) => (
              <div key={r.key} className="rounded-xl border border-slate-200 bg-white p-3" style={{ borderLeft: `4px solid ${riderColour(i)}` }}>
                <div className="mb-2 flex items-center gap-2">
                  <input
                    aria-label={`Rider ${i + 1} name`}
                    placeholder={`Rider ${i + 1} name`}
                    value={r.name}
                    maxLength={40}
                    onChange={(e) => updateRider(r.key, { name: e.target.value })}
                    className={`${inputClass} min-w-0 flex-1`}
                  />
                  {riders.length > MIN_RIDERS && (
                    <button
                      type="button"
                      aria-label={`Remove rider ${i + 1}`}
                      onClick={() => edit(setRiders)(riders.filter((x) => x.key !== r.key))}
                      className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                    >
                      <TrashIcon />
                    </button>
                  )}
                </div>
                <PlaceField
                  id={`dropoff-${r.key}`}
                  label={`rider ${i + 1} drop-off`}
                  value={r.dropoff}
                  onChange={(p) => updateRider(r.key, { dropoff: p })}
                  onPickOnMap={() => setPicking(picking === r.key ? null : r.key)}
                  picking={picking === r.key}
                />
              </div>
            ))}
            {riders.length < maxRiders && (
              <button
                type="button"
                onClick={() => edit(setRiders)([...riders, { key: nextKey++, name: "", dropoff: null }])}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                <PlusIcon /> Add a rider
              </button>
            )}
          </fieldset>

          <div className="flex items-center gap-3">
            <label htmlFor="round" className="text-sm text-slate-700">
              Round to
            </label>
            <select
              id="round"
              value={roundTo}
              onChange={(e) => edit(setRoundTo)(Number(e.target.value) as 1 | 5 | 10)}
              className={`${inputClass} w-auto`}
            >
              <option value={1}>Rs 1</option>
              <option value={5}>Rs 5</option>
              <option value={10}>Rs 10</option>
            </select>
          </div>

          {problems.length > 0 && <p className="text-sm text-slate-600">{problems[0]}</p>}
          {error && <ErrorBox>{error}</ErrorBox>}

          <PrimaryButton type="submit" disabled={problems.length > 0 || busy !== null}>
            {busy === "quote" ? "Working out the fair split…" : "Get fair split"}
          </PrimaryButton>
        </form>
      </Card>

      <div className="space-y-6">
        <div className="h-[34vh] min-h-[240px] lg:h-[420px]">
          <Suspense fallback={<MapFallback />}>
            <MapView markers={markers} path={quote?.path} onPick={picking !== null ? pickOnMap : undefined} picking={pickingLabel} />
          </Suspense>
        </div>

        {quote ? (
          <>
            <SplitResults quote={quote} />
            {ride ? (
              <section className="rounded-2xl border border-teal-200 bg-teal-50 p-4">
                <h3 className="font-semibold text-teal-900">Ride saved. Send each rider their receipt:</h3>
                <ul className="mt-2 space-y-2">
                  {ride.riders.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 text-sm">
                      <span>{r.name}</span>
                      <button
                        type="button"
                        onClick={() => copy(receiptUrl(ride.id, r.id), r.id)}
                        className="flex items-center gap-1.5 rounded-xl border border-teal-300 bg-white px-3 py-2 font-medium text-teal-800 hover:bg-teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                      >
                        <LinkIcon /> {copied === r.id ? "Copied" : "Copy receipt link"}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <SecondaryButton type="button" className="w-full" onClick={() => void run("save")} disabled={busy !== null}>
                {busy === "save" ? "Saving…" : "Confirm ride and create receipts"}
              </SecondaryButton>
            )}
          </>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-600">
            Add the riders and their drop-offs, then press <strong>Get fair split</strong>. Each rider pays for the part of
            the trip they use, so nobody pays for someone else&apos;s longer ride.
          </div>
        )}
      </div>
    </div>
  );
}
