-- Preserve two decimal places for monetary values.
ALTER TABLE "Job" ALTER COLUMN "totalPrice" TYPE DECIMAL(14,2) USING round("totalPrice"::numeric, 2);
ALTER TABLE "StockItem" ALTER COLUMN "costPrice" TYPE DECIMAL(14,2) USING round("costPrice"::numeric, 2);
ALTER TABLE "StockTransfer" ALTER COLUMN "unitPrice" TYPE DECIMAL(14,2) USING round("unitPrice"::numeric, 2);

CREATE TABLE "JobNumberCounter" ("date" TEXT NOT NULL, "value" INTEGER NOT NULL, CONSTRAINT "JobNumberCounter_pkey" PRIMARY KEY ("date"));
-- Seed from existing numeric job numbers, including gaps caused by deleted jobs.
INSERT INTO "JobNumberCounter" ("date", "value")
SELECT "date", max(substring("jobNo" from '[0-9]+$')::integer)
FROM "Job"
WHERE "jobNo" ~ '^DD-[0-9]{8}-[0-9]{1,8}$'
GROUP BY "date";

ALTER TABLE "Job" ADD CONSTRAINT "Job_status_check" CHECK ("status" IN ('ลูกค้าอนุมัติซ่อมแล้ว', 'อยู่ระหว่างดำเนินการ', 'ซ่อมเสร็จเรียบร้อยแล้ว', 'ส่งมอบและเก็บเงินแล้ว', 'ยกเลิกรายการแล้ว', 'ถ่ายงานออก'));
ALTER TABLE "Job" ADD CONSTRAINT "Job_stockStatus_check" CHECK ("stockStatus" IN ('none', 'reserved', 'deducted'));
CREATE UNIQUE INDEX "PointTransaction_job_earn_unique" ON "PointTransaction" ("jobId") WHERE "type" = 'EARN' AND "jobId" IS NOT NULL;
