-- The job lifecycle no longer has separate grants. Whoever may edit a job
-- (jobs.edit_any / jobs.edit_own) may set any status, forwards or backwards,
-- and change anything on a delivered or cancelled job; the service keeps stock
-- and points consistent. Role rows go with the permissions (ON DELETE CASCADE).
DELETE FROM "Permission"
WHERE "code" IN ('jobs.change_status', 'jobs.edit_closed', 'jobs.edit_closed_full', 'jobs.revert_status');
