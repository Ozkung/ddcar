-- CreateEnum
CREATE TYPE "RoleLoginScope" AS ENUM ('ADMIN', 'STAFF');

-- Rename existing Role enum so the new "Role" table does not collide in pg_type
ALTER TYPE "Role" RENAME TO "Role_old";

-- CreateTable
CREATE TABLE "Role" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT NOT NULL DEFAULT 'blue',
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "loginScope" "RoleLoginScope" NOT NULL DEFAULT 'STAFF',
    "shopId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Permission" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "description" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Permission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "roleId" TEXT NOT NULL,
    "permissionId" TEXT NOT NULL,

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("roleId","permissionId")
);

-- CreateIndex
CREATE INDEX "Role_shopId_idx" ON "Role"("shopId");
CREATE INDEX "Role_code_idx" ON "Role"("code");
CREATE UNIQUE INDEX "Role_code_system_unique" ON "Role"("code") WHERE "shopId" IS NULL;
CREATE UNIQUE INDEX "Role_code_shop_unique" ON "Role"("shopId", "code") WHERE "shopId" IS NOT NULL;
CREATE UNIQUE INDEX "Permission_code_key" ON "Permission"("code");
CREATE INDEX "RolePermission_permissionId_idx" ON "RolePermission"("permissionId");

-- AddForeignKey
ALTER TABLE "Role" ADD CONSTRAINT "Role_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "Permission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed Permissions
INSERT INTO "Permission" ("id", "code", "name", "module", "description", "sortOrder") VALUES
  ('perm_jobs_view',            'jobs.view',            'ดูใบงานและรายงาน',                'ใบงาน',                'เข้าดูรายการใบงานและหน้ารายงาน',            10),
  ('perm_jobs_create',          'jobs.create',          'สร้างใบงาน / รับรถเข้าซ่อม',      'ใบงาน',                'เปิดใบงานใหม่และค้นหา/เพิ่มสมาชิกจากฟอร์ม',  20),
  ('perm_jobs_edit_own',        'jobs.edit_own',        'แก้ไขใบงานของตัวเอง',             'ใบงาน',                'แก้ไขใบงานที่ตัวเองเป็นผู้สร้าง',             30),
  ('perm_jobs_edit_any',        'jobs.edit_any',        'แก้ไขใบงานทั้งหมดในร้าน',         'ใบงาน',                'แก้ไขใบงานทุกใบในร้านและงานที่รับโอน',        40),
  ('perm_jobs_transfer',        'jobs.transfer',        'โอนใบงานออก',                     'ใบงาน',                'ส่งคำขอโอน/ยกเลิกโอนใบงานให้สาขาหรือพันธมิตร', 50),
  ('perm_jobs_incoming_view',   'jobs.incoming.view',   'ดูงานที่รับโอน',                   'ใบงาน',                'ดูรายการงานที่ร้านอื่นโอนเข้ามา',             60),
  ('perm_jobs_incoming_manage', 'jobs.incoming.manage', 'รับ/ปฏิเสธงานที่รับโอน',          'ใบงาน',                'กดยอมรับหรือปฏิเสธใบงานที่โอนเข้ามา',        70),
  ('perm_jobs_assignable',      'jobs.assignable',      'แสดงในรายชื่อช่างรับผิดชอบ',      'ใบงาน',                'ให้เลือกเป็นผู้รับผิดชอบงานในใบงานได้',       80),
  ('perm_analytics_view',       'analytics.view',       'ดูวิเคราะห์ข้อมูล',               'รายงานและวิเคราะห์',   'เข้าดูแดชบอร์ดยอดขายและสถิติ',                90),
  ('perm_stock_view',           'stock.view',           'ดูคลังอะไหล่และการโอน',           'คลังอะไหล่',           'ดูรายการอะไหล่และประวัติการโอน',             100),
  ('perm_stock_manage',         'stock.manage',         'จัดการสต็อกและโอนอะไหล่',         'คลังอะไหล่',           'เพิ่ม/แก้/ปรับยอดอะไหล่ และจัดการคำสั่งโอน',  110),
  ('perm_members_view',         'members.view',         'ดูสมาชิกและแต้มสะสม',             'สมาชิกและรางวัล',      'เข้าดูรายชื่อสมาชิกและประวัติแต้ม',           120),
  ('perm_members_manage_pts',   'members.manage_points','ปรับ/โอนแต้ม และแลกของรางวัล',   'สมาชิกและรางวัล',      'ปรับแต้ม โอนแต้ม และแลกของรางวัลให้สมาชิก',   130),
  ('perm_rewards_manage',       'rewards.manage',       'จัดการของรางวัล',                 'สมาชิกและรางวัล',      'เพิ่ม/แก้ไข/ปิดใช้งานของรางวัล',              140),
  ('perm_shops_manage',         'shops.manage',         'จัดการร้านและสาขา',               'ร้านค้าและพันธมิตร',   'ดูและสร้างร้าน/สาขา',                         150),
  ('perm_partners_view',        'partners.view',        'ดูพันธมิตร',                      'ร้านค้าและพันธมิตร',   'ดูรายชื่อร้านพันธมิตร',                       160),
  ('perm_partners_manage',      'partners.manage',      'จัดการพันธมิตร',                  'ร้านค้าและพันธมิตร',   'เชิญ ยอมรับ และลบร้านพันธมิตร',               170),
  ('perm_users_view',           'users.view',           'ดูรายชื่อผู้ใช้',                 'ผู้ใช้และสิทธิ์',       'เข้าดูหน้าจัดการผู้ใช้งาน',                   180),
  ('perm_users_manage',         'users.manage',         'จัดการผู้ใช้งาน',                 'ผู้ใช้และสิทธิ์',       'เพิ่ม แก้ไข ปิดใช้งาน และลบผู้ใช้',           190),
  ('perm_roles_view',           'roles.view',           'ดู Role และ Permission',          'ผู้ใช้และสิทธิ์',       'เข้าดูรายการ Role และตารางสิทธิ์',            200),
  ('perm_roles_manage',         'roles.manage',         'จัดการ Role และ Permission',      'ผู้ใช้และสิทธิ์',       'สร้าง แก้ไข และลบ Role รวมถึงกำหนดสิทธิ์',    210),
  ('perm_settings_line_oa',     'settings.line_oa',     'ตั้งค่า LINE OA',                 'ตั้งค่า',              'แก้ไขการตั้งค่า LINE Official Account ของร้าน', 220);

