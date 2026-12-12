-- CreateTable
CREATE TABLE "Trip" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vehicle" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "routingSource" TEXT NOT NULL,
    "driverPay" INTEGER NOT NULL,
    "data" JSONB NOT NULL,

    CONSTRAINT "Trip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Trip_createdAt_idx" ON "Trip"("createdAt");
