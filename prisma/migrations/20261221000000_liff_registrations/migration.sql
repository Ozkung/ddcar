CREATE TABLE "LiffRegistration" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "customerName" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "licensePlate" TEXT NOT NULL,
  "vehicleMake" TEXT NOT NULL,
  "vehicleModel" TEXT NOT NULL,
  "vehicleYear" INTEGER,
  "memberId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LiffRegistration_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LiffRegistration_shopId_phone_idx" ON "LiffRegistration"("shopId", "phone");
ALTER TABLE "LiffRegistration" ADD CONSTRAINT "LiffRegistration_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
