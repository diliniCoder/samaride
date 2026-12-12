import type { FareSchedule, VehicleType } from "./types.js";

/** Fare for one trip of `km` kilometres with `stops` drop-offs. */
export function fareFor(km: number, stops: number, schedule: FareSchedule): number {
  if (km <= 0 || stops <= 0) return 0;
  return meterFare(km, schedule) + schedule.perExtraStop * Math.max(0, stops - 1);
}

/**
 * What the meter shows after `km` kilometres: the flat first-km fare, then the per-km rate.
 * Stop fees are not included.
 */
export function meterFare(km: number, schedule: FareSchedule): number {
  if (km <= 0) return 0;
  return schedule.baseFare + schedule.perKm * Math.max(0, km - schedule.baseKm);
}

/**
 * Vehicle types with their rates and seats. Change rates here, in one place.
 *
 * Tuk: the metered three-wheeler rate of the Western Province Road Passenger Transport
 * Authority from 24 March 2026 (Rs 110 first km, Rs 90 each km after). Bike and car rates
 * are examples: no official rate for them was found. Stop fees are SamaRide's own design and
 * go to the driver for each extra pickup or drop-off.
 */
export const DEFAULT_SCHEDULES: VehicleType[] = [
  {
    id: "bike",
    label: "Bike",
    baseFare: 100,
    baseKm: 1,
    perKm: 60,
    perExtraStop: 0,
    seats: 1,
    canShare: false,
    rateSource: { label: "Example rate", asOf: "2026-12-12" },
  },
  {
    id: "tuk",
    label: "Tuk",
    baseFare: 110,
    baseKm: 1,
    perKm: 90,
    perExtraStop: 30,
    seats: 3,
    canShare: true,
    rateSource: {
      label: "Western Province Road Passenger Transport Authority meter rate",
      url: "https://newsfirst.lk/2026/03/23/first-kilometer-fare-for-three-wheelers-raised-to-rs-110",
      asOf: "2026-03-24",
    },
  },
  {
    id: "mini",
    label: "Mini car",
    baseFare: 220,
    baseKm: 1,
    perKm: 140,
    perExtraStop: 40,
    seats: 3,
    canShare: true,
    rateSource: { label: "Example rate", asOf: "2026-12-12" },
  },
  {
    id: "car",
    label: "Car",
    baseFare: 280,
    baseKm: 1,
    perKm: 170,
    perExtraStop: 50,
    seats: 4,
    canShare: true,
    rateSource: { label: "Example rate", asOf: "2026-12-12" },
  },
];

export const vehicleById = (id: string): VehicleType | undefined => DEFAULT_SCHEDULES.find((v) => v.id === id);
