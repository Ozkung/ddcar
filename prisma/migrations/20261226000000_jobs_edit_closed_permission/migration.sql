-- Text-only corrections on a job that has already been delivered or cancelled.
-- The module label is copied from jobs.view so the new row groups with the
-- other job permissions in the roles screen.
INSERT INTO "Permission" ("id", "code", "name", "module", "description", "sortOrder")
SELECT
    'perm_jobs_edit_closed',
    'jobs.edit_closed',
    'แก้ไขข้อมูลใบงานที่ปิดแล้ว',
    p."module",
    'แก้ชื่อลูกค้า เบอร์โทร ทะเบียน เลขไมล์ อาการ หมายเหตุ และสาเหตุ ในใบงานที่ส่งมอบหรือยกเลิกแล้ว ไม่รวมราคา อะไหล่ สถานะ วันที่ และช่าง',
    15
FROM "Permission" p
WHERE p."code" = 'jobs.view'
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" = 'jobs.edit_closed'
WHERE r."code" IN ('SUPER_ADMIN', 'SHOP_ADMIN') AND r."shopId" IS NULL
ON CONFLICT DO NOTHING;

-- Reopening a delivered or cancelled job. Reverses the stock deduction and the
-- loyalty points, so it is a separate, deliberately granted capability.
INSERT INTO "Permission" ("id", "code", "name", "module", "description", "sortOrder")
SELECT
    'perm_jobs_revert_status',
    'jobs.revert_status',
    'ย้อนสถานะใบงานที่ปิดแล้ว',
    p."module",
    'ย้อนใบงานที่ส่งมอบหรือยกเลิกแล้วกลับไปสถานะก่อนหน้า ระบบจะคืนสต็อกและถอนแต้มให้ และบันทึกเหตุผลไว้ทุกครั้ง',
    16
FROM "Permission" p
WHERE p."code" = 'jobs.view'
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" = 'jobs.revert_status'
WHERE r."code" IN ('SUPER_ADMIN', 'SHOP_ADMIN') AND r."shopId" IS NULL
ON CONFLICT DO NOTHING;
