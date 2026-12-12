import { randomUUID } from "node:crypto";
import type { Quote } from "./quote.js";
import type { StoredTrip, Trip, TripPayment } from "./trips.js";

export interface StoredRide extends Quote {
  id: string;
  createdAt: string;
}

/** Storage port: the routes depend on this interface, not on a database library. */
export interface RideRepository {
  create(quote: Quote): Promise<StoredRide>;
  findById(id: string): Promise<StoredRide | null>;
}

/** In-memory storage for tests and quick local runs without a database. */
export class MemoryRideRepository implements RideRepository {
  private readonly rides = new Map<string, StoredRide>();

  async create(quote: Quote): Promise<StoredRide> {
    const ride: StoredRide = { ...structuredClone(quote), id: randomUUID(), createdAt: new Date().toISOString() };
    this.rides.set(ride.id, ride);
    return structuredClone(ride);
  }

  async findById(id: string): Promise<StoredRide | null> {
    const ride = this.rides.get(id);
    return ride ? structuredClone(ride) : null;
  }
}

export interface TripRepository {
  create(trip: Trip): Promise<StoredTrip>;
  findById(id: string): Promise<StoredTrip | null>;
  /** Records a payment once per passenger; returns false if that passenger has already paid. */
  addPayment(tripId: string, payment: TripPayment): Promise<boolean>;
}

export class MemoryTripRepository implements TripRepository {
  private readonly trips = new Map<string, StoredTrip>();

  async create(trip: Trip): Promise<StoredTrip> {
    const stored: StoredTrip = { ...structuredClone(trip), id: randomUUID(), createdAt: new Date().toISOString(), payments: [] };
    this.trips.set(stored.id, stored);
    return structuredClone(stored);
  }

  async findById(id: string): Promise<StoredTrip | null> {
    const trip = this.trips.get(id);
    return trip ? structuredClone(trip) : null;
  }

  async addPayment(tripId: string, payment: TripPayment): Promise<boolean> {
    const trip = this.trips.get(tripId);
    if (!trip || trip.payments.some((p) => p.passengerId === payment.passengerId)) return false;
    trip.payments.push({ ...payment });
    return true;
  }
}
