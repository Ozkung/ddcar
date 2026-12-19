ALTER TABLE "Shop"
  ADD COLUMN "lineOaName" TEXT,
  ADD COLUMN "lineOaBasicId" TEXT,
  ADD COLUMN "lineJobNotifications" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "linePointsNotifications" BOOLEAN NOT NULL DEFAULT false;
