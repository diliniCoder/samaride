import type { FareSchedule } from "./types.js";

/** Fare for one trip of `km` kilometres with `stops` drop-offs. */
export function fareFor(km: number, stops: number, schedule: FareSchedule): number {
  if (km <= 0 || stops <= 0) return 0;
  const extraKm = Math.max(0, km - schedule.baseKm);
  return schedule.baseFare + schedule.perKm * extraKm + schedule.perExtraStop * Math.max(0, stops - 1);
}

/**
 * Example schedules for a demo. They are NOT the rates of any real operator;
 * edit them in one place (here or through the API configuration).
 */
export const DEFAULT_SCHEDULES: FareSchedule[] = [
  { id: "tuk", label: "Tuk", baseFare: 150, baseKm: 1, perKm: 120, perExtraStop: 30 },
  { id: "mini", label: "Mini car", baseFare: 220, baseKm: 1, perKm: 140, perExtraStop: 40 },
  { id: "car", label: "Car", baseFare: 280, baseKm: 1, perKm: 170, perExtraStop: 50 },
];
