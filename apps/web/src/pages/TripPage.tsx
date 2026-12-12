import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import VehicleIcon from "../components/VehicleIcon";
import { Card, ErrorBox, MapFallback, PrimaryButton, SecondaryButton } from "../components/ui";
import type { MapMarker } from "../components/MapView";
import { api, ApiError, type Trip } from "../lib/api";
import { saveRide, summarise } from "../lib/history";
import { km, lkr, riderColour } from "../lib/format";
import { navigate } from "../lib/router";
import { payHereResult, submitCheckout, waitForPayment, type PayHereResult } from "../lib/payhere";
import { myLegs, myStops, mySettlement, onBoardAfter, passengerName, positionAt, stopLabel, tripEvents, type TripEvent } from "../lib/trip";
import { useVehicles } from "../lib/useVehicles";

const MapView = lazy(() => import("../components/MapView"));

type Phase = "driver" | "riding" | "pay" | "receipt";

const DEMO_DRIVERS = ["Saman", "Nimal", "Ruwan", "Chaminda", "Priyantha", "Lasantha"];

const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** One trip: meet the driver, watch the ride as people join, pay at your stop, then the receipt. */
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
  return (
    <TripView
      trip={trip}
      onPaid={(t) => {
        saveRide(summarise(t));
        setTrip(t);
      }}
    />
  );
}

