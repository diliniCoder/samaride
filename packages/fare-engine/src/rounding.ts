/**
 * Rounds shares to a currency step (for example Rs 1 or Rs 10) so that they still add up
 * exactly to the rounded total, using the largest remainder method. Works in integer units
 * to avoid floating point drift.
 */
export function roundShares(shares: number[], step = 1): number[] {
  if (!(step > 0)) throw new RangeError("step must be positive");
  const units = shares.map((x) => x / step);
  const total = Math.round(units.reduce((a, b) => a + b, 0));
  const floors = units.map((u) => Math.floor(u + 1e-9));
  let left = total - floors.reduce((a, b) => a + b, 0);
  const order = units
    .map((u, i) => ({ frac: u - Math.floor(u + 1e-9), i }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  const out = [...floors];
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k]!.i]! += 1;
  for (let k = order.length - 1; left < 0; k = (k - 1 + order.length) % order.length, left++) out[order[k]!.i]! -= 1;
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));
  return out.map((u) => Number((u * step).toFixed(decimals)));
}

export const roundTo = (x: number, step = 1): number => {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));
  return Number((Math.round(x / step) * step).toFixed(decimals));
};
