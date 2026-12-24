-- CRM core (Member-as-customer) additive migration
CREATE TYPE "MemberType" AS ENUM ('PERSON', 'COMPANY');
CREATE TYPE "MemberSource" AS ENUM ('WALK_IN', 'LINE_LIFF', 'PHONE', 'OTHER');
CREATE TYPE "MemberStatus" AS ENUM ('PROSPECT', 'ACTIVE', 'INACTIVE');
CREATE TYPE "VehicleIdentityType" AS ENUM ('REAL_VIN', 'PLACEHOLDER');
CREATE TYPE "VehicleOwnerRole" AS ENUM ('OWNER', 'DRIVER');
CREATE TYPE "LeadStatus" AS ENUM ('NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'LOST');
CREATE TYPE "DealStage" AS ENUM ('OPEN', 'QUOTED', 'NEGOTIATING', 'WON', 'LOST');
CREATE TYPE "QuotationStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED');
CREATE TYPE "CrmActivityType" AS ENUM ('NOTE', 'CALL', 'LINE', 'FOLLOW_UP', 'APPOINTMENT', 'STATUS_CHANGE', 'VEHICLE_TRANSFER', 'SYSTEM');

ALTER TABLE "Member"
  ADD COLUMN "memberCode" TEXT,
  ADD COLUMN "type" "MemberType" NOT NULL DEFAULT 'PERSON',
  ADD COLUMN "firstName" TEXT,
  ADD COLUMN "lastName" TEXT,
  ADD COLUMN "phoneNorm" TEXT,
  ADD COLUMN "email" TEXT,
  ADD COLUMN "emailNorm" TEXT,
  ADD COLUMN "lineUserId" TEXT,
  ADD COLUMN "birthDate" TIMESTAMP(3),
  ADD COLUMN "address" TEXT,
  ADD COLUMN "source" "MemberSource" NOT NULL DEFAULT 'WALK_IN',
  ADD COLUMN "status" "MemberStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "assignedToUserId" TEXT,
  ADD COLUMN "pdpaConsentAt" TIMESTAMP(3),
  ADD COLUMN "marketingConsentAt" TIMESTAMP(3),
  ADD COLUMN "consentVersion" TEXT,
  ADD COLUMN "mergedIntoId" TEXT,
  ADD COLUMN "deletedAt" TIMESTAMP(3),
  ADD COLUMN "deletedBy" TEXT,
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "Job" ADD COLUMN "vehicleId" TEXT;

ALTER TABLE "LiffRegistration"
  ADD COLUMN "lineUserId" TEXT,
  ADD COLUMN "deletedAt" TIMESTAMP(3),
  ADD COLUMN "deletedBy" TEXT;

ALTER TABLE "LiffVehicle"
  ADD COLUMN "vin" TEXT,
  ADD COLUMN "vehicleId" TEXT,
  ADD COLUMN "deletedAt" TIMESTAMP(3),
  ADD COLUMN "deletedBy" TEXT;

CREATE TABLE "Vehicle" (
  "id" TEXT NOT NULL,
  "rootShopId" TEXT NOT NULL,
  "plateRaw" TEXT,
  "plateNorm" TEXT,
  "vin" TEXT,
  "vinNorm" TEXT,
  "vehicleKey" TEXT NOT NULL,
  "identityType" "VehicleIdentityType" NOT NULL DEFAULT 'PLACEHOLDER',
  "brand" TEXT,
  "model" TEXT,
  "year" INTEGER,
  "color" TEXT,
  "currentOwnerId" TEXT,
  "deletedAt" TIMESTAMP(3),
  "deletedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VehicleKeyCounter" (
  "rootShopId" TEXT NOT NULL,
  "value" INTEGER NOT NULL,
  CONSTRAINT "VehicleKeyCounter_pkey" PRIMARY KEY ("rootShopId")
);

CREATE TABLE "MemberVehicle" (
  "id" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "role" "VehicleOwnerRole" NOT NULL DEFAULT 'OWNER',
  "isCurrent" BOOLEAN NOT NULL DEFAULT true,
  "fromAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "toAt" TIMESTAMP(3),
  "note" TEXT,
  "createdBy" TEXT,
  "deletedAt" TIMESTAMP(3),
  "deletedBy" TEXT,
  CONSTRAINT "MemberVehicle_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Lead" (
  "id" TEXT NOT NULL,
  "rootShopId" TEXT NOT NULL,
  "memberId" TEXT,
  "vehicleId" TEXT,
  "title" TEXT NOT NULL,
  "source" "MemberSource" NOT NULL DEFAULT 'OTHER',
  "status" "LeadStatus" NOT NULL DEFAULT 'NEW',
  "note" TEXT,
  "assignedToUserId" TEXT,
  "wonDealId" TEXT,
  "deletedAt" TIMESTAMP(3),
  "deletedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Deal" (
  "id" TEXT NOT NULL,
  "rootShopId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "vehicleId" TEXT,
  "leadId" TEXT,
  "title" TEXT NOT NULL,
  "stage" "DealStage" NOT NULL DEFAULT 'OPEN',
  "expectedAmount" DECIMAL(14,2),
  "wonJobId" TEXT,
  "closedAt" TIMESTAMP(3),
  "note" TEXT,
  "assignedToUserId" TEXT,
  "deletedAt" TIMESTAMP(3),
  "deletedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Deal_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Quotation" (
  "id" TEXT NOT NULL,
  "rootShopId" TEXT NOT NULL,
  "quoteNo" TEXT NOT NULL,
  "dealId" TEXT,
  "memberId" TEXT NOT NULL,
  "vehicleId" TEXT,
  "status" "QuotationStatus" NOT NULL DEFAULT 'DRAFT',
  "validUntil" TIMESTAMP(3),
  "subtotal" DECIMAL(14,2) NOT NULL,
  "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "total" DECIMAL(14,2) NOT NULL,
  "note" TEXT,
  "createdBy" TEXT,
  "deletedAt" TIMESTAMP(3),
  "deletedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "QuotationItem" (
  "id" TEXT NOT NULL,
  "quotationId" TEXT NOT NULL,
  "stockItemId" TEXT,
  "description" TEXT NOT NULL,
  "qty" DECIMAL(14,2) NOT NULL,
  "unitPrice" DECIMAL(14,2) NOT NULL,
  "lineTotal" DECIMAL(14,2) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  "deletedBy" TEXT,
  CONSTRAINT "QuotationItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CrmActivity" (
  "id" TEXT NOT NULL,
  "rootShopId" TEXT NOT NULL,
  "memberId" TEXT,
  "vehicleId" TEXT,
  "jobId" TEXT,
  "leadId" TEXT,
  "dealId" TEXT,
  "type" "CrmActivityType" NOT NULL,
  "body" TEXT,
  "dueAt" TIMESTAMP(3),
  "doneAt" TIMESTAMP(3),
  "meta" JSONB,
  "createdBy" TEXT,
  "deletedAt" TIMESTAMP(3),
  "deletedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CrmActivity_pkey" PRIMARY KEY ("id")
);

-- indexes
CREATE INDEX "Member_rootShopId_phoneNorm_idx" ON "Member"("rootShopId", "phoneNorm");
CREATE INDEX "Member_rootShopId_emailNorm_idx" ON "Member"("rootShopId", "emailNorm");
CREATE INDEX "Member_rootShopId_lineUserId_idx" ON "Member"("rootShopId", "lineUserId");
CREATE INDEX "Member_rootShopId_deletedAt_idx" ON "Member"("rootShopId", "deletedAt");
CREATE INDEX "Job_vehicleId_idx" ON "Job"("vehicleId");
CREATE INDEX "LiffRegistration_memberId_idx" ON "LiffRegistration"("memberId");
CREATE INDEX "LiffRegistration_lineUserId_idx" ON "LiffRegistration"("lineUserId");
CREATE INDEX "Vehicle_rootShopId_plateNorm_idx" ON "Vehicle"("rootShopId", "plateNorm");
CREATE INDEX "Vehicle_rootShopId_vehicleKey_idx" ON "Vehicle"("rootShopId", "vehicleKey");
CREATE INDEX "Vehicle_currentOwnerId_idx" ON "Vehicle"("currentOwnerId");
CREATE INDEX "MemberVehicle_vehicleId_isCurrent_idx" ON "MemberVehicle"("vehicleId", "isCurrent");
CREATE INDEX "MemberVehicle_memberId_isCurrent_idx" ON "MemberVehicle"("memberId", "isCurrent");
CREATE INDEX "Lead_rootShopId_status_idx" ON "Lead"("rootShopId", "status");
CREATE INDEX "Lead_memberId_idx" ON "Lead"("memberId");
CREATE INDEX "Deal_rootShopId_stage_idx" ON "Deal"("rootShopId", "stage");
CREATE INDEX "Deal_memberId_idx" ON "Deal"("memberId");
CREATE INDEX "Quotation_rootShopId_status_idx" ON "Quotation"("rootShopId", "status");
CREATE INDEX "Quotation_memberId_idx" ON "Quotation"("memberId");
CREATE INDEX "CrmActivity_memberId_createdAt_idx" ON "CrmActivity"("memberId", "createdAt");
CREATE INDEX "CrmActivity_rootShopId_type_idx" ON "CrmActivity"("rootShopId", "type");

-- soft-delete aware partial uniques
CREATE UNIQUE INDEX "Member_rootShopId_lineUserId_active_key" ON "Member"("rootShopId", "lineUserId") WHERE "deletedAt" IS NULL AND "lineUserId" IS NOT NULL;
CREATE UNIQUE INDEX "Member_rootShopId_memberCode_active_key" ON "Member"("rootShopId", "memberCode") WHERE "deletedAt" IS NULL AND "memberCode" IS NOT NULL;
CREATE UNIQUE INDEX "Vehicle_rootShopId_vehicleKey_active_key" ON "Vehicle"("rootShopId", "vehicleKey") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "Vehicle_rootShopId_vinNorm_active_key" ON "Vehicle"("rootShopId", "vinNorm") WHERE "deletedAt" IS NULL AND "vinNorm" IS NOT NULL;
CREATE UNIQUE INDEX "Quotation_rootShopId_quoteNo_active_key" ON "Quotation"("rootShopId", "quoteNo") WHERE "deletedAt" IS NULL;

-- fks
ALTER TABLE "Member" ADD CONSTRAINT "Member_mergedIntoId_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Job" ADD CONSTRAINT "Job_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LiffRegistration" ADD CONSTRAINT "LiffRegistration_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_rootShopId_fkey" FOREIGN KEY ("rootShopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_currentOwnerId_fkey" FOREIGN KEY ("currentOwnerId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "VehicleKeyCounter" ADD CONSTRAINT "VehicleKeyCounter_rootShopId_fkey" FOREIGN KEY ("rootShopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MemberVehicle" ADD CONSTRAINT "MemberVehicle_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberVehicle" ADD CONSTRAINT "MemberVehicle_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_rootShopId_fkey" FOREIGN KEY ("rootShopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_rootShopId_fkey" FOREIGN KEY ("rootShopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_wonJobId_fkey" FOREIGN KEY ("wonJobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_rootShopId_fkey" FOREIGN KEY ("rootShopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "QuotationItem" ADD CONSTRAINT "QuotationItem_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_rootShopId_fkey" FOREIGN KEY ("rootShopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- backfill normalized member keys
UPDATE "Member"
SET "phoneNorm" = NULLIF(regexp_replace(regexp_replace(COALESCE("phone", ''), '[^0-9]', '', 'g'), '^66', '0'), ''),
    "emailNorm" = NULLIF(lower(trim(COALESCE("email", ''))), ''),
    "updatedAt" = CURRENT_TIMESTAMP;

-- drop old strict unique to allow duplicate-phone cases (resolved by merge/manual flow)
DROP INDEX IF EXISTS "Member_rootShopId_phone_key";
