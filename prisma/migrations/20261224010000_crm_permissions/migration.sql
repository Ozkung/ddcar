INSERT INTO "Permission" ("id", "code", "name", "module", "description", "sortOrder")
VALUES
  ('perm_crm_customers_view', 'crm.customers.view', 'ดูข้อมูลลูกค้า CRM', 'CRM', 'ดูรายชื่อลูกค้าและโปรไฟล์', 200),
  ('perm_crm_customers_manage', 'crm.customers.manage', 'จัดการข้อมูลลูกค้า CRM', 'CRM', 'สร้าง/แก้ไข/ผูกบัญชี/merge ลูกค้า', 201),
  ('perm_crm_vehicles_manage', 'crm.vehicles.manage', 'จัดการรถและโอนเจ้าของ', 'CRM', 'แก้ไขรถ/เลขตัวถัง/โอนเจ้าของ', 202),
  ('perm_crm_sales_view', 'crm.sales.view', 'ดูงานขาย CRM', 'CRM', 'ดู Lead/Deal', 210),
  ('perm_crm_sales_manage', 'crm.sales.manage', 'จัดการงานขาย CRM', 'CRM', 'สร้าง/แก้ไข Lead/Deal', 211),
  ('perm_crm_quotations_manage', 'crm.quotations.manage', 'จัดการใบเสนอราคา', 'CRM', 'สร้าง/แก้ไขใบเสนอราคา', 220)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r.id, p.id
FROM "Role" r
JOIN "Permission" p ON p.code IN ('crm.customers.view','crm.customers.manage','crm.vehicles.manage','crm.sales.view','crm.sales.manage','crm.quotations.manage')
WHERE r.code IN ('SUPER_ADMIN','SHOP_ADMIN')
ON CONFLICT DO NOTHING;
