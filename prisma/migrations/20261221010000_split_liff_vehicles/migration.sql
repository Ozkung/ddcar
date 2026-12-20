CREATE TABLE "LiffVehicle" (
  "id" TEXT NOT NULL,
  "registrationId" TEXT NOT NULL,
  "licensePlate" TEXT NOT NULL,
  "vehicleMake" TEXT NOT NULL,
  "vehicleModel" TEXT NOT NULL,
  "vehicleYear" INTEGER,
  "source" TEXT NOT NULL DEFAULT 'CUSTOMER',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LiffVehicle_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LiffVehicle_registrationId_licensePlate_key" ON "LiffVehicle"("registrationId", "licensePlate");
ALTER TABLE "LiffVehicle" ADD CONSTRAINT "LiffVehicle_registrationId_fkey"
  FOREIGN KEY ("registrationId") REFERENCES "LiffRegistration"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "LiffVehicle" ("id", "registrationId", "licensePlate", "vehicleMake", "vehicleModel", "vehicleYear", "createdAt")
SELECT 'vehicle_' || "id", "id", "licensePlate", "vehicleMake", "vehicleModel", "vehicleYear", "createdAt"
FROM "LiffRegistration";
ALTER TABLE "LiffRegistration" DROP COLUMN "licensePlate", DROP COLUMN "vehicleMake", DROP COLUMN "vehicleModel", DROP COLUMN "vehicleYear";
