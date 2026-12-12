import type { FareSchedule, SplitResult } from "@samaride/fare-engine";

export interface Place {
  lat: number;
  lng: number;
  label?: string;
}

export interface QuoteRider {
  id: string;
  name: string;
  dropoff: Place;
}

export interface Quote {
  vehicle: string;
  pickup: Place;
  riders: QuoteRider[];
  split: SplitResult;
  routingSource: "osrm" | "estimate";
  path: [number, number][];
}

export interface Ride extends Quote {
  id: string;
  createdAt: string;
}

export interface QuoteRequest {
  vehicle: string;
  pickup: Place;
  riders: { name: string; dropoff: Place }[];
  roundTo: 1 | 5 | 10;
}

export class ApiError extends Error {
  constructor(message: string, public readonly issues: { path: string; message: string }[] = []) {
    super(message);
  }
}

const BASE = import.meta.env.VITE_API_URL ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  } catch {
    throw new ApiError("Cannot reach the SamaRide server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.message ?? `Request failed (${res.status})`, data.issues ?? []);
  return data as T;
}

export const api = {
  vehicles: () => request<{ vehicles: FareSchedule[] }>("/api/vehicles").then((d) => d.vehicles),
  quote: (body: QuoteRequest) => request<{ quote: Quote }>("/api/quotes", { method: "POST", body: JSON.stringify(body) }).then((d) => d.quote),
  saveRide: (body: QuoteRequest) => request<{ ride: Ride }>("/api/rides", { method: "POST", body: JSON.stringify(body) }).then((d) => d.ride),
  ride: (id: string) => request<{ ride: Ride }>(`/api/rides/${encodeURIComponent(id)}`).then((d) => d.ride),
};
