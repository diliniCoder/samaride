export interface LatLng {
  lat: number;
  lng: number;
}

/** A fare schedule: a flat fare for the first kilometre(s), then a rate per km. */
export interface FareSchedule {
  id: string;
  label: string;
  /** Flat fare that covers the first `baseKm` kilometres. */
  baseFare: number;
  baseKm: number;
  /** Charge for every kilometre after `baseKm`. */
  perKm: number;
  /** Charge for every drop-off after the first one (and, in a shared ride, every extra pickup). */
  perExtraStop: number;
}

/** A vehicle type offered in the app: its fare schedule, seats, and where the rate comes from. */
export interface VehicleType extends FareSchedule {
  /** Passenger seats that can be shared. */
  seats: number;
  /** False for vehicles that carry one passenger only, such as a bike. */
  canShare: boolean;
  rateSource: { label: string; url?: string; asOf: string };
}

export interface Rider {
  id: string;
  name: string;
}

/**
 * Distances in kilometres between points. Index 0 is the shared pickup and index i + 1
 * is rider i's drop-off. Need not be symmetric (one-way streets).
 */
export type DistanceMatrix = number[][];

export type SplitMethod = "shapley" | "equal" | "distance";

export interface RiderShare {
  riderId: string;
  name: string;
  /** Rounded amount this rider pays under the fair (Shapley) split. */
  pays: number;
  /** Unrounded Shapley value. */
  exactShare: number;
  /** Fare this rider would pay riding alone from the same pickup. */
  soloFare: number;
  soloKm: number;
  saves: number;
  savesPercent: number;
  equalSplit: number;
  distanceSplit: number;
}

export interface Leg {
  fromIndex: number;
  toIndex: number;
  km: number;
  /** Ids of riders in the vehicle during this leg. */
  onBoard: string[];
}

export interface JoinStep {
  riderId: string;
  /** Extra fare this rider adds when joining the riders already in the order. */
  extra: number;
}

export interface SplitResult {
  schedule: FareSchedule;
  totalFare: number;
  routeKm: number;
  /** Drop-off order for the whole group: rider indexes. */
  dropOrder: number[];
  legs: Leg[];
  shares: RiderShare[];
  /** True when every rider pays no more than riding alone. */
  everyoneSaves: boolean;
  /** Every order in which the group could form, with each rider's extra cost (n <= 4). */
  joinOrders?: JoinStep[][];
  roundTo: number;
}
