import { PrismaClient, Prisma } from "@prisma/client";
import type { TripRepository } from "./repository.js";
import type { StoredTrip, Trip, TripPayment } from "./trips.js";

/** PostgreSQL storage for booked trips. Payments have a unique key so a passenger can pay only once. */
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
    return { ...trip, id: row.id, createdAt: row.createdAt.toISOString(), payments: [] };
  }

  async findById(id: string): Promise<StoredTrip | null> {
    const row = await this.prisma.trip.findUnique({ where: { id }, include: { payments: { orderBy: { paidAt: "asc" } } } });
    if (!row) return null;
    return {
      ...(row.data as unknown as Trip),
      id: row.id,
      createdAt: row.createdAt.toISOString(),
      payments: row.payments.map((p) => ({
        passengerId: p.passengerId,
        method: p.method as TripPayment["method"],
        amount: p.amount,
        paidAt: p.paidAt.toISOString(),
        provider: p.provider as TripPayment["provider"],
        ...(p.reference ? { reference: p.reference } : {}),
      })),
    };
  }

  async addPayment(tripId: string, payment: TripPayment): Promise<boolean> {
    try {
      await this.prisma.tripPayment.create({
        data: {
          tripId,
          passengerId: payment.passengerId,
          method: payment.method,
          amount: payment.amount,
          paidAt: new Date(payment.paidAt),
          provider: payment.provider,
          reference: payment.reference ?? null,
        },
      });
      return true;
    } catch (error) {
      // P2002: unique key broken, so this passenger has already paid.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return false;
      throw error;
    }
  }
}
