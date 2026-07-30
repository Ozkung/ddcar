# Self-service Profile Page

## Goal
Let any logged-in user (any role) view and edit their own account info at `/profile`, without needing an admin.

## Data model changes
`prisma/schema.prisma`, `User` model — add two nullable columns (new migration):
- `avatar String?` — filename only, same convention as `Image.filename` for jobs (served via existing `/api/uploads/[...path]` route)
- `gender Gender?` — new enum `{ MALE, FEMALE, OTHER }`

No backfill needed; both are optional and default to unset for existing rows.

## Editable fields
| Field | Input | Notes |
|---|---|---|
| name | text | required |
| phone | text | required |
| birthDate | antd `DatePicker` (`DD/MM/YYYY`), stored as `Date` | matches register form |
| gender | antd `Select` (ชาย/หญิง/อื่นๆ) | optional |
| avatar | image upload (jpg/png/webp, ≤5MB) | replaces previous file on disk |
| password | current + new + confirm | current password verified via bcrypt before allowing change |

**Not editable on this page:** email, role, shopId, isActive — remain admin-only via `/admin/users`.

## API routes
- `PATCH /api/profile` — JSON body `{ name, phone, birthDate, gender }`, updates `session.user.id` row only. 401 if no session, 422 on validation failure.
- `POST /api/profile/avatar` — multipart form (`avatar` field), same validation as `api/jobs/[id]/images/route.ts` (allowed types, 5MB cap). Deletes the user's previous avatar file if present, writes new file to `UPLOADS_DIR/avatars/{userId}/{uuid}.ext`, saves filename to `User.avatar`, returns the new filename.
- `POST /api/profile/password` — JSON body `{ currentPassword, newPassword }`. Verifies `currentPassword` with `bcrypt.compare` against the stored hash; 400 if it doesn't match. `newPassword` must be ≥ 8 chars. Hashes with `bcrypt.hash(..., 12)` and updates.

All three routes operate only on `session.user.id` — no id param, no cross-user access possible.

## Session refresh
After a successful name or avatar change, the client calls NextAuth's `update()` (from `next-auth/react`) so `session.user.name` / `session.user.image` refresh immediately, then `router.refresh()` so server-rendered nav (`AppShell` → `UserNav`) picks up the change without re-login.

This requires extending the `jwt` callback in `src/auth.ts` to handle `trigger === 'update'`:
```ts
async jwt({ token, user, trigger, session }) {
  if (user) { /* existing sign-in logic */ }
  if (trigger === 'update' && session) {
    if (session.name)  token.name = session.name
    if (session.image !== undefined) token.picture = session.image
  }
  return token
}
```
The existing `session` callback already forwards `token.name`/`token.picture` onto `session.user` via NextAuth's default merge, so no further change is needed there.

## UI
- `src/app/profile/page.tsx` — server component, `auth()` → redirect to `/login` if no session, fetch full user row via prisma, render `ProfileForm`.
- `src/app/profile/ProfileForm.tsx` — client component, antd `Form` matching the visual style of `admin/users/[id]/edit/page.tsx`: one card for profile fields + avatar upload, a second card for password change.
- `src/app/UserNav.tsx` — add a "โปรไฟล์" menu item (above the divider, before ออกจากระบบ) linking to `/profile`.

## Testing
- Manual verification: edit each field, upload/replace avatar, change password (wrong current password rejected, correct one succeeds), confirm nav updates without reload, confirm a second user cannot affect the first user's data (routes are scoped to `session.user.id`, no manual test needed beyond code review of that constraint).
