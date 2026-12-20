ALTER TABLE "LiffRegistration"
  ADD COLUMN "firstName" TEXT,
  ADD COLUMN "lastName" TEXT,
  ADD COLUMN "birthDate" DATE,
  ADD COLUMN "email" TEXT,
  ADD COLUMN "pdpaAcceptedAt" TIMESTAMP(3),
  ADD COLUMN "touAcceptedAt" TIMESTAMP(3);
