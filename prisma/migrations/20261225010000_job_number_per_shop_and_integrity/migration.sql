-- ── Job numbers become per-shop ────────────────────────────────────────────
-- JobNumberCounter was keyed on the date alone, so every shop in the system
-- drew from one sequence: shop A's numbers skipped whenever shop B created a
-- job, and every job insert contended on a single row inside a Serializable
-- transaction.
--
-- Seed the new counters from the sequence embedded in existing job numbers
-- (DD-YYYYMMDD-NNN) rather than from Job.date: the embedded date is what the
-- existing numbers were built from, so it is what a new number could collide
-- with. Jobs with no shop (created before auth existed) are skipped.
CREATE TABLE "JobNumberCounter_new" (
    "shopId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "value" INTEGER NOT NULL,

    CONSTRAINT "JobNumberCounter_new_pkey" PRIMARY KEY ("shopId", "date")
);

INSERT INTO "JobNumberCounter_new" ("shopId", "date", "value")
SELECT
    j."shopId",
    to_char(to_date(split_part(j."jobNo", '-', 2), 'YYYYMMDD'), 'YYYY-MM-DD'),
    MAX(split_part(j."jobNo", '-', 3)::int)
FROM "Job" j
WHERE j."shopId" IS NOT NULL
  AND j."jobNo" ~ '^DD-[0-9]{8}-[0-9]+$'
GROUP BY 1, 2;

DROP TABLE "JobNumberCounter";
ALTER TABLE "JobNumberCounter_new" RENAME TO "JobNumberCounter";
ALTER TABLE "JobNumberCounter" RENAME CONSTRAINT "JobNumberCounter_new_pkey" TO "JobNumberCounter_pkey";

-- Job numbers only have to be unique within the shop that issued them.
DROP INDEX IF EXISTS "Job_jobNo_key";
CREATE UNIQUE INDEX "Job_shopId_jobNo_key" ON "Job"("shopId", "jobNo");

-- ── Indexes the job list and reports actually filter on ────────────────────
-- Every job query is scoped by shop and then ordered or filtered by one of
-- these; none of them had an index.
CREATE INDEX "Job_shopId_createdAt_idx" ON "Job"("shopId", "createdAt");
CREATE INDEX "Job_shopId_status_idx" ON "Job"("shopId", "status");
CREATE INDEX "Job_shopId_date_idx" ON "Job"("shopId", "date");
CREATE INDEX "Job_memberId_idx" ON "Job"("memberId");
CREATE INDEX "Job_createdBy_idx" ON "Job"("createdBy");
CREATE INDEX "Job_assignedTo_idx" ON "Job"("assignedTo");

-- ── One LINE account maps to one member ────────────────────────────────────
-- POST /api/members accepted lineUserId with no uniqueness check, so a shop
-- could end up with several members claiming the same LINE account and the
-- LIFF lookup (findFirst) would pick an arbitrary one.
--
-- Resolve existing duplicates by keeping the oldest member's link and clearing
-- the rest. Those customers re-link on their next LIFF visit, matched on phone
-- and e-mail. Postgres allows repeated NULLs under a unique index.
WITH ranked AS (
    SELECT
        "id",
        row_number() OVER (
            PARTITION BY "rootShopId", "lineUserId"
            ORDER BY "createdAt", "id"
        ) AS rn
    FROM "Member"
    WHERE "lineUserId" IS NOT NULL
)
UPDATE "Member" m
SET "lineUserId" = NULL
FROM ranked r
WHERE m."id" = r."id" AND r.rn > 1;

CREATE UNIQUE INDEX "Member_rootShopId_lineUserId_key" ON "Member"("rootShopId", "lineUserId");

-- Quotation numbers are shown to customers; they must not repeat within a shop.
CREATE UNIQUE INDEX "Quotation_rootShopId_quoteNo_key" ON "Quotation"("rootShopId", "quoteNo");

-- ── Stock items get a SKU ──────────────────────────────────────────────────
-- Receiving a transfer matched destination items by name alone, so two
-- different parts sharing a name merged into one row. A SKU gives the match
-- something stable; it stays nullable so existing rows keep working and the
-- name fallback still applies where it is unset.
ALTER TABLE "StockItem" ADD COLUMN "sku" TEXT;
CREATE UNIQUE INDEX "StockItem_shopId_sku_key" ON "StockItem"("shopId", "sku");

-- ── Clean up parked job parts ──────────────────────────────────────────────
-- Removing a part from a job used to set its quantity to 0 instead of deleting
-- the row, leaving rows every reader had to filter out.
DELETE FROM "JobPart" WHERE "quantity" = 0;
