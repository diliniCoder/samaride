import { PrismaClient, Prisma } from "@prisma/client";
import type { TripRepository } from "./repository.js";
import type { StoredTrip, Trip } from "./trips.js";

/** PostgreSQL storage for booked trips. SamaRide handles no money, so a trip is all there is to store. */
export class PrismaTripRepository implements TripRepository {
  constructor(private readonly prisma = new PrismaClient()) {}

  async create(trip: Trip): Promise<StoredTrip> {
    const row = await this.prisma.trip.create({
      data: {
        vehicle: trip.vehicle,
        mode: trip.mode,
        routingSource: trip.routingSource,
        driverPay: trip.pool.driverPay,
        data: trip as unknown as Prisma.InputJsonValue,
      },
    });
    return { ...trip, id: row.id, createdAt: row.createdAt.toISOString() };
  }

  async findById(id: string): Promise<StoredTrip | null> {
    const row = await this.prisma.trip.findUnique({ where: { id } });
    if (!row) return null;
    return { ...(row.data as unknown as Trip), id: row.id, createdAt: row.createdAt.toISOString() };
  }
}
