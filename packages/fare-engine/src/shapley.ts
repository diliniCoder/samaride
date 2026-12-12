/**
 * Shapley value of a cost-sharing game.
 *
 * Each player's share is their average marginal (extra) cost over every order in which
 * the group could have formed. It is the only rule that is efficient (shares add up to
 * the total), symmetric (identical trips pay the same), gives nothing to a player who
 * adds no cost, and is additive across cost components.
 *
 * Exact computation over all 2^n coalitions: fine for the 2-8 riders of a shared ride.
 */
export const MAX_PLAYERS = 12;

const FACTORIAL: number[] = [1];
for (let i = 1; i <= MAX_PLAYERS; i++) FACTORIAL[i] = FACTORIAL[i - 1]! * i;

export function popcount(mask: number): number {
  let count = 0;
  for (let m = mask; m; m &= m - 1) count++;
  return count;
}

/**
 * @param n number of players
 * @param cost cost of serving the players whose bits are set in `mask` (cost(0) is ignored, treated as 0)
 */
export function shapley(n: number, cost: (mask: number) => number): number[] {
  if (!Number.isInteger(n) || n < 1 || n > MAX_PLAYERS) {
    throw new RangeError(`Number of players must be 1 to ${MAX_PLAYERS}`);
  }
  const full = 1 << n;
  const value = new Float64Array(full);
  for (let mask = 1; mask < full; mask++) value[mask] = cost(mask);

  const shares = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const bit = 1 << i;
    for (let s = 0; s < full; s++) {
      if (s & bit) continue;
      const size = popcount(s);
      const weight = (FACTORIAL[size]! * FACTORIAL[n - size - 1]!) / FACTORIAL[n]!;
      shares[i]! += weight * (value[s | bit]! - value[s]!);
    }
  }
  return shares;
}

/** Every permutation of 0..n-1 (used to explain the Shapley value for small groups). */
export function permutations(n: number): number[][] {
  if (n === 0) return [[]];
  const out: number[][] = [];
  for (const rest of permutations(n - 1)) {
    for (let pos = 0; pos <= rest.length; pos++) out.push([...rest.slice(0, pos), n - 1, ...rest.slice(pos)]);
  }
  return out;
}