-- Seed System Roles
INSERT INTO "Role" ("id", "code", "name", "description", "color", "isSystem", "loginScope", "shopId", "updatedAt") VALUES
  ('role_super_admin', 'SUPER_ADMIN', 'Super Admin', 'ผู้ดูแลระบบสูงสุด เข้าถึงและจัดการได้ทุกร้าน', 'red', true, 'ADMIN', NULL, CURRENT_TIMESTAMP),
  ('role_shop_admin',  'SHOP_ADMIN',  'Shop Admin',  'ผู้ดูแลร้าน จัดการผู้ใช้ สต็อก สาขา และตั้งค่าของร้าน', 'orange', true, 'ADMIN', NULL, CURRENT_TIMESTAMP),
  ('role_lead_tech',   'LEAD_TECH',   'หัวหน้าช่าง',  'ดูแลใบงาน สต็อกแบบดูอย่างเดียว สมาชิก และงานรับโอน', 'blue', true, 'STAFF', NULL, CURRENT_TIMESTAMP),
  ('role_tech',        'TECH',        'ช่าง',         'รับรถ สร้างและแก้ไขใบงานของตัวเอง', 'default', true, 'STAFF', NULL, CURRENT_TIMESTAMP);

-- SUPER_ADMIN: all permissions
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT 'role_super_admin', "id" FROM "Permission";

-- SHOP_ADMIN: all permissions except jobs.assignable (matches previous behavior)
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT 'role_shop_admin', "id" FROM "Permission"
WHERE "code" <> 'jobs.assignable';

-- LEAD_TECH
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT 'role_lead_tech', "id" FROM "Permission"
WHERE "code" IN (
  'jobs.view', 'jobs.create', 'jobs.edit_own', 'jobs.edit_any',
  'jobs.incoming.view', 'jobs.incoming.manage', 'jobs.assignable',
  'analytics.view', 'stock.view',
  'members.view', 'members.manage_points',
  'partners.view'
);

-- TECH
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT 'role_tech', "id" FROM "Permission"
WHERE "code" IN (
  'jobs.view', 'jobs.create', 'jobs.edit_own', 'jobs.assignable'
);

-- AlterTable User: add roleId, backfill from old role enum, enforce NOT NULL, drop old column/enum
ALTER TABLE "User" ADD COLUMN "roleId" TEXT;

UPDATE "User" u
SET "roleId" = r."id"
FROM "Role" r
WHERE r."shopId" IS NULL AND r."code" = u."role"::text;

ALTER TABLE "User" ALTER COLUMN "roleId" SET NOT NULL;
CREATE INDEX "User_roleId_idx" ON "User"("roleId");
ALTER TABLE "User" ADD CONSTRAINT "User_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "User" DROP COLUMN "role";
DROP TYPE "Role_old";
