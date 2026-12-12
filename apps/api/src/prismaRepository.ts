import { PrismaClient, Prisma } from "@prisma/client";
import type { Quote } from "./quote.js";
import type { RideRepository, StoredRide } from "./repository.js";

/** PostgreSQL storage through Prisma. Each ride is saved with one row per rider. */
export class PrismaRideRepository implements RideRepository {
  constructor(private readonly prisma = new PrismaClient()) {}

  async create(quote: Quote): Promise<StoredRide> {
    const shares = new Map(quote.split.shares.map((s) => [s.riderId, s]));
    const ride = await this.prisma.ride.create({
      data: {
        vehicle: quote.vehicle,
        pickupLat: quote.pickup.lat,
        pickupLng: quote.pickup.lng,
        pickupLabel: quote.pickup.label ?? null,
        totalFare: quote.split.totalFare,
        routeKm: quote.split.routeKm,
        routingSource: quote.routingSource,
        split: quote.split as unknown as Prisma.InputJsonValue,
        path: quote.path as unknown as Prisma.InputJsonValue,
        riders: {
          create: quote.riders.map((r, position) => ({
            id: r.id,
            position,
            name: r.name,
            dropLat: r.dropoff.lat,
            dropLng: r.dropoff.lng,
            dropLabel: r.dropoff.label ?? null,
            pays: shares.get(r.id)!.pays,
            soloFare: shares.get(r.id)!.soloFare,
          })),
        },
      },
      include: { riders: { orderBy: { position: "asc" } } },
    });
    return toStored(ride);
  }

  async findById(id: string): Promise<StoredRide | null> {
    const ride = await this.prisma.ride.findUnique({ where: { id }, include: { riders: { orderBy: { position: "asc" } } } });
    return ride ? toStored(ride) : null;
  }
}

type RideRow = Prisma.RideGetPayload<{ include: { riders: true } }>;

function toStored(row: RideRow): StoredRide {
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    vehicle: row.vehicle,
    pickup: { lat: row.pickupLat, lng: row.pickupLng, ...(row.pickupLabel ? { label: row.pickupLabel } : {}) },
    riders: row.riders.map((r) => ({
      id: r.id,
      name: r.name,
      dropoff: { lat: r.dropLat, lng: r.dropLng, ...(r.dropLabel ? { label: r.dropLabel } : {}) },
    })),
    split: row.split as unknown as StoredRide["split"],
    routingSource: row.routingSource as StoredRide["routingSource"],
    path: row.path as unknown as StoredRide["path"],
  };
}
