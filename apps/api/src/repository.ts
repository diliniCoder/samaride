import { randomUUID } from "node:crypto";
import type { Quote } from "./quote.js";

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
