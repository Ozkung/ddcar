-- Price, schedule, technician and a reasoned revert on a job that is already
-- delivered or cancelled. jobs.edit_closed stays the text-only grant; this one
-- is for the roles that settle money: a price change on a delivered job moves
-- the member's points to match, and a status change is a revert (stock back,
-- points back, reason logged). Parts, member and vehicle remain locked either way.
INSERT INTO "Permission" ("id", "code", "name", "module", "description", "sortOrder")
SELECT
    'perm_jobs_edit_closed_full',
    'jobs.edit_closed_full',
    'แก้ไขราคาและสถานะของใบงานที่ปิดแล้ว',
    p."module",
    'แก้ราคา วันที่ เวลา ช่าง และย้อนสถานะของใบงานที่ส่งมอบหรือยกเลิกแล้ว ระบบปรับแต้มสมาชิกตามราคาใหม่ และคืนสต็อก/ถอนแต้มเมื่อย้อนสถานะ (ต้องระบุเหตุผล) ไม่รวมอะไหล่ สมาชิก และรถ',
    17
FROM "Permission" p
WHERE p."code" = 'jobs.view'
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" = 'jobs.edit_closed_full'
WHERE r."code" IN ('SUPER_ADMIN', 'SHOP_ADMIN') AND r."shopId" IS NULL
ON CONFLICT DO NOTHING;
