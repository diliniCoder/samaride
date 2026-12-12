import { lazy, Suspense, useEffect, useRef, useState } from "react";
import PlaceField from "../components/PlaceField";
import VehicleIcon from "../components/VehicleIcon";
import { Card, ErrorBox, inputClass, MapFallback, PrimaryButton, SecondaryButton } from "../components/ui";
import type { MapMarker } from "../components/MapView";
import { api, ApiError, type PaymentMethod, type Place, type TripQuote } from "../lib/api";
import { saveRide, summarise } from "../lib/history";
import { km, lkr, PRESET_PLACES } from "../lib/format";
import { navigate } from "../lib/router";
import { useVehicles } from "../lib/useVehicles";

const MapView = lazy(() => import("../components/MapView"));

const NAME_KEY = "samaride.name";
const preset = (label: string) => ({ ...PRESET_PLACES.find((p) => p.label === label)! });
const savedName = () => {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
};

/** Book a ride: where from and to, then a vehicle and Solo or Share. */
export default function RidePage() {
  const { byId } = useVehicles();
  const [name, setName] = useState(savedName);
  const [pickup, setPickup] = useState<Place | null>(preset("University of Colombo"));
  const [dropoff, setDropoff] = useState<Place | null>(null);
  const [picking, setPicking] = useState<"pickup" | "dropoff" | null>(null);
  const [quote, setQuote] = useState<TripQuote | null>(null);
  const [vehicle, setVehicle] = useState("tuk");
  const [mode, setMode] = useState<"solo" | "share">("share");
  const [payWith, setPayWith] = useState<PaymentMethod>("cash");
  const [busy, setBusy] = useState<"quote" | "book" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [triedPrices, setTriedPrices] = useState(false);
  const [triedBook, setTriedBook] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  // Changing the trip makes old prices out of date.
  const changePlace = (setter: (p: Place) => void) => (p: Place) => {
    setter(p);
    setQuote(null);
    setError(null);
  };

  const option = quote?.options.find((o) => o.vehicle === vehicle);
  useEffect(() => {
    if (option && !option.canShare && mode === "share") setMode("solo");
  }, [option, mode]);

  const nameProblem = !name.trim() ? "Enter your name so the driver knows who to pick up." : null;
  const placeProblem = !pickup
    ? "Choose where to pick you up."
    : !dropoff
      ? "Choose where you're going."
      : pickup.lat === dropoff.lat && pickup.lng === dropoff.lng
        ? "Pickup and drop-off are the same place."
        : null;

  const fail = (e: unknown) => {
    const err = e as ApiError;
    setError([err.message, ...(err.issues ?? []).map((i) => i.message)].join(" "));
  };

  const seePrices = async () => {
    setTriedPrices(true);
    if (placeProblem || !pickup || !dropoff) return;
    setBusy("quote");
    setError(null);
    try {
      setQuote(await api.tripQuote(pickup, dropoff));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const book = async () => {
    setTriedBook(true);
    if (nameProblem) {
      nameRef.current?.focus();
      return;
    }
    if (!pickup || !dropoff) return;
    setBusy("book");
    setError(null);
    try {
      try {
        localStorage.setItem(NAME_KEY, name.trim());
      } catch {
        /* private browsing: nothing to keep */
      }
      const trip = await api.bookTrip({ vehicle, mode, pickup, dropoff, riderName: name.trim(), paymentMethod: payWith });
      saveRide(summarise(trip));
      navigate(`/trip/${trip.id}`);
    } catch (e) {
      fail(e);
      setBusy(null);
    }
  };

  const markers: MapMarker[] = [
    ...(pickup ? [{ key: "pickup", place: pickup, colour: "#0f766e", label: "Pickup", kind: "pickup" as const }] : []),
    ...(dropoff ? [{ key: "dropoff", place: dropoff, colour: "#0f172a", label: "Drop-off", kind: "dropoff" as const }] : []),
  ];
  const label = byId(vehicle)?.label ?? vehicle;
  const tukSource = byId("tuk")?.rateSource;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:gap-6">
      <div className="h-[34vh] min-h-[240px] lg:order-2 lg:sticky lg:top-20 lg:h-[calc(100vh-8rem)]">
        <Suspense fallback={<MapFallback />}>
          <MapView
            markers={markers}
            onPick={picking ? (p) => (changePlace(picking === "pickup" ? setPickup : setDropoff)(p), setPicking(null)) : undefined}
            picking={picking === "pickup" ? "the pickup" : picking === "dropoff" ? "the drop-off" : null}
            label="Map with your pickup and drop-off"
          />
        </Suspense>
      </div>

      <div className="space-y-4 lg:order-1">
        <Card>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Where to?</h1>
          <p className="mt-1 text-sm text-slate-600">Ride alone, or share with people going your way and pay less. The driver still earns at least the normal fare.</p>

          <form
            className="mt-4 space-y-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void seePrices();
            }}
          >
            <div>
              <label htmlFor="rider-name" className="mb-1.5 block text-sm font-medium text-slate-700">
                Your name
              </label>
              <input
                id="rider-name"
                ref={nameRef}
                autoComplete="given-name"
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={triedBook && !!nameProblem}
                aria-describedby={triedBook && nameProblem ? "rider-name-error" : undefined}
                placeholder="For example, Dilini"
                className={inputClass}
              />
              {triedBook && nameProblem && (
                <p id="rider-name-error" className="mt-1 text-sm text-red-700">
                  {nameProblem}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="pickup" className="mb-1.5 block text-sm font-medium text-slate-700">
                Pickup
              </label>
              <PlaceField id="pickup" label="pickup" value={pickup} onChange={changePlace(setPickup)} onPickOnMap={() => setPicking(picking === "pickup" ? null : "pickup")} picking={picking === "pickup"} />
            </div>
            <div>
              <label htmlFor="dropoff" className="mb-1.5 block text-sm font-medium text-slate-700">
                Drop-off
              </label>
              <PlaceField id="dropoff" label="drop-off" value={dropoff} onChange={changePlace(setDropoff)} onPickOnMap={() => setPicking(picking === "dropoff" ? null : "dropoff")} picking={picking === "dropoff"} />
            </div>
            {triedPrices && placeProblem && <p className="text-sm text-red-700">{placeProblem}</p>}
            {!quote && (
              <PrimaryButton type="submit" disabled={busy !== null}>
                {busy === "quote" ? "Checking prices…" : "See prices"}
              </PrimaryButton>
            )}
          </form>
        </Card>

        {error && <ErrorBox>{error}</ErrorBox>}

        {quote && (
          <Card>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-900">Choose a ride</h2>
              <span className="text-sm text-slate-600">{km(quote.routeKm)}</span>
            </div>

            <fieldset className="mt-3">
              <legend className="sr-only">Vehicle</legend>
              <div className="space-y-2">
                {quote.options.map((o) => {
                  const v = byId(o.vehicle);
                  const selected = vehicle === o.vehicle;
                  return (
                    <label
                      key={o.vehicle}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-600 ${
                        selected ? "border-teal-600 bg-teal-50" : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <input type="radio" name="vehicle" value={o.vehicle} checked={selected} onChange={() => setVehicle(o.vehicle)} className="sr-only" />
                      <VehicleIcon id={o.vehicle} className={selected ? "text-teal-700" : "text-slate-600"} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-slate-900">{v?.label ?? o.vehicle}</span>
                        <span className="block text-xs text-slate-600">
                          {o.seats === 1 ? "1 seat, solo only" : `${o.seats} seats, solo or share`}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="block font-semibold text-slate-900">{lkr(o.soloFare)}</span>
                        {o.sharedAtMost !== null && <span className="block text-xs text-teal-800">Share: less</span>}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {option && (
              <fieldset className="mt-4">
                <legend className="mb-2 text-sm font-medium text-slate-700">How do you want to ride?</legend>
                <div className="grid grid-cols-2 gap-2">
                  <label
                    className={`cursor-pointer rounded-xl border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-600 ${mode === "solo" ? "border-teal-600 bg-teal-50" : "border-slate-200 hover:bg-slate-50"}`}
                  >
                    <input type="radio" name="mode" value="solo" checked={mode === "solo"} onChange={() => setMode("solo")} className="sr-only" />
                    <span className="block font-medium text-slate-900">Solo</span>
                    <span className="block text-sm text-slate-700">{lkr(option.soloFare)}</span>
                    <span className="mt-1 block text-xs text-slate-600">Just you</span>
                  </label>
                  <label
                    aria-disabled={!option.canShare}
                    className={`rounded-xl border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-600 ${
                      !option.canShare
                        ? "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400"
                        : mode === "share"
                          ? "cursor-pointer border-teal-600 bg-teal-50"
                          : "cursor-pointer border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="mode"
                      value="share"
                      checked={mode === "share"}
                      disabled={!option.canShare}
                      onChange={() => setMode("share")}
                      aria-describedby="share-note"
                      className="sr-only"
                    />
                    <span className={`block font-medium ${option.canShare ? "text-slate-900" : ""}`}>Share</span>
                    <span className={`block text-sm ${option.canShare ? "text-slate-700" : ""}`}>
                      {option.sharedAtMost !== null ? `At most ${lkr(option.sharedAtMost)}` : "Not available"}
                    </span>
                    <span id="share-note" className={`mt-1 block text-xs ${option.canShare ? "text-slate-600" : ""}`}>
                      {option.canShare ? "Price drops as people join" : `A ${label.toLowerCase()} has one passenger seat`}
                    </span>
                  </label>
                </div>
                {mode === "share" && option.canShare && (
                  <p className="mt-2 text-xs text-slate-600">
                    Someone joins only if everyone on board pays less than riding alone and your trip stays at most 20% longer (1.5 km at most).
                  </p>
                )}
              </fieldset>
            )}

            <fieldset className="mt-4">
              <legend className="mb-2 text-sm font-medium text-slate-700">Pay with</legend>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "cash", label: "Cash", note: "Pay the driver at your stop" },
                    { id: "online", label: "Online", note: "Pay at your stop with PayHere (test mode)" },
                  ] as const
                ).map((m) => (
                  <label
                    key={m.id}
                    className={`cursor-pointer rounded-xl border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-600 ${
                      payWith === m.id ? "border-teal-600 bg-teal-50" : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <input type="radio" name="pay" value={m.id} checked={payWith === m.id} onChange={() => setPayWith(m.id)} className="sr-only" />
                    <span className="block font-medium text-slate-900">{m.label}</span>
                    <span className="mt-1 block text-xs text-slate-600">{m.note}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <PrimaryButton type="button" className="mt-4" disabled={busy !== null || !option} onClick={() => void book()}>
              {busy === "book" ? "Booking…" : `Book ${mode === "share" ? "shared" : "solo"} ${label.toLowerCase()}`}
            </PrimaryButton>
            <SecondaryButton type="button" className="mt-2 w-full" onClick={() => setQuote(null)}>
              Change trip
            </SecondaryButton>

            <p className="mt-4 text-xs text-slate-500">
              {tukSource ? `Tuk fares use the ${tukSource.label} (from ${tukSource.asOf}). ` : ""}Other fares are examples.
              {quote.routingSource === "estimate" && " Road distance is estimated because the map routing service didn't answer."}
            </p>
          </Card>
        )}
      </div>
    </div>
  );
}
