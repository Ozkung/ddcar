-- Moving a job along its lifecycle becomes its own permission so a shop can
-- hand out "may edit the job" without "may change its status".
INSERT INTO "Permission" ("id", "code", "name", "module", "description", "sortOrder")
SELECT
    'perm_jobs_change_status',
    'jobs.change_status',
    'เปลี่ยนสถานะใบงาน',
    p."module",
    'เลื่อนสถานะใบงานไปข้างหน้า รวมถึงส่งมอบและยกเลิก (การย้อนสถานะใช้สิทธิ์แยกต่างหาก)',
    14
FROM "Permission" p
WHERE p."code" = 'jobs.view'
ON CONFLICT ("code") DO NOTHING;

-- Preserve today's behaviour: every role that can edit a job could already
-- change its status, so every such role keeps that ability. Shops revoke it
-- from roles that should not have it rather than discovering a silent loss.
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT DISTINCT rp."roleId", p."id"
FROM "RolePermission" rp
JOIN "Permission" e ON e."id" = rp."permissionId" AND e."code" IN ('jobs.edit_any', 'jobs.edit_own')
JOIN "Permission" p ON p."code" = 'jobs.change_status'
ON CONFLICT DO NOTHING;
