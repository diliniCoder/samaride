import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import VehicleIcon from "../components/VehicleIcon";
import { Card, ErrorBox, MapFallback, PrimaryButton, SecondaryButton } from "../components/ui";
import type { MapMarker } from "../components/MapView";
import { api, type Trip } from "../lib/api";
import { isFinished, saveRide, summarise } from "../lib/history";
import { km, lkr, riderColour } from "../lib/format";
import { navigate } from "../lib/router";
import { myLegs, myStops, mySettlement, onBoardAfter, passengerName, positionAt, stopLabel, tripEvents, type TripEvent } from "../lib/trip";
import { useVehicles } from "../lib/useVehicles";

const MapView = lazy(() => import("../components/MapView"));

type Phase = "driver" | "riding" | "slip";

const DEMO_DRIVERS = ["Saman", "Nimal", "Ruwan", "Chaminda", "Priyantha", "Lasantha"];

const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** One trip: meet the driver, watch the ride as people join, then get your slip at your stop. */
export default function TripPage({ tripId }: { tripId: string }) {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api
      .trip(tripId)
      .then((t) => live && setTrip(t))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [tripId]);

  if (error) return <ErrorBox>{error === "Trip not found" ? "We couldn't find this trip. The link may be wrong, or the demo server restarted." : error}</ErrorBox>;
  if (!trip) return <p className="text-slate-600">Loading your trip…</p>;
  return <TripView trip={trip} />;
}

/** Loads a trip for a page that only shows it, such as the driver's view. */
function useTrip(tripId: string) {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api
      .trip(tripId)
      .then((t) => live && setTrip(t))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [tripId]);
  return { trip, error };
}