function TripView({ trip, onPaid }: { trip: Trip; onPaid: (t: Trip) => void }) {
  const { byId } = useVehicles();
  const vehicle = byId(trip.vehicle);
  const vehicleLabel = vehicle?.label ?? trip.vehicle;
  const mine = myStops(trip);
  const paid = trip.payments.find((p) => p.passengerId === trip.riderId);
  const events = useMemo(() => tripEvents(trip), [trip]);

  // Back from PayHere's checkout page: go straight to paying at the drop-off.
  const [fromPayHere] = useState<PayHereResult>(() => payHereResult(window.location.search));
  const [phase, setPhase] = useState<Phase>(paid ? "receipt" : fromPayHere ? "pay" : "driver");
  // Keep this ride in "Your rides" on this device (also when opened from a link).
  useEffect(() => {
    saveRide(summarise(trip));
  }, [trip]);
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
      setPhase("pay");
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
    setPhase("pay");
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
          <MapView markers={markers} path={trip.path} vehicleAt={phase === "receipt" ? undefined : vehicleAt} label="Map of your trip" />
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
        {phase === "pay" && (
          <PayCard
            trip={trip}
            fromPayHere={fromPayHere}
            onPaid={(t) => {
              if (fromPayHere) window.history.replaceState(null, "", `/trip/${t.id}`); // drop ?payhere= from the address
              onPaid(t);
              setPhase("receipt");
            }}
          />
        )}
        {phase === "receipt" && <ReceiptCard trip={trip} vehicleLabel={vehicleLabel} />}

        {(phase === "riding" || phase === "pay") && seen.length > 0 && (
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
        {phase !== "receipt" && (
          <p className="text-xs text-slate-500">
            Demo ride: the driver{trip.mode === "share" ? ", the other riders" : ""} and the payment are simulated.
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
          <dt className="text-slate-600">{trip.mode === "share" ? "You pay" : "Distance"}</dt>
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

      <p className="mt-1 text-sm text-slate-600">{trip.paymentMethod === "cash" ? "Paying cash to the driver at your stop" : "Paying online at your stop (PayHere test mode)"}</p>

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

/**
 * At the drop-off, as in ride apps. Cash: the rider pays the driver and taps to confirm.
 * Online: with PayHere set up, the rider pays on PayHere's sandbox page and comes back; PayHere tells the
 * server, which records it. Without PayHere keys, the online payment is simulated and goes through by itself.
 */
function PayCard({ trip, onPaid, fromPayHere }: { trip: Trip; onPaid: (t: Trip) => void; fromPayHere: PayHereResult }) {
  const me = mySettlement(trip);
  const online = trip.paymentMethod === "online";
  const [busy, setBusy] = useState(online);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(fromPayHere === "cancel" ? "You cancelled the PayHere payment. You can try again." : null);
  const [checkout, setCheckout] = useState<{ action: string; fields: Record<string, string> } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const started = useRef(false);
  const isPaid = (t: Trip) => t.payments.some((p) => p.passengerId === trip.riderId);

  const payNow = async () => {
    setBusy(true);
    setError(null);
    try {
      onPaid(await api.pay(trip.id, trip.riderId));
    } catch (e) {
      // If it went through already (for example a second tap), show the summary instead of an error.
      const latest = await api.trip(trip.id).catch(() => null);
      if (latest && isPaid(latest)) return onPaid(latest);
      setError((e as ApiError).message);
      setBusy(false);
    }
  };

  const startOnline = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.onlineCheckout(trip.id);
      if (result.mode === "simulated") return await payNow();
      setCheckout({ action: result.action, fields: result.fields });
      setBusy(false);
    } catch (e) {
      const latest = await api.trip(trip.id).catch(() => null);
      if (latest && isPaid(latest)) return onPaid(latest);
      setError((e as ApiError).message);
      setBusy(false);
    }
  };

  const confirmReturn = async () => {
    setBusy(true);
    setError(null);
    setStatus("Waiting for PayHere to confirm your payment…");
    const latest = await waitForPayment(() => api.trip(trip.id), isPaid);
    setStatus(null);
    if (latest) return onPaid(latest);
    setError("PayHere hasn't confirmed this payment yet. If you finished paying, check again in a moment.");
    setBusy(false);
  };

  useEffect(() => {
    heading.current?.focus();
    if (!online || started.current) return;
    started.current = true;
    if (fromPayHere === "return") void confirmReturn();
    else if (fromPayHere === "cancel") setBusy(false);
    else void startOnline();
    // Runs once on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const title = !online
    ? `You've arrived. Pay the driver ${lkr(me.pays)}`
    : checkout
      ? `You've arrived. Pay ${lkr(me.pays)} online`
      : `You've arrived. Paying ${lkr(me.pays)} online…`;

  return (
    <Card>
      <h1 ref={heading} tabIndex={-1} className="text-xl font-bold text-slate-900 focus:outline-none">
        {title}
      </h1>
      {me.shared ? (
        <p className="mt-1 text-sm text-slate-700">
          Riding alone would have been {lkr(me.soloFare)}. Sharing saved you <strong>{lkr(me.saves)}</strong> ({me.savesPercent}%).
        </p>
      ) : (
        <p className="mt-1 text-sm text-slate-700">{trip.mode === "share" ? "Nobody joined this time, so you pay the normal fare." : "The normal meter fare for your trip."}</p>
      )}
      {status && (
        <p role="status" className="mt-3 text-sm text-slate-700">
          {status}
        </p>
      )}
      {error && (
        <div className="mt-3">
          <ErrorBox>{error}</ErrorBox>
        </div>
      )}
      {!online && (
        <PrimaryButton type="button" className="mt-4" disabled={busy} onClick={() => void payNow()}>
          {busy ? "Saving…" : `I paid ${lkr(me.pays)} in cash`}
        </PrimaryButton>
      )}
      {online && checkout && (
        <>
          <PrimaryButton type="button" className="mt-4" onClick={() => submitCheckout(checkout.action, checkout.fields)}>
            Pay {lkr(me.pays)} with PayHere
          </PrimaryButton>
          <p className="mt-2 text-center text-xs text-slate-500">PayHere test mode: use one of PayHere's test cards. No real money moves.</p>
        </>
      )}
      {online && !checkout && error && (
        <PrimaryButton type="button" className="mt-4" disabled={busy} onClick={() => void (fromPayHere === "return" ? confirmReturn() : startOnline())}>
          {busy ? "Checking…" : fromPayHere === "return" ? "Check again" : "Try paying again"}
        </PrimaryButton>
      )}
      {!(online && checkout) && <p className="mt-2 text-center text-xs text-slate-500">Demo payment: no real money moves.</p>}
    </Card>
  );
}

function ReceiptCard({ trip, vehicleLabel }: { trip: Trip; vehicleLabel: string }) {
  const me = mySettlement(trip);
  const payment = trip.payments.find((p) => p.passengerId === trip.riderId);
  const legs = myLegs(trip);
  const others = trip.pool.settlement.filter((s) => s.passengerId !== trip.riderId);

  return (
    <Card>
      <p className="text-sm font-medium text-teal-800">
        Trip summary · {vehicleLabel} · {new Date(payment?.paidAt ?? trip.createdAt).toLocaleString("en-LK")}
      </p>
      <h1 className="mt-1 text-2xl font-bold text-slate-900">
        {me.name} paid {lkr(me.pays)}
      </h1>
      <p className="text-sm text-slate-600">{payment?.method !== "online"
          ? "Paid in cash to the driver"
          : payment.provider === "payhere"
            ? `Paid online with PayHere (test mode)${payment.reference ? ` · payment ${payment.reference}` : ""}`
            : "Paid online (demo)"}</p>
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
                You paid (rounded to Rs 1)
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
          The driver earned {lkr(trip.pool.driverPay)}, at least the {lkr(Math.round(trip.pool.meter))} meter fare for the whole route. {others.map((o) => `${o.name} paid ${lkr(o.pays)}`).join(", ")}, and each paid less than riding alone.
        </p>
      )}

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
