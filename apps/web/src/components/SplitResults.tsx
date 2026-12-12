import type { Quote } from "../lib/api";
import { km, lkr, riderColour } from "../lib/format";

interface Props {
  quote: Quote;
  /** Highlight one rider (receipt page). */
  focusRiderId?: string;
}

/** The fair split, how it compares with simple splits, and why. */
export default function SplitResults({ quote, focusRiderId }: Props) {
  const { split, riders } = quote;
  const nameOf = new Map(riders.map((r) => [r.id, r.name]));
  const indexOf = new Map(riders.map((r, i) => [r.id, i]));
  const shown = focusRiderId ? split.shares.filter((s) => s.riderId === focusRiderId) : split.shares;
  const totalSolo = split.shares.reduce((a, s) => a + s.soloFare, 0);

  return (
    <section aria-labelledby="split-heading" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="split-heading" className="text-lg font-semibold text-slate-900">
            Fair share split
          </h2>
          <p className="text-sm text-slate-600">
            {split.schedule.label} · {km(split.routeKm)} ·{" "}
            {quote.routingSource === "osrm" ? "road distances" : "estimated distances (road service unavailable)"}
          </p>
        </div>
        <div className="text-right">
          <div className="text-sm text-slate-600">Total fare</div>
          <div className="text-3xl font-bold text-slate-900" data-testid="total-fare">
            {lkr(split.totalFare)}
          </div>
          <div className="text-xs text-emerald-700">
            {lkr(Math.max(0, totalSolo - split.totalFare))} less than {riders.length} separate rides
          </div>
        </div>
      </div>

      {!split.everyoneSaves && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          The route takes a long detour, so at least one rider pays more than riding alone. Consider separate rides for them.
        </div>
      )}

      <ul className={`grid gap-3 ${focusRiderId ? "" : "sm:grid-cols-2"}`}>
        {shown.map((s) => {
          const i = indexOf.get(s.riderId) ?? 0;
          return (
            <li key={s.riderId} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="rider-share">
              <div className="flex items-center gap-2">
                <span className="inline-block size-3 rounded-full" style={{ background: riderColour(i) }} aria-hidden />
                <span className="font-medium text-slate-900">{s.name}</span>
                <span className="ml-auto text-xs text-slate-500">alone: {km(s.soloKm)}</span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold text-slate-900">{lkr(s.pays)}</span>
                {s.saves >= 0 ? (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-sm font-medium text-emerald-800">
                    saves {lkr(s.saves)} ({s.savesPercent}%)
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-sm font-medium text-amber-900">pays {lkr(-s.saves)} more</span>
                )}
              </div>
              <div className="mt-1 text-sm text-slate-600">Riding alone would cost {lkr(s.soloFare)}</div>
            </li>
          );
        })}
      </ul>

      <div>
        <h3 className="mb-2 font-semibold text-slate-900">Compared with simple splits</h3>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[420px] text-sm">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th className="px-3 py-2 font-medium">Rider</th>
                <th className="px-3 py-2 font-medium">Equal split</th>
                <th className="px-3 py-2 font-medium">By distance</th>
                <th className="px-3 py-2 font-medium text-teal-800">SamaRide fair share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {split.shares.map((s) => (
                <tr key={s.riderId} className={s.riderId === focusRiderId ? "bg-teal-50" : ""}>
                  <td className="px-3 py-2">{s.name}</td>
                  <td className="px-3 py-2">{lkr(s.equalSplit)}</td>
                  <td className="px-3 py-2">{lkr(s.distanceSplit)}</td>
                  <td className="px-3 py-2 font-semibold text-teal-800">{lkr(s.pays)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-600">
          An equal split makes the nearest rider pay for the far end of the trip. Splitting by distance ignores that the
          first part of the road is shared. The fair share charges each part of the trip to the riders who use it.
        </p>
      </div>

      <details className="rounded-lg border border-slate-200 bg-white p-4" open={!!focusRiderId}>
        <summary className="cursor-pointer font-semibold text-slate-900">How was this worked out?</summary>
        <div className="mt-3 space-y-4 text-sm text-slate-700">
          <div>
            <h4 className="font-medium text-slate-900">Who was in the vehicle</h4>
            <ol className="mt-1 space-y-1">
              {split.legs.map((leg, k) => (
                <li key={k}>
                  <span className="font-medium">{km(leg.km)}</span> to {nameOf.get(riders[leg.toIndex - 1]!.id)}&apos;s stop, shared by{" "}
                  {leg.onBoard.map((id) => nameOf.get(id)).join(", ")}
                </li>
              ))}
            </ol>
          </div>
          {split.joinOrders && (
            <div>
              <h4 className="font-medium text-slate-900">Extra fare each rider adds, in every possible order</h4>
              <p className="mb-2 text-xs text-slate-600">
                Each row imagines the riders joining one by one. A rider&apos;s fair share is the average of the extra fare they
                add across all {split.joinOrders.length} orders (the Shapley value).
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-left text-slate-600">
                    <tr>
                      <th className="py-1 pr-2 font-medium">Order</th>
                      {riders.map((r) => (
                        <th key={r.id} className="py-1 pr-2 font-medium">
                          {r.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {split.joinOrders.map((order, k) => (
                      <tr key={k} className="border-t border-slate-100">
                        <td className="py-1 pr-2 text-slate-500">{order.map((j) => nameOf.get(j.riderId)?.[0]).join(" → ")}</td>
                        {riders.map((r) => (
                          <td key={r.id} className="py-1 pr-2">
                            {lkr(order.find((j) => j.riderId === r.id)!.extra)}
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr className="border-t-2 border-slate-300 font-semibold text-teal-800">
                      <td className="py-1 pr-2">Average</td>
                      {riders.map((r) => (
                        <td key={r.id} className="py-1 pr-2">
                          {lkr(split.shares.find((s) => s.riderId === r.id)!.exactShare)}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <p className="text-xs text-slate-500">
            Amounts are rounded to Rs {split.roundTo} and still add up to the total fare. Fare rates are examples for this demo.
          </p>
        </div>
      </details>
    </section>
  );
}