function TripView({ trip }: { trip: Trip }) {
  const { byId } = useVehicles();
  const vehicle = byId(trip.vehicle);
  const vehicleLabel = vehicle?.label ?? trip.vehicle;
  const mine = myStops(trip);
  const finishedBefore = useMemo(() => isFinished(trip.id), [trip.id]);
  const events = useMemo(() => tripEvents(trip), [trip]);

  const [phase, setPhase] = useState<Phase>(finishedBefore ? "slip" : "driver");
  // Keep this ride in "Your rides" on this device (also when opened from a link), with the share once the slip is shown.
  useEffect(() => {
    saveRide(summarise(trip, phase === "slip"));
  }, [trip, phase]);
  // The vehicle is between stop `leg` and stop `leg + 1`, `progress` (0 to 1) of the way.
  const [leg, setLeg] = useState(mine.pickup);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [seen, setSeen] = useState<TripEvent[]>([]);

  // Drive the vehicle along the route, one stretch at a time.
  const frame = useRef<number | null>(null);
  useEffect(() => {
    if (phase !== "riding" || paused) return;
    const stretch = trip.pool.legs[leg];
    const reduced = prefersReducedMotion();
    const duration = reduced ? 900 : Math.min(4500, 1500 + (stretch?.km ?? 1) * 500);
    const start = performance.now() - progress * duration;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      if (!reduced) setProgress(t);
      if (t < 1) {
        frame.current = requestAnimationFrame(tick);
        return;
      }
      arrive(leg + 1);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
    // progress is read once when a stretch starts or resumes, so it is left out on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, paused, leg, trip]);

  const arrive = (stop: number) => {
    setSeen((s) => [...events.filter((e) => e.stop === stop), ...s]);
    if (stop >= mine.dropoff) {
      setLeg(mine.dropoff);
      setProgress(0);
      setPhase("slip");
    } else {
      setLeg(stop);
      setProgress(0);
    }
  };

  const start = () => {
    setSeen(events.filter((e) => e.stop === mine.pickup));
    setPhase("riding");
  };

  const skipToMyStop = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    setSeen(events.filter((e) => e.stop <= mine.dropoff).reverse());
    setLeg(mine.dropoff);
    setProgress(0);
    setPhase("slip");
  };

  const vehicleAt = phase === "riding" ? positionAt(trip, leg, progress) : phase === "driver" ? positionAt(trip, mine.pickup, 0) : positionAt(trip, mine.dropoff, 0);
  const indexOf = (id: string) => Math.max(0, trip.pool.passengers.findIndex((p) => p.id === id));
  const markers: MapMarker[] = trip.pool.stops.map((s, k) => {
    const isMe = s.passengerId === trip.riderId;
    const name = passengerName(trip, s.passengerId);
    return {
      key: `${s.passengerId}-${s.kind}`,
      place: trip.points[s.point]!,
      colour: isMe ? (s.kind === "pickup" ? "#0f766e" : "#0f172a") : riderColour(indexOf(s.passengerId)),
      label: isMe ? (s.kind === "pickup" ? "Your pickup" : "Your drop-off") : `${name} ${s.kind === "pickup" ? "gets on" : "gets off"}`,
      kind: s.kind,
      permanent: isMe,
      faded: k < leg && phase === "riding",
    };
  });

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:gap-6">
      <div className="h-[34vh] min-h-[240px] lg:order-2 lg:sticky lg:top-20 lg:h-[calc(100vh-8rem)]">
        <Suspense fallback={<MapFallback />}>
          <MapView markers={markers} path={trip.path} vehicleAt={phase === "slip" ? undefined : vehicleAt} label="Map of your trip" />
        </Suspense>
      </div>
      <div className="space-y-4 lg:order-1">
        {phase === "driver" && <DriverCard trip={trip} vehicleLabel={vehicleLabel} onStart={start} />}
        {phase === "riding" && (
          <RidingCard
            trip={trip}
            vehicleLabel={vehicleLabel}
            seats={vehicle?.seats ?? 1}
            leg={leg}
            paused={paused}
            onPause={() => setPaused((p) => !p)}
            onSkip={skipToMyStop}
          />
        )}
        {phase === "slip" && <SlipCard trip={trip} vehicleLabel={vehicleLabel} />}

        {phase === "riding" && seen.length > 0 && (
          <Card>
            <h2 className="text-sm font-semibold text-slate-900">On the way</h2>
            <ul className="mt-2 space-y-1.5 text-sm text-slate-700" aria-live="polite">
              {seen.map((e, i) => (
                <li key={`${e.stop}-${i}-${e.text}`} className={`rounded-lg px-3 py-2 ${e.kind === "join" ? "bg-teal-50 text-teal-900" : "bg-slate-50"}`}>
                  {e.text}
                </li>
              ))}
            </ul>
          </Card>
        )}
        {phase !== "slip" && (
          <p className="text-xs text-slate-500">
            Demo ride: the driver{trip.mode === "share" ? " and the other riders are" : " is"} simulated.
          </p>
        )}
      </div>
    </div>
  );
}

function DriverCard({ trip, vehicleLabel, onStart }: { trip: Trip; vehicleLabel: string; onStart: () => void }) {
  const driver = DEMO_DRIVERS[trip.seed % DEMO_DRIVERS.length]!;
  const me = mySettlement(trip);
  return (
    <Card>
      <p className="text-sm font-medium text-teal-800">Driver found</p>
      <div className="mt-2 flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-full bg-teal-700 text-lg font-bold text-white" aria-hidden>
          {driver[0]}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-slate-900">{driver} is on the way</h1>
          <p className="text-sm text-slate-600">
            Demo driver · {vehicleLabel} · {trip.mode === "share" ? "shared ride" : "solo ride"}
          </p>
        </div>
        <VehicleIcon id={trip.vehicle} className="text-slate-700" />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-slate-50 p-3">
          <dt className="text-slate-600">Alone this costs</dt>
          <dd className="text-lg font-semibold text-slate-900">{lkr(me.soloFare)}</dd>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <dt className="text-slate-600">{trip.mode === "share" ? "Your share" : "Distance"}</dt>
          <dd className="text-lg font-semibold text-slate-900">{trip.mode === "share" ? "Less, as people join" : km(me.soloKm)}</dd>
        </div>
      </dl>
      <PrimaryButton type="button" className="mt-4" onClick={onStart}>
        Start the ride
      </PrimaryButton>
    </Card>
  );
}

