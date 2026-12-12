-- CreateTable
CREATE TABLE "Ride" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vehicle" TEXT NOT NULL,
    "pickupLat" DOUBLE PRECISION NOT NULL,
    "pickupLng" DOUBLE PRECISION NOT NULL,
    "pickupLabel" TEXT,
    "totalFare" DECIMAL(10,2) NOT NULL,
    "routeKm" DECIMAL(8,2) NOT NULL,
    "routingSource" TEXT NOT NULL,
    "split" JSONB NOT NULL,
    "path" JSONB NOT NULL,

    CONSTRAINT "Ride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RideRider" (
    "id" UUID NOT NULL,
    "rideId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "dropLat" DOUBLE PRECISION NOT NULL,
    "dropLng" DOUBLE PRECISION NOT NULL,
    "dropLabel" TEXT,
    "pays" DECIMAL(10,2) NOT NULL,
    "soloFare" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "RideRider_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Ride_createdAt_idx" ON "Ride"("createdAt");

-- CreateIndex
CREATE INDEX "RideRider_rideId_idx" ON "RideRider"("rideId");

-- CreateIndex
CREATE UNIQUE INDEX "RideRider_rideId_position_key" ON "RideRider"("rideId", "position");

-- AddForeignKey
ALTER TABLE "RideRider" ADD CONSTRAINT "RideRider_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "Ride"("id") ON DELETE CASCADE ON UPDATE CASCADE;
