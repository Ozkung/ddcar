# Core Membership / Loyalty System

## Goal
Give the shop a customer loyalty system: register customers as members, track points earned from repair jobs, tier levels, a redeemable rewards catalog, and point transfers between members. Staff-managed only in this phase — a LINE OA self-service channel is an explicit follow-up project, not in scope here, since it depends on this data model existing first.

## Scope boundary
- No customer-facing login in this phase. All member/points/rewards actions are performed by shop staff inside the existing admin app.
- LINE OA integration (customer checks points / redeems via LINE) is deferred to a separate spec once this core system is live.

## Membership ownership across branches
`Shop` already supports a `parentId` self-relation (parent + branches). Membership belongs to the **root** shop — the top of the `parentId` chain — so a member registered at any branch is visible and can earn/spend points at every branch under the same parent. A `getRootShopId(shopId)` helper resolves this by walking `parentId` up to the top.

## Data model
```prisma
enum MemberTier {
  SILVER
  GOLD
  PLATINUM
}

enum PointTxnType {
  EARN
  REDEEM
  TRANSFER_IN
  TRANSFER_OUT
  ADJUST
}

model Member {
  id            String     @id @default(cuid())
  rootShopId    String
  rootShop      Shop       @relation(fields: [rootShopId], references: [id])
  name          String
  phone         String
  pointsBalance Int        @default(0)
  tier          MemberTier @default(SILVER)
  isActive      Boolean    @default(true)
  createdAt     DateTime   @default(now())
  jobs          Job[]
  transactions  PointTransaction[]
  redemptions   RewardRedemption[]

  @@unique([rootShopId, phone])
}

model PointTransaction {
  id                  String        @id @default(cuid())
  memberId            String
  member              Member        @relation(fields: [memberId], references: [id])
  type                PointTxnType
  points              Int           // signed delta; positive = credit, negative = debit
  balanceAfter        Int
  jobId               String?
  job                 Job?          @relation(fields: [jobId], references: [id])
  relatedMemberId      String?      // counterpart member for TRANSFER_IN/OUT
  rewardRedemptionId  String?       @unique
  redemption          RewardRedemption? @relation(fields: [rewardRedemptionId], references: [id])
  note                String?
  createdBy           String?       // userId of staff who triggered it; null for system auto-earn
  createdAt           DateTime      @default(now())

  @@index([memberId])
}

model Reward {
  id          String   @id @default(cuid())
  rootShopId  String
  rootShop    Shop     @relation(fields: [rootShopId], references: [id])
  name        String
  description String?
  pointsCost  Int
  stock       Int?     // null = unlimited
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())
  redemptions RewardRedemption[]
}

model RewardRedemption {
  id          String   @id @default(cuid())
  memberId    String
  member      Member   @relation(fields: [memberId], references: [id])
  rewardId    String
  reward      Reward   @relation(fields: [rewardId], references: [id])
  pointsCost  Int      // snapshot of cost at redemption time
  redeemedBy  String   // userId of staff who processed it
  createdAt   DateTime @default(now())
  pointTransaction PointTransaction?
}
```
`Job` gets an optional `memberId String?` + relation. `Shop` gets `members Member[]` and `rewards Reward[]` back-relations (via `rootShopId`).

## Tiers
Based on **current point balance** (not lifetime spend) — this was a deliberate choice: it's simpler to reason about ("your tier reflects what you can spend right now") but means redeeming enough points can drop a member back down a tier. Thresholds and multipliers (hardcoded constants for v1, not DB-configurable — no request for per-shop tuning):

| Tier | Threshold | Point multiplier on earn |
|---|---|---|
| Silver | 0+ pts | ×1.0 |
| Gold | 1,000+ pts | ×1.25 |
| Platinum | 5,000+ pts | ×1.5 |

Tier is recalculated every time `pointsBalance` changes (earn, redeem, transfer, manual adjust).

## Earning points
Triggered automatically when a job's `status` is set to `"ส่งมอบและเก็บเงินแล้ว"` (the existing "delivered and paid" status) **and** the job has a linked `memberId`.

```
points = floor(job.totalPrice / 100) * tierMultiplier(member.tier at time of completion)
```

Idempotency: before awarding, check for an existing `PointTransaction` with `type: EARN` and this `jobId`. If one exists, skip (handles a job's status being toggled back to "delivered and paid" more than once, e.g. after a correction).

## Redemption
Staff pick a member + an active reward from the catalog. In one DB transaction:
1. Validate `member.pointsBalance >= reward.pointsCost` and (if `stock` is set) `stock > 0`.
2. Decrement `pointsBalance`, decrement `stock` if tracked, recompute `tier`.
3. Create `RewardRedemption` + a linked `PointTransaction` (`type: REDEEM`, `points: -pointsCost`).

Reward catalog CRUD is restricted to `SHOP_ADMIN` / `SUPER_ADMIN`.

## Transfer
Staff enter `fromMemberId`, `toMemberId`, `points`. Both members must belong to the same `rootShopId`. In one DB transaction:
1. Validate `fromMember.pointsBalance >= points` and `fromMemberId !== toMemberId`.
2. Debit `fromMember`, credit `toMember`, recompute both tiers.
3. Create a `TRANSFER_OUT` transaction on `fromMember` and a `TRANSFER_IN` transaction on `toMember`, each with `relatedMemberId` pointing at the other.

No fee, no approval step — this is a direct staff-mediated action, not a request/accept flow (unlike the existing job-transfer feature).

## API routes
- `GET /api/members?search=<phone>` — search within the caller's root shop scope (used for autocomplete)
- `POST /api/members` — create `{ name, phone }`
- `GET /api/members/[id]` — profile + full transaction ledger + linked job history
- `POST /api/members/[id]/adjust` — manual correction `{ points, note }`, `type: ADJUST`, any staff role (same as who can create jobs)
- `POST /api/members/transfer` — `{ fromMemberId, toMemberId, points }`
- `POST /api/members/[id]/redeem` — `{ rewardId }`
- `GET/POST /api/admin/rewards` — list / create (admin-only)
- `PATCH/DELETE /api/admin/rewards/[id]` — edit / deactivate (admin-only)

All member-scoped routes filter by the caller's resolved `rootShopId` — a member from a different shop group is never visible or actionable, mirroring the existing `shopId` scoping pattern used throughout the app (e.g. `api/admin/users`).

## UI
- `/admin/members` — searchable list (name/phone), tier badge, points balance; link to detail
- `/admin/members/[id]` — profile, tier progress bar, transaction history table, job history, "ปรับแต้ม" (manual adjust), "โอนแต้ม" (transfer), "แลกของรางวัล" (redeem) actions
- `/admin/rewards` — catalog CRUD, admin-only, same visual pattern as `/admin/users`
- Sidebar nav (`AppShell.tsx`) gets a "สมาชิก" entry (admin roles) alongside existing "จัดการผู้ใช้"
- Dashboard job-creation form (`src/app/dashboard/page.tsx`) gets a phone-search field: typing a phone number searches `/api/members`, selecting a result auto-fills `customerName`/`phone` and sets `memberId` on the job; if no match, a "+ เพิ่มสมาชิกใหม่" quick action creates one inline without leaving the form

## Testing
Manual verification: create a member, create+complete a job linked to that member and confirm points/tier update correctly, verify idempotency (toggling status back and forth doesn't double-award), redeem a reward (including insufficient-balance and out-of-stock rejection), transfer points between two members (including insufficient-balance rejection and cross-root-shop rejection), confirm a branch and its parent shop see the same member list, confirm reward catalog CRUD is blocked for non-admin roles.