function RidingCard(props: {
  trip: Trip;
  vehicleLabel: string;
  seats: number;
  leg: number;
  paused: boolean;
  onPause: () => void;
  onSkip: () => void;
}) {
  const { trip, vehicleLabel, seats, leg, paused, onPause, onSkip } = props;
  const me = mySettlement(trip);
  const mine = myStops(trip);
  const fare = Math.round(trip.pool.estimates[leg]?.[trip.riderId] ?? me.soloFare);
  const onBoard = onBoardAfter(trip, leg);
  const stops = trip.pool.stops.map((_, k) => k).filter((k) => k >= mine.pickup && k <= mine.dropoff);
  return (
    <Card>
      <p className="text-sm font-medium text-teal-800">On the way to your drop-off</p>
      <div className="mt-1 flex items-end justify-between gap-3">
        <div aria-live="polite" aria-atomic="true">
          <p className="text-sm text-slate-600">Your fare now</p>
          <p className="text-3xl font-bold tracking-tight text-slate-900">{lkr(fare)}</p>
        </div>
        {fare < me.soloFare && (
          <p className="text-right text-sm text-slate-600">
            Alone: <s>{lkr(me.soloFare)}</s>
          </p>
        )}
      </div>
      {trip.mode === "share" && (
        <p className="mt-2 text-sm text-slate-700">
          {vehicleLabel}: {onBoard.length} of {seats} seats taken
          {onBoard.length > 1 && ` (you, ${onBoard.filter((id) => id !== trip.riderId).map((id) => passengerName(trip, id)).join(", ")})`}
        </p>
      )}

      <p className="mt-1 text-sm text-slate-600">You settle your share with the driver when you get off.</p>

      <ol className="mt-4 space-y-2" aria-label="Stops">
        {stops.map((k) => {
          const done = k <= leg;
          const next = k === leg + 1;
          return (
            <li key={k} className="flex items-center gap-3 text-sm">
              <span
                aria-hidden
                className={`size-3 shrink-0 rounded-full border-2 ${done ? "border-teal-700 bg-teal-700" : next ? "border-teal-700 bg-white" : "border-slate-300 bg-white"}`}
              />
              <span className={done ? "text-slate-500" : next ? "font-medium text-slate-900" : "text-slate-700"}>
                {stopLabel(trip, k)}
                {next && <span className="sr-only"> (next stop)</span>}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex gap-2">
        <SecondaryButton type="button" onClick={onPause} aria-pressed={paused}>
          {paused ? "Resume" : "Pause"}
        </SecondaryButton>
        <SecondaryButton type="button" className="flex-1" onClick={onSkip}>
          Skip to my stop
        </SecondaryButton>
      </div>
    </Card>
  );
}

/** Your slip at your stop: your share and how it was worked out. You settle it with the driver. */
function SlipCard({ trip, vehicleLabel }: { trip: Trip; vehicleLabel: string }) {
  const me = mySettlement(trip);
  const legs = myLegs(trip);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const others = trip.pool.settlement.filter((s) => s.passengerId !== trip.riderId);

  return (
    <Card>
      <p className="text-sm font-medium text-teal-800">
        Your slip · {vehicleLabel} · {new Date(trip.createdAt).toLocaleString("en-LK")}
      </p>
      <h1 ref={heading} tabIndex={-1} className="mt-1 text-2xl font-bold text-slate-900 focus:outline-none">
        {me.name}, your share is {lkr(me.pays)}
      </h1>
      <p className="text-sm text-slate-600">Settle this with the driver. SamaRide doesn't take payments.</p>
      {me.shared && (
        <p className="mt-1 text-sm text-slate-700">
          Alone it would have been {lkr(me.soloFare)}: saved {lkr(me.saves)} ({me.savesPercent}%).
        </p>
      )}

      <details className="mt-5" open={me.shared}>
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">How your fare was worked out</summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Your part of each stretch of road</caption>
          <thead className="text-xs text-slate-600">
            <tr>
              <th scope="col" className="py-1.5 pr-2 font-medium">Stretch</th>
              <th scope="col" className="py-1.5 pr-2 font-medium">Shared by</th>
              <th scope="col" className="py-1.5 text-right font-medium">Your part</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {legs.map((l, i) => (
              <tr key={i}>
                <td className="py-2 pr-2">
                  {l.from} → {l.to}
                  <span className="block text-xs text-slate-500">{km(l.km)}</span>
                </td>
                <td className="py-2 pr-2">{l.sharedWith === 1 ? "Just you" : `${l.sharedWith} people`}</td>
                <td className="py-2 text-right tabular-nums">{lkr(Math.round(l.part * 100) / 100)}</td>
              </tr>
            ))}
            {me.stopFee > 0 && (
              <tr>
                <td className="py-2 pr-2" colSpan={2}>
                  Your share of the driver's stop fees
                </td>
                <td className="py-2 text-right tabular-nums">{lkr(me.stopFee)}</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td className="pt-2" colSpan={2}>
                Your share (rounded to Rs 1)
              </td>
              <td className="pt-2 text-right tabular-nums">{lkr(me.pays)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-600">Each stretch costs the normal meter fare, split equally among the people in the vehicle at the time.</p>
      </details>

      {others.length > 0 && (
        <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
          The driver gets {lkr(trip.pool.driverPay)} in all, at least the {lkr(Math.round(trip.pool.meter))} meter fare for the whole route.{" "}
          {others.map((o) => `${o.name}'s share is ${lkr(o.pays)}`).join(", ")}, and each is less than riding alone.
        </p>
      )}
      <a
        href={`/trip/${trip.id}/driver`}
        onClick={(e) => (e.preventDefault(), navigate(`/trip/${trip.id}/driver`))}
        className="mt-3 inline-block text-sm font-medium text-teal-800 underline underline-offset-2"
      >
        See how the driver's total adds up
      </a>

      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <PrimaryButton type="button" onClick={() => navigate("/")}>
          Book another ride
        </PrimaryButton>
        <SecondaryButton type="button" onClick={() => navigate("/rides")}>
          Your rides
        </SecondaryButton>
      </div>
    </Card>
  );
}

/** The driver's side of a trip: how the total is built from each stretch, who was on board and the pickup extras. */
export function DriverPage({ tripId }: { tripId: string }) {
  const { trip, error } = useTrip(tripId);
  const { byId } = useVehicles();
  if (error) return <ErrorBox>{error === "Trip not found" ? "We couldn't find this trip. The link may be wrong, or the demo server restarted." : error}</ErrorBox>;
  if (!trip) return <p className="text-slate-600">Loading the trip…</p>;

  const { pool } = trip;
  const vehicleLabel = byId(trip.vehicle)?.label ?? trip.vehicle;
  const rs = (n: number) => lkr(Math.round(n * 100) / 100);
  const names = (ids: string[]) => ids.map((id) => (id === trip.riderId ? `${passengerName(trip, id)} (booked)` : passengerName(trip, id))).join(", ");
  const extraPickups = pool.settlement.filter((s) => s.stopFee > 0).length;
  const shareTotal = pool.settlement.reduce((sum, s) => sum + s.pays, 0);
  const allGood = pool.checks.everyonePaysLess && pool.checks.driverGetsMeter && pool.checks.sharesAddUp;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card>
        <p className="text-sm font-medium text-teal-800">
          Driver's view · {vehicleLabel} · {trip.mode === "share" ? "shared ride" : "solo ride"} · {km(pool.routeKm)}
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">The driver gets {lkr(pool.driverPay)}</h1>
        <p className="mt-1 text-sm text-slate-700">
          That is the {rs(pool.meter)} meter fare for the whole route
          {pool.stopFees > 0 ? `, plus ${rs(pool.stopFees)} for ${extraPickups} extra pickup${extraPickups === 1 ? "" : "s"}` : ""}. The riders' shares add up to it exactly.
        </p>
        <p className={`mt-3 rounded-xl p-3 text-sm ${allGood ? "bg-teal-50 text-teal-900" : "bg-amber-50 text-amber-900"}`} role="status">
          {allGood
            ? "Checked: the driver gets at least the meter fare, every rider who shared pays less than riding alone, and the shares add up."
            : "One of the fairness checks failed for this trip."}
        </p>
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-slate-900">Each stretch of road</h2>
        <p className="mt-1 text-sm text-slate-600">Every stretch costs the normal meter fare, split equally among the people on board.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Meter fare for each stretch and who shared it</caption>
            <thead className="text-xs text-slate-600">
              <tr>
                <th scope="col" className="py-1.5 pr-2 font-medium">Stretch</th>
                <th scope="col" className="py-1.5 pr-2 font-medium">On board</th>
                <th scope="col" className="py-1.5 pr-2 text-right font-medium">Meter</th>
                <th scope="col" className="py-1.5 text-right font-medium">Each</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pool.legs.map((l, i) => (
                <tr key={i}>
                  <td className="py-2 pr-2">
                    {driverStop(trip, l.from)} → {driverStop(trip, l.to)}
                    <span className="block text-xs text-slate-500">{km(l.km)}</span>
                  </td>
                  <td className="py-2 pr-2">{l.onBoard.length ? names(l.onBoard) : "Nobody"}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{rs(l.fare)}</td>
                  <td className="py-2 text-right tabular-nums">{l.onBoard.length ? rs(l.each) : "–"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="font-semibold">
              <tr>
                <td className="pt-2" colSpan={2}>Meter fare for the route</td>
                <td className="pt-2 pr-2 text-right tabular-nums">{rs(pool.meter)}</td>
                <td />
              </tr>
              {pool.stopFees > 0 && (
                <tr>
                  <td className="pt-1" colSpan={2}>Extra pickups ({extraPickups})</td>
                  <td className="pt-1 pr-2 text-right tabular-nums">{rs(pool.stopFees)}</td>
                  <td />
                </tr>
              )}
            </tfoot>
          </table>
        </div>
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-slate-900">Each rider's share</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">What each rider owes the driver, and what riding alone would cost</caption>
            <thead className="text-xs text-slate-600">
              <tr>
                <th scope="col" className="py-1.5 pr-2 font-medium">Rider</th>
                <th scope="col" className="py-1.5 pr-2 text-right font-medium">Stretches</th>
                <th scope="col" className="py-1.5 pr-2 text-right font-medium">Pickup extra</th>
                <th scope="col" className="py-1.5 pr-2 text-right font-medium">Share</th>
                <th scope="col" className="py-1.5 text-right font-medium">Alone</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pool.settlement.map((s) => (
                <tr key={s.passengerId}>
                  <td className="py-2 pr-2">
                    {s.name}
                    {s.passengerId === trip.riderId && <span className="block text-xs text-slate-500">booked the ride</span>}
                  </td>
                  <td className="py-2 pr-2 text-right tabular-nums">{rs(s.legFare)}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{s.stopFee > 0 ? rs(s.stopFee) : "–"}</td>
                  <td className="py-2 pr-2 text-right font-semibold tabular-nums">{lkr(s.pays)}</td>
                  <td className="py-2 text-right tabular-nums text-slate-600">{lkr(s.soloFare)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="pt-2" colSpan={3}>Shares add up to</td>
                <td className="pt-2 pr-2 text-right tabular-nums">{lkr(shareTotal)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-600">Shares are rounded to Rs 1 so they add up exactly to what the driver gets.</p>
      </Card>

      <SecondaryButton type="button" onClick={() => navigate(`/trip/${trip.id}`)}>
        Back to the slip
      </SecondaryButton>
    </div>
  );
}

/** Stop names written for the driver, not for one rider. */
function driverStop(trip: Trip, k: number): string {
  const stop = trip.pool.stops[k];
  if (!stop) return "";
  const name = passengerName(trip, stop.passengerId);
  return stop.kind === "pickup" ? `${name} gets on` : `${name} gets off`;
}
