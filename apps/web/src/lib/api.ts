import type { PoolTrip, SplitResult, VehicleType } from "@samaride/fare-engine";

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

export interface TripOption {
  vehicle: string;
  soloFare: number;
  canShare: boolean;
  seats: number;
  /** Sharing only happens if it saves money, so a shared seat costs at most this. */
  sharedAtMost: number | null;
}

export interface TripQuote {
  routeKm: number;
  routingSource: "osrm" | "estimate";
  options: TripOption[];
}

export type PaymentMethod = "cash" | "online";

export interface TripPayment {
  passengerId: string;
  method: PaymentMethod;
  amount: number;
  paidAt: string;
  /** "payhere" when PayHere's sandbox confirmed it; "simulated" when no PayHere keys are set. */
  provider: "simulated" | "payhere";
  reference?: string;
}

/** What the app does for an Online payment: go to PayHere's sandbox page, or simulate it. */
export type OnlineCheckout =
  | { mode: "simulated" }
  | { mode: "payhere"; action: string; fields: Record<string, string> };

export interface Trip {
  id: string;
  createdAt: string;
  vehicle: string;
  mode: "solo" | "share";
  paymentMethod: PaymentMethod;
  riderId: string;
  points: Place[];
  pool: PoolTrip;
  routingSource: "osrm" | "estimate";
  path: [number, number][];
  stopPathIndex: number[];
  seed: number;
  payments: TripPayment[];
}

export interface TripRequest {
  vehicle: string;
  mode: "solo" | "share";
  pickup: Place;
  dropoff: Place;
  riderName: string;
  paymentMethod: PaymentMethod;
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
  vehicles: () => request<{ vehicles: VehicleType[] }>("/api/vehicles").then((d) => d.vehicles),
  tripQuote: (pickup: Place, dropoff: Place) =>
    request<TripQuote>("/api/trips/quote", { method: "POST", body: JSON.stringify({ pickup, dropoff }) }),
  bookTrip: (body: TripRequest) => request<{ trip: Trip }>("/api/trips", { method: "POST", body: JSON.stringify(body) }).then((d) => d.trip),
  trip: (id: string) => request<{ trip: Trip }>(`/api/trips/${encodeURIComponent(id)}`).then((d) => d.trip),
  pay: (tripId: string, passengerId: string) =>
    request<{ trip: Trip }>(`/api/trips/${encodeURIComponent(tripId)}/payments`, {
      method: "POST",
      body: JSON.stringify({ passengerId }),
    }).then((d) => d.trip),
  onlineCheckout: (tripId: string) =>
    request<OnlineCheckout>(`/api/trips/${encodeURIComponent(tripId)}/payhere/checkout`, { method: "POST", body: "{}" }),
  quote: (body: QuoteRequest) => request<{ quote: Quote }>("/api/quotes", { method: "POST", body: JSON.stringify(body) }).then((d) => d.quote),
  saveRide: (body: QuoteRequest) => request<{ ride: Ride }>("/api/rides", { method: "POST", body: JSON.stringify(body) }).then((d) => d.ride),
  ride: (id: string) => request<{ ride: Ride }>(`/api/rides/${encodeURIComponent(id)}`).then((d) => d.ride),
};
