-- Online payments: who confirmed the payment, and PayHere's payment id.
ALTER TABLE "TripPayment" ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'simulated';
ALTER TABLE "TripPayment" ADD COLUMN "reference" TEXT;
UPDATE "TripPayment" SET "method" = 'online' WHERE "method" = 'card';
UPDATE "Trip" SET "data" = jsonb_set("data", '{paymentMethod}', '"online"') WHERE "data"->>'paymentMethod' = 'card';
