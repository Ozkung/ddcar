# Core Membership / Loyalty System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a staff-managed customer loyalty system (members, points, tiers, rewards catalog, point transfers) to the existing ดีดีช่างยนต์ repair-shop app, wired into job completion so points are earned automatically.

**Architecture:** Four new Prisma models (`Member`, `PointTransaction`, `Reward`, `RewardRedemption`) plus an optional `memberId` on `Job`. Two small pure-logic modules (`src/lib/membership.ts` for tier/points math, `src/lib/shopHierarchy.ts` for resolving the root shop of a branch) back a set of Next.js route handlers under `src/app/api/members/*` and `src/app/api/admin/rewards/*`, all scoped to the caller's root shop. New admin pages (`/admin/members`, `/admin/rewards`) follow the existing `admin/users` list+detail pattern (antd `Table`/`Card`/`Form`). The existing job-completion PATCH route gains a points-award step; the existing job-intake form gains a member search/quick-add field.

**Tech Stack:** Next.js 16 (App Router, route handlers), Prisma 5 + PostgreSQL, NextAuth v5 (`auth()` for session), antd 5, TypeScript, Jest + ts-jest for pure-function unit tests (this repo does not unit-test Prisma-backed routes — see `__tests__/api/auth/register.test.ts` and `src/lib/refCode.ts` for the only existing precedent; DB/route-level correctness in this codebase is verified manually via curl, not automated tests).

## Global Constraints

- Membership is shared across all branches under the same parent shop — every query scopes by the **root** shop (top of the `Shop.parentId` chain), not the caller's immediate `shopId`.
- Tier is computed from **current point balance**, not lifetime spend, and is recalculated on every balance-changing operation (earn/redeem/transfer/adjust). Redeeming enough points can drop a member back a tier — this is intentional, not a bug.
- Tier thresholds/multipliers are hardcoded constants (not DB-configurable): SILVER 0+ ×1.0, GOLD 1000+ ×1.25, PLATINUM 5000+ ×1.5.
- Points formula: `floor(job.totalPrice / 100) * tierMultiplier`, awarded once per job (idempotent — guarded by checking for an existing `EARN` transaction with that `jobId`), triggered when a job's `status` becomes exactly `"ส่งมอบและเก็บเงินแล้ว"`.
- No customer login in this phase (LINE OA is a separate future project) — every route here is staff-facing and requires `auth()`.
- Point-moving actions (manual adjust, transfer, redeem) are restricted to non-`TECH` roles (`SUPER_ADMIN`, `SHOP_ADMIN`, `LEAD_TECH` — the same `ADMIN_ROLES` set already used in `src/app/AppShell.tsx`). Member search/create/view are open to any authenticated staff member of the shop group, since front-desk `TECH` users also create jobs and need to look customers up.
- Reward catalog CRUD is restricted to `SUPER_ADMIN`/`SHOP_ADMIN` only.
- All Thai user-facing strings and error messages follow the existing tone in `src/app/api/admin/users/route.ts` and `src/app/dashboard/page.tsx` (polite, short, no jargon).
- Follow existing code style: no comments explaining *what* code does, 2-space indent, `NextResponse.json({ error }, { status })` for failures, `console.error('[METHOD /path]', err)` for unexpected errors.

---

### Task 1: Prisma schema — Member, PointTransaction, Reward, RewardRedemption + Job.memberId

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260730120000_add_membership_system/migration.sql`

**Interfaces:**
- Produces: `Member`, `PointTransaction`, `Reward`, `RewardRedemption` Prisma models; `MemberTier` enum (`SILVER`/`GOLD`/`PLATINUM`); `PointTxnType` enum (`EARN`/`REDEEM`/`TRANSFER_IN`/`TRANSFER_OUT`/`ADJUST`); `Job.memberId` (optional) and `Job.member` relation; `Job.pointTransactions` back-relation; `Shop.members` and `Shop.rewards` back-relations. All later tasks import these from `@prisma/client` / query them via `prisma.member`, `prisma.pointTransaction`, `prisma.reward`, `prisma.rewardRedemption`.

- [ ] **Step 1: Add the two new enums**

In `prisma/schema.prisma`, after the existing `Gender` enum (currently lines 34-38), add:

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
```

- [ ] **Step 2: Add back-relations to `Shop`**

In the `Shop` model, add two lines right after `jobs Job[]` (so the model reads):

```prisma
model Shop {
  id            String          @id @default(cuid())
  refCode       String          @unique
  name          String
  parentId      String?
  parent        Shop?           @relation("ShopBranches", fields: [parentId], references: [id])
  branches      Shop[]          @relation("ShopBranches")
  users         User[]
  jobs          Job[]
  members       Member[]
  rewards       Reward[]
  stockItems    StockItem[]
  transfersFrom StockTransfer[] @relation("TransferFrom")
  transfersTo   StockTransfer[] @relation("TransferTo")
  shopPartners  ShopPartner[]   @relation("ShopPartners")
  partnerOf        ShopPartner[]   @relation("PartnerShops")
  jobTransfersFrom JobTransfer[]   @relation("JobTransferFrom")
  jobTransfersTo   JobTransfer[]   @relation("JobTransferTo")
  createdAt        DateTime        @default(now())
}
```

- [ ] **Step 3: Add `memberId` + relations to `Job`**

Replace the `Job` model with:

```prisma
model Job {
  id           String    @id @default(cuid())
  jobNo        String    @unique
  date         String
  time         String
  customerName String
  phone        String
  licensePlate String
  odometer     Int
  symptoms     String[]
  notes        String?
  cause        String
  totalPrice   Float
  status       String
  shopId       String?
  createdBy    String?
  assignedTo   String?
  memberId     String?
  stockStatus  String    @default("none")
  shop         Shop?     @relation(fields: [shopId], references: [id])
  creator      User?     @relation("CreatedBy", fields: [createdBy], references: [id])
  assignedUser User?     @relation("AssignedJobs", fields: [assignedTo], references: [id])
  member       Member?   @relation(fields: [memberId], references: [id])
  createdAt    DateTime  @default(now())
  images       Image[]
  jobParts     JobPart[]
  transfer     JobTransfer?
  pointTransactions PointTransaction[]
}
```

- [ ] **Step 4: Append the four new models at the end of the file**

Add after the existing `JobTransfer` model:

```prisma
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
  id                 String       @id @default(cuid())
  memberId           String
  member             Member       @relation(fields: [memberId], references: [id])
  type               PointTxnType
  points             Int
  balanceAfter       Int
  jobId              String?
  job                Job?         @relation(fields: [jobId], references: [id])
  relatedMemberId    String?
  rewardRedemptionId String?      @unique
  redemption         RewardRedemption? @relation(fields: [rewardRedemptionId], references: [id])
  note               String?
  createdBy          String?
  createdAt          DateTime     @default(now())

  @@index([memberId])
}

model Reward {
  id          String   @id @default(cuid())
  rootShopId  String
  rootShop    Shop     @relation(fields: [rootShopId], references: [id])
  name        String
  description String?
  pointsCost  Int
  stock       Int?
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())
  redemptions RewardRedemption[]

  @@index([rootShopId])
}

model RewardRedemption {
  id               String   @id @default(cuid())
  memberId         String
  member           Member   @relation(fields: [memberId], references: [id])
  rewardId         String
  reward           Reward   @relation(fields: [rewardId], references: [id])
  pointsCost       Int
  redeemedBy       String
  createdAt        DateTime @default(now())
  pointTransaction PointTransaction?

  @@index([memberId])
}
```

- [ ] **Step 5: Write the migration SQL by hand**

`npx prisma migrate dev` requires an interactive TTY and fails in this environment (confirmed while building the profile-page feature) — write the migration file directly, matching the convention in `prisma/migrations/20260730100000_add_user_gender_avatar/migration.sql`.

Create `prisma/migrations/20260730120000_add_membership_system/migration.sql`:

```sql
-- CreateEnum
CREATE TYPE "MemberTier" AS ENUM ('SILVER', 'GOLD', 'PLATINUM');

-- CreateEnum
CREATE TYPE "PointTxnType" AS ENUM ('EARN', 'REDEEM', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUST');

-- AlterTable
ALTER TABLE "Job" ADD COLUMN "memberId" TEXT;

-- CreateTable
CREATE TABLE "Member" (
    "id" TEXT NOT NULL,
    "rootShopId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "pointsBalance" INTEGER NOT NULL DEFAULT 0,
    "tier" "MemberTier" NOT NULL DEFAULT 'SILVER',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PointTransaction" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "type" "PointTxnType" NOT NULL,
    "points" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "jobId" TEXT,
    "relatedMemberId" TEXT,
    "rewardRedemptionId" TEXT,
    "note" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PointTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reward" (
    "id" TEXT NOT NULL,
    "rootShopId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "pointsCost" INTEGER NOT NULL,
    "stock" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardRedemption" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "rewardId" TEXT NOT NULL,
    "pointsCost" INTEGER NOT NULL,
    "redeemedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Member_rootShopId_phone_key" ON "Member"("rootShopId", "phone");

-- CreateIndex
CREATE INDEX "PointTransaction_memberId_idx" ON "PointTransaction"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "PointTransaction_rewardRedemptionId_key" ON "PointTransaction"("rewardRedemptionId");

-- CreateIndex
CREATE INDEX "Reward_rootShopId_idx" ON "Reward"("rootShopId");

-- CreateIndex
CREATE INDEX "RewardRedemption_memberId_idx" ON "RewardRedemption"("memberId");

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Member" ADD CONSTRAINT "Member_rootShopId_fkey" FOREIGN KEY ("rootShopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointTransaction" ADD CONSTRAINT "PointTransaction_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointTransaction" ADD CONSTRAINT "PointTransaction_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointTransaction" ADD CONSTRAINT "PointTransaction_rewardRedemptionId_fkey" FOREIGN KEY ("rewardRedemptionId") REFERENCES "RewardRedemption"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reward" ADD CONSTRAINT "Reward_rootShopId_fkey" FOREIGN KEY ("rootShopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_rewardId_fkey" FOREIGN KEY ("rewardId") REFERENCES "Reward"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
```

- [ ] **Step 6: Apply the migration and regenerate the client**

```bash
set -a && source .env.local && set +a
npx prisma migrate deploy
npx prisma generate
```

Expected: `All migrations have been successfully applied.` and `✔ Generated Prisma Client`.

- [ ] **Step 7: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors (the new models aren't referenced by any code yet, so this just confirms the schema itself is well-formed and the client regenerated cleanly).

- [ ] **Step 8: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260730120000_add_membership_system
git commit -m "feat(db): add Member, PointTransaction, Reward, RewardRedemption models"
```

---

### Task 2: `src/lib/membership.ts` — tier and points pure logic + unit tests

**Files:**
- Create: `src/lib/membership.ts`
- Test: `src/lib/__tests__/membership.test.ts`

**Interfaces:**
- Consumes: `MemberTier` type from `@prisma/client` (produced by Task 1)
- Produces: `tierForBalance(balance: number): MemberTier`, `pointMultiplier(tier: MemberTier): number`, `pointsForJob(totalPrice: number, tier: MemberTier): number` — used by Task 4 (member creation defaults), Task 6 (adjust), Task 7 (transfer), Task 9 (redeem), and Task 10 (job completion earn).

- [ ] **Step 1: Write the failing test**

Create `src/lib/__tests__/membership.test.ts`:

```typescript
import { tierForBalance, pointMultiplier, pointsForJob } from '@/lib/membership'

describe('tierForBalance', () => {
  it('returns SILVER for 0 points', () => {
    expect(tierForBalance(0)).toBe('SILVER')
  })

  it('returns SILVER just below the GOLD threshold', () => {
    expect(tierForBalance(999)).toBe('SILVER')
  })

  it('returns GOLD at the threshold', () => {
    expect(tierForBalance(1000)).toBe('GOLD')
  })

  it('returns GOLD just below the PLATINUM threshold', () => {
    expect(tierForBalance(4999)).toBe('GOLD')
  })

  it('returns PLATINUM at the threshold', () => {
    expect(tierForBalance(5000)).toBe('PLATINUM')
  })

  it('returns PLATINUM for a very high balance', () => {
    expect(tierForBalance(100000)).toBe('PLATINUM')
  })
})

describe('pointMultiplier', () => {
  it('SILVER is x1', () => {
    expect(pointMultiplier('SILVER')).toBe(1)
  })

  it('GOLD is x1.25', () => {
    expect(pointMultiplier('GOLD')).toBe(1.25)
  })

  it('PLATINUM is x1.5', () => {
    expect(pointMultiplier('PLATINUM')).toBe(1.5)
  })
})

describe('pointsForJob', () => {
  it('floors base points per 100 baht for SILVER', () => {
    expect(pointsForJob(950, 'SILVER')).toBe(9)
  })

  it('applies the GOLD multiplier and floors the result', () => {
    expect(pointsForJob(950, 'GOLD')).toBe(11)
  })

  it('applies the PLATINUM multiplier and floors the result', () => {
    expect(pointsForJob(950, 'PLATINUM')).toBe(13)
  })

  it('returns 0 for totalPrice under 100', () => {
    expect(pointsForJob(50, 'SILVER')).toBe(0)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
npx jest src/lib/__tests__/membership.test.ts
```

Expected: FAIL — `Cannot find module '@/lib/membership'`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/membership.ts`:

```typescript
import type { MemberTier } from '@prisma/client'

interface TierRule {
  tier: MemberTier
  minPoints: number
  multiplier: number
}

const TIER_RULES: TierRule[] = [
  { tier: 'PLATINUM', minPoints: 5000, multiplier: 1.5 },
  { tier: 'GOLD',     minPoints: 1000, multiplier: 1.25 },
  { tier: 'SILVER',   minPoints: 0,    multiplier: 1 },
]

export function tierForBalance(balance: number): MemberTier {
  const match = TIER_RULES.find(rule => balance >= rule.minPoints)
  return match ? match.tier : 'SILVER'
}

export function pointMultiplier(tier: MemberTier): number {
  const match = TIER_RULES.find(rule => rule.tier === tier)
  return match ? match.multiplier : 1
}

export function pointsForJob(totalPrice: number, tier: MemberTier): number {
  const basePoints = Math.floor(totalPrice / 100)
  return Math.floor(basePoints * pointMultiplier(tier))
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
npx jest src/lib/__tests__/membership.test.ts
```

Expected: PASS, 10 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/membership.ts src/lib/__tests__/membership.test.ts
git commit -m "feat: add tier and points calculation logic"
```

---

### Task 3: `src/lib/shopHierarchy.ts` — resolve a branch's root shop

**Files:**
- Create: `src/lib/shopHierarchy.ts`

**Interfaces:**
- Consumes: `prisma` from `@/lib/prisma`
- Produces: `getRootShopId(shopId: string): Promise<string>` — used by every route in Tasks 4-10 to scope member/reward queries to the shop group rather than a single branch.

No automated test for this task: it is a thin, single-query wrapper around `prisma.shop`, and this codebase has no precedent for mocking Prisma in tests (`__tests__/api/auth/register.test.ts` and `src/lib/refCode.ts` are the only existing tests, both pure-function). It's verified as part of Task 16's end-to-end manual check, where a member created from a branch shop is confirmed visible from the parent shop's session.

- [ ] **Step 1: Write the implementation**

Create `src/lib/shopHierarchy.ts`:

```typescript
import { prisma } from '@/lib/prisma'

export async function getRootShopId(shopId: string): Promise<string> {
  let current = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { id: true, parentId: true },
  })
  if (!current) throw new Error(`Shop not found: ${shopId}`)

  while (current.parentId) {
    const parent = await prisma.shop.findUnique({
      where: { id: current.parentId },
      select: { id: true, parentId: true },
    })
    if (!parent) break
    current = parent
  }

  return current.id
}
```

- [ ] **Step 2: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/shopHierarchy.ts
git commit -m "feat: add root-shop resolution helper for shared branch membership"
```

---

### Task 4: `GET/POST /api/members` — search and create

**Files:**
- Create: `src/app/api/members/route.ts`

**Interfaces:**
- Consumes: `getRootShopId` (Task 3), `tierForBalance` (Task 2, for the initial `SILVER` default — actually just uses the model default, no call needed), `prisma.member`
- Produces: `GET /api/members?search=<phone>` → `{ id, name, phone, pointsBalance, tier }[]`; `POST /api/members` body `{ name, phone }` → `{ id, name, phone, pointsBalance, tier }`. Consumed by Task 5 (member list page), Task 15 (dashboard job-form search/quick-add).

- [ ] **Step 1: Write the route**

Create `src/app/api/members/route.ts`:

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const rootShopId = await getRootShopId(session.user.shopId)
  const search = req.nextUrl.searchParams.get('search')?.trim() ?? ''

  const members = await prisma.member.findMany({
    where: {
      rootShopId,
      isActive: true,
      ...(search ? { phone: { contains: search } } : {}),
    },
    select: { id: true, name: true, phone: true, pointsBalance: true, tier: true },
    orderBy: { createdAt: 'desc' },
    take: 20,
  })

  return NextResponse.json(members)
}

export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { name, phone } = await req.json()
  if (!name?.trim() || !phone?.trim()) {
    return NextResponse.json({ error: 'กรุณากรอกชื่อและเบอร์โทร' }, { status: 422 })
  }

  const rootShopId = await getRootShopId(session.user.shopId)

  const existing = await prisma.member.findUnique({
    where: { rootShopId_phone: { rootShopId, phone: phone.trim() } },
  })
  if (existing) {
    return NextResponse.json({ error: 'เบอร์โทรนี้เป็นสมาชิกอยู่แล้ว' }, { status: 409 })
  }

  const member = await prisma.member.create({
    data: { rootShopId, name: name.trim(), phone: phone.trim() },
    select: { id: true, name: true, phone: true, pointsBalance: true, tier: true },
  })

  return NextResponse.json(member, { status: 201 })
}
```

- [ ] **Step 2: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Manual verification**

Start the dev server with a writable local `UPLOADS_DIR` isn't needed here (no file uploads in this task), just:

```bash
set -a && source .env.local && set +a
npx next dev --webpack &
sleep 6
```

Log in via the same curl/NextAuth-credentials flow used to verify the profile feature (get a CSRF token, POST to `/api/auth/callback/credentials`, keep the cookie jar), then:

```bash
curl -s -b cookies.txt -X POST http://localhost:3000/api/members \
  -H "Content-Type: application/json" \
  -d '{"name":"ทดสอบ ลูกค้า","phone":"0891112222"}'
# expect 201 with tier "SILVER", pointsBalance 0

curl -s -b cookies.txt "http://localhost:3000/api/members?search=0891112222"
# expect an array containing the member just created

curl -s -b cookies.txt -X POST http://localhost:3000/api/members \
  -H "Content-Type: application/json" \
  -d '{"name":"ซ้ำ","phone":"0891112222"}'
# expect 409 "เบอร์โทรนี้เป็นสมาชิกอยู่แล้ว"
```

Stop the server (`pkill -f "next dev"`) once confirmed.

- [ ] **Step 4: Commit**

```bash
git add src/app/api/members/route.ts
git commit -m "feat: add member search and creation API"
```

---

### Task 5: `GET /api/members/[id]` — profile, ledger, job history

**Files:**
- Create: `src/app/api/members/[id]/route.ts`

**Interfaces:**
- Consumes: `getRootShopId` (Task 3), `prisma.member`
- Produces: `GET /api/members/[id]` → `{ id, name, phone, pointsBalance, tier, isActive, createdAt, transactions: [...], jobs: [...] }`, 404 if the member doesn't belong to the caller's root shop. Consumed by Task 12 (member detail page).

- [ ] **Step 1: Write the route**

Create `src/app/api/members/[id]/route.ts`:

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const rootShopId = await getRootShopId(session.user.shopId)

  const member = await prisma.member.findFirst({
    where: { id, rootShopId },
    include: {
      transactions: { orderBy: { createdAt: 'desc' }, take: 50 },
      jobs: {
        select: { id: true, jobNo: true, date: true, totalPrice: true, status: true, licensePlate: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
  })
  if (!member) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  return NextResponse.json(member)
}
```

- [ ] **Step 2: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Manual verification**

With the dev server running and a member created as in Task 4:

```bash
curl -s -b cookies.txt "http://localhost:3000/api/members/<memberId>"
# expect 200 with transactions: [] and jobs: []

curl -s -b cookies.txt "http://localhost:3000/api/members/does-not-exist"
# expect 404
```

- [ ] **Step 4: Commit**

```bash
git add "src/app/api/members/[id]/route.ts"
git commit -m "feat: add member detail API with transaction and job history"
```

---

### Task 6: `POST /api/members/[id]/adjust` — manual point correction

**Files:**
- Create: `src/app/api/members/[id]/adjust/route.ts`

**Interfaces:**
- Consumes: `getRootShopId` (Task 3), `tierForBalance` (Task 2), `prisma.member`, `prisma.pointTransaction`
- Produces: `POST /api/members/[id]/adjust` body `{ points, note }` (points may be positive or negative) → updated `{ id, pointsBalance, tier }`. Same request/response shape reused conceptually by Task 7 (transfer) and Task 9 (redeem), which also write `PointTransaction` rows and recompute tier the same way.

- [ ] **Step 1: Write the route**

Create `src/app/api/members/[id]/adjust/route.ts`:

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { tierForBalance } from '@/lib/membership'
import type { Role } from '@prisma/client'

const POINT_ADJUST_ROLES: Role[] = ['SUPER_ADMIN', 'SHOP_ADMIN', 'LEAD_TECH']

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!POINT_ADJUST_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { points, note } = await req.json()
  const delta = Number(points)
  if (!Number.isFinite(delta) || delta === 0) {
    return NextResponse.json({ error: 'กรุณาระบุจำนวนแต้มที่ไม่เป็นศูนย์' }, { status: 422 })
  }

  const rootShopId = await getRootShopId(session.user.shopId)
  const member = await prisma.member.findFirst({ where: { id, rootShopId } })
  if (!member) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const newBalance = member.pointsBalance + delta
  if (newBalance < 0) {
    return NextResponse.json({ error: 'แต้มคงเหลือจะติดลบ ไม่สามารถปรับได้' }, { status: 422 })
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.pointTransaction.create({
      data: {
        memberId: id,
        type: 'ADJUST',
        points: delta,
        balanceAfter: newBalance,
        note: note ? String(note) : null,
        createdBy: session.user.id,
      },
    })
    return tx.member.update({
      where: { id },
      data: { pointsBalance: newBalance, tier: tierForBalance(newBalance) },
      select: { id: true, pointsBalance: true, tier: true },
    })
  })

  return NextResponse.json(updated)
}
```

- [ ] **Step 2: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Manual verification**

```bash
curl -s -b cookies.txt -X POST http://localhost:3000/api/members/<memberId>/adjust \
  -H "Content-Type: application/json" \
  -d '{"points":1500,"note":"โบนัสเปิดตัวระบบ"}'
# expect pointsBalance 1500, tier "GOLD"

curl -s -b cookies.txt -X POST http://localhost:3000/api/members/<memberId>/adjust \
  -H "Content-Type: application/json" \
  -d '{"points":-99999,"note":"test"}'
# expect 422 "แต้มคงเหลือจะติดลบ ไม่สามารถปรับได้"
```

Also confirm a `TECH`-role session gets 403 (log in as the `play@co.co` test account if you reset its password, or inspect the role check by reading the code — either is acceptable evidence).

- [ ] **Step 4: Commit**

```bash
git add "src/app/api/members/[id]/adjust/route.ts"
git commit -m "feat: add manual point adjustment API"
```

---

### Task 7: `POST /api/members/transfer` — point transfer between members

**Files:**
- Create: `src/app/api/members/transfer/route.ts`

**Interfaces:**
- Consumes: `getRootShopId` (Task 3), `tierForBalance` (Task 2), `prisma.member`, `prisma.pointTransaction`
- Produces: `POST /api/members/transfer` body `{ fromMemberId, toMemberId, points }` → `{ from: { id, pointsBalance, tier }, to: { id, pointsBalance, tier } }`.

- [ ] **Step 1: Write the route**

Create `src/app/api/members/transfer/route.ts`:

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { tierForBalance } from '@/lib/membership'
import type { Role } from '@prisma/client'

const TRANSFER_ROLES: Role[] = ['SUPER_ADMIN', 'SHOP_ADMIN', 'LEAD_TECH']

export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!TRANSFER_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { fromMemberId, toMemberId, points } = await req.json()
  const amount = Number(points)
  if (!fromMemberId || !toMemberId || fromMemberId === toMemberId) {
    return NextResponse.json({ error: 'กรุณาเลือกสมาชิกต้นทางและปลายทางให้ถูกต้อง' }, { status: 422 })
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: 'กรุณาระบุจำนวนแต้มที่มากกว่า 0' }, { status: 422 })
  }

  const rootShopId = await getRootShopId(session.user.shopId)
  const [fromMember, toMember] = await Promise.all([
    prisma.member.findFirst({ where: { id: fromMemberId, rootShopId } }),
    prisma.member.findFirst({ where: { id: toMemberId, rootShopId } }),
  ])
  if (!fromMember || !toMember) {
    return NextResponse.json({ error: 'ไม่พบสมาชิก' }, { status: 404 })
  }
  if (fromMember.pointsBalance < amount) {
    return NextResponse.json({ error: 'แต้มคงเหลือของสมาชิกต้นทางไม่พอ' }, { status: 422 })
  }

  const fromNewBalance = fromMember.pointsBalance - amount
  const toNewBalance = toMember.pointsBalance + amount

  const result = await prisma.$transaction(async (tx) => {
    await tx.pointTransaction.create({
      data: {
        memberId: fromMemberId, type: 'TRANSFER_OUT', points: -amount,
        balanceAfter: fromNewBalance, relatedMemberId: toMemberId, createdBy: session.user.id,
      },
    })
    await tx.pointTransaction.create({
      data: {
        memberId: toMemberId, type: 'TRANSFER_IN', points: amount,
        balanceAfter: toNewBalance, relatedMemberId: fromMemberId, createdBy: session.user.id,
      },
    })
    const from = await tx.member.update({
      where: { id: fromMemberId },
      data: { pointsBalance: fromNewBalance, tier: tierForBalance(fromNewBalance) },
      select: { id: true, pointsBalance: true, tier: true },
    })
    const to = await tx.member.update({
      where: { id: toMemberId },
      data: { pointsBalance: toNewBalance, tier: tierForBalance(toNewBalance) },
      select: { id: true, pointsBalance: true, tier: true },
    })
    return { from, to }
  })

  return NextResponse.json(result)
}
```

- [ ] **Step 2: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Manual verification**

Create a second member, then:

```bash
curl -s -b cookies.txt -X POST http://localhost:3000/api/members/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromMemberId":"<memberA>","toMemberId":"<memberB>","points":100}'
# expect from.pointsBalance decreased by 100, to.pointsBalance increased by 100

curl -s -b cookies.txt -X POST http://localhost:3000/api/members/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromMemberId":"<memberA>","toMemberId":"<memberB>","points":999999}'
# expect 422 "แต้มคงเหลือของสมาชิกต้นทางไม่พอ"
```

- [ ] **Step 4: Commit**

```bash
git add src/app/api/members/transfer/route.ts
git commit -m "feat: add point transfer API between members"
```

---

### Task 8: Rewards catalog API

**Files:**
- Create: `src/app/api/admin/rewards/route.ts`
- Create: `src/app/api/admin/rewards/[id]/route.ts`

**Interfaces:**
- Consumes: `getRootShopId` (Task 3), `prisma.reward`
- Produces: `GET/POST /api/admin/rewards`, `PATCH/DELETE /api/admin/rewards/[id]` (DELETE soft-deactivates, doesn't hard-delete, to preserve `RewardRedemption` history). Consumed by Task 13 (rewards catalog page) and Task 9 (redeem, reads `prisma.reward` directly).

- [ ] **Step 1: Write the list/create route**

Create `src/app/api/admin/rewards/route.ts`:

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import type { Role } from '@prisma/client'

const REWARD_ADMIN_ROLES: Role[] = ['SUPER_ADMIN', 'SHOP_ADMIN']

export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const rootShopId = await getRootShopId(session.user.shopId)
  const rewards = await prisma.reward.findMany({
    where: { rootShopId },
    orderBy: { createdAt: 'asc' },
  })
  return NextResponse.json(rewards)
}

export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!REWARD_ADMIN_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { name, description, pointsCost, stock } = await req.json()
  if (!name?.trim() || !pointsCost || Number(pointsCost) <= 0) {
    return NextResponse.json({ error: 'กรุณากรอกชื่อและคะแนนที่ต้องใช้แลก' }, { status: 422 })
  }

  const rootShopId = await getRootShopId(session.user.shopId)
  const reward = await prisma.reward.create({
    data: {
      rootShopId,
      name: name.trim(),
      description: description ? String(description) : null,
      pointsCost: Number(pointsCost),
      stock: stock === undefined || stock === null || stock === '' ? null : Number(stock),
    },
  })
  return NextResponse.json(reward, { status: 201 })
}
```

- [ ] **Step 2: Write the edit/deactivate route**

Create `src/app/api/admin/rewards/[id]/route.ts`:

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import type { Role } from '@prisma/client'

const REWARD_ADMIN_ROLES: Role[] = ['SUPER_ADMIN', 'SHOP_ADMIN']

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!REWARD_ADMIN_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const rootShopId = await getRootShopId(session.user.shopId)
  const existing = await prisma.reward.findFirst({ where: { id, rootShopId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data: Record<string, any> = {}
  if ('name'        in body) data.name        = String(body.name).trim()
  if ('description' in body) data.description = body.description ? String(body.description) : null
  if ('pointsCost'  in body) data.pointsCost  = Number(body.pointsCost)
  if ('stock'       in body) data.stock       = body.stock === null || body.stock === '' ? null : Number(body.stock)
  if ('isActive'    in body) data.isActive    = Boolean(body.isActive)

  const reward = await prisma.reward.update({ where: { id }, data })
  return NextResponse.json(reward)
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!REWARD_ADMIN_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const rootShopId = await getRootShopId(session.user.shopId)
  const existing = await prisma.reward.findFirst({ where: { id, rootShopId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  await prisma.reward.update({ where: { id }, data: { isActive: false } })
  return NextResponse.json({ success: true })
}
```

- [ ] **Step 3: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Manual verification**

```bash
curl -s -b cookies.txt -X POST http://localhost:3000/api/admin/rewards \
  -H "Content-Type: application/json" \
  -d '{"name":"เปลี่ยนน้ำมันเครื่องฟรี","pointsCost":500,"stock":10}'
# expect 201

curl -s -b cookies.txt http://localhost:3000/api/admin/rewards
# expect an array with the reward just created

curl -s -b cookies.txt -X DELETE http://localhost:3000/api/admin/rewards/<rewardId>
# expect { "success": true }; re-GET confirms isActive: false but the row still exists
```

Confirm a non-admin (`LEAD_TECH`/`TECH`) session gets 403 on POST/PATCH/DELETE — either by testing with such a session or by reviewing the role check.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/admin/rewards
git commit -m "feat: add rewards catalog API (admin-only CRUD)"
```

---

### Task 9: `POST /api/members/[id]/redeem` — redeem a reward

**Files:**
- Create: `src/app/api/members/[id]/redeem/route.ts`

**Interfaces:**
- Consumes: `getRootShopId` (Task 3), `tierForBalance` (Task 2), `prisma.member`, `prisma.reward`, `prisma.rewardRedemption`, `prisma.pointTransaction`
- Produces: `POST /api/members/[id]/redeem` body `{ rewardId }` → `{ id, pointsBalance, tier }`.

- [ ] **Step 1: Write the route**

Create `src/app/api/members/[id]/redeem/route.ts`:

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { tierForBalance } from '@/lib/membership'
import type { Role } from '@prisma/client'

const REDEEM_ROLES: Role[] = ['SUPER_ADMIN', 'SHOP_ADMIN', 'LEAD_TECH']

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!REDEEM_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { rewardId } = await req.json()
  if (!rewardId) return NextResponse.json({ error: 'กรุณาเลือกของรางวัล' }, { status: 422 })

  const rootShopId = await getRootShopId(session.user.shopId)
  const [member, reward] = await Promise.all([
    prisma.member.findFirst({ where: { id, rootShopId } }),
    prisma.reward.findFirst({ where: { id: rewardId, rootShopId, isActive: true } }),
  ])
  if (!member) return NextResponse.json({ error: 'ไม่พบสมาชิก' }, { status: 404 })
  if (!reward) return NextResponse.json({ error: 'ไม่พบของรางวัลนี้' }, { status: 404 })
  if (member.pointsBalance < reward.pointsCost) {
    return NextResponse.json({ error: 'แต้มคงเหลือไม่พอสำหรับแลกของรางวัลนี้' }, { status: 422 })
  }
  if (reward.stock !== null && reward.stock <= 0) {
    return NextResponse.json({ error: 'ของรางวัลนี้หมดแล้ว' }, { status: 422 })
  }

  const newBalance = member.pointsBalance - reward.pointsCost

  await prisma.$transaction(async (tx) => {
    const redemption = await tx.rewardRedemption.create({
      data: {
        memberId: id, rewardId: reward.id,
        pointsCost: reward.pointsCost, redeemedBy: session.user.id,
      },
    })
    await tx.pointTransaction.create({
      data: {
        memberId: id, type: 'REDEEM', points: -reward.pointsCost,
        balanceAfter: newBalance, rewardRedemptionId: redemption.id, createdBy: session.user.id,
      },
    })
    if (reward.stock !== null) {
      await tx.reward.update({ where: { id: reward.id }, data: { stock: reward.stock - 1 } })
    }
  })

  const updated = await prisma.member.update({
    where: { id },
    data: { pointsBalance: newBalance, tier: tierForBalance(newBalance) },
    select: { id: true, pointsBalance: true, tier: true },
  })

  return NextResponse.json(updated)
}
```

- [ ] **Step 2: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Manual verification**

```bash
curl -s -b cookies.txt -X POST http://localhost:3000/api/members/<memberId>/redeem \
  -H "Content-Type: application/json" \
  -d '{"rewardId":"<rewardId>"}'
# expect pointsBalance reduced by the reward's pointsCost; re-GET the reward shows stock -1

# repeat until pointsBalance < pointsCost, then:
curl -s -b cookies.txt -X POST http://localhost:3000/api/members/<memberId>/redeem \
  -H "Content-Type: application/json" \
  -d '{"rewardId":"<rewardId>"}'
# expect 422 "แต้มคงเหลือไม่พอสำหรับแลกของรางวัลนี้"
```

- [ ] **Step 4: Commit**

```bash
git add "src/app/api/members/[id]/redeem/route.ts"
git commit -m "feat: add reward redemption API"
```

---

### Task 10: Award points on job completion + link jobs to members at creation

**Files:**
- Modify: `src/app/api/jobs/route.ts`
- Modify: `src/app/api/jobs/[id]/route.ts`

**Interfaces:**
- Consumes: `tierForBalance`, `pointsForJob` (Task 2)
- Produces: `POST /api/jobs` now accepts an optional `memberId` in the body and stores it on the job. `PATCH /api/jobs/[id]` awards points idempotently whenever `status` transitions to `"ส่งมอบและเก็บเงินแล้ว"` on a job with a `memberId`.

- [ ] **Step 1: Accept `memberId` on job creation**

In `src/app/api/jobs/route.ts`, in the `POST` handler, update the destructuring and the `tx.job.create` call:

```typescript
    const {
      date, time, customerName, phone,
      licensePlate, odometer, symptoms,
      notes, cause, totalPrice, status,
      assignedTo, parts, memberId,
    } = body
```

and in the `tx.job.create({ data: { ... } })` call, add one line after `assignedTo: assignedTo || null,`:

```typescript
          assignedTo: assignedTo || null,
          memberId: memberId || null,
```

- [ ] **Step 2: Award points on completion in the PATCH handler**

In `src/app/api/jobs/[id]/route.ts`, the `PATCH` handler already computes `stockAction` from the status transition inside `prisma.$transaction(async (tx) => { ... })`. Add points-earning as an independent step in the same transaction, gated on `newStatus` alone (not on `stockAction`, since a job may have no parts and therefore no stock action, but should still earn points). Import the two helpers at the top of the file:

```typescript
import { tierForBalance, pointsForJob } from '@/lib/membership'
```

Then, inside the `prisma.$transaction(async (tx) => { ... })` block, right after the existing `if (stockAction === 'reserve') { ... } else if (stockAction === 'deduct') { ... } else if (stockAction === 'release') { ... }` chain and before the final `return tx.job.update(...)`, add:

```typescript
      if (newStatus === 'ส่งมอบและเก็บเงินแล้ว' && existing.memberId) {
        const alreadyEarned = await tx.pointTransaction.findFirst({
          where: { jobId: id, type: 'EARN' },
        })
        if (!alreadyEarned) {
          const member = await tx.member.findUnique({ where: { id: existing.memberId } })
          if (member) {
            const earned = pointsForJob(existing.totalPrice, member.tier)
            if (earned > 0) {
              const newBalance = member.pointsBalance + earned
              await tx.pointTransaction.create({
                data: {
                  memberId: member.id, type: 'EARN', points: earned,
                  balanceAfter: newBalance, jobId: id,
                },
              })
              await tx.member.update({
                where: { id: member.id },
                data: { pointsBalance: newBalance, tier: tierForBalance(newBalance) },
              })
            }
          }
        }
      }
```

Note this reads `existing.totalPrice` (the price before this PATCH's own `data.totalPrice` change, if any) — that's intentional: the price shown when the job was marked "delivered and paid" is what the transaction being finalized actually charged, and `data.totalPrice` would only differ here if the same request both changes the price and completes the job in one call, which the intake/edit UI never does (price is set in an earlier step, status in a later one).

- [ ] **Step 3: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Manual verification**

```bash
# create a job linked to a member with totalPrice 950 and initial status
MEMBER_ID=<memberId from earlier>
JOB_RESP=$(curl -s -b cookies.txt -X POST http://localhost:3000/api/jobs \
  -H "Content-Type: application/json" \
  -d "{\"date\":\"2026-07-30\",\"time\":\"10:00\",\"customerName\":\"ทดสอบ\",\"phone\":\"0891112222\",\"licensePlate\":\"กข1234\",\"odometer\":1000,\"cause\":\"ทดสอบ\",\"totalPrice\":950,\"status\":\"ลูกค้าอนุมัติซ่อมแล้ว\",\"memberId\":\"$MEMBER_ID\"}")
echo "$JOB_RESP"
JOB_ID=$(echo "$JOB_RESP" | node -e "process.stdin.on('data',d=>console.log(JSON.parse(d).id))")

# mark it delivered and paid
curl -s -b cookies.txt -X PATCH "http://localhost:3000/api/jobs/$JOB_ID" \
  -H "Content-Type: application/json" \
  -d '{"status":"ส่งมอบและเก็บเงินแล้ว"}'

# confirm points landed on the member (expect pointsBalance increased by floor(950/100)*multiplier)
curl -s -b cookies.txt "http://localhost:3000/api/members/$MEMBER_ID"

# toggle status away and back to confirm idempotency (no double-award)
curl -s -b cookies.txt -X PATCH "http://localhost:3000/api/jobs/$JOB_ID" \
  -H "Content-Type: application/json" -d '{"status":"อยู่ระหว่างดำเนินการ"}'
curl -s -b cookies.txt -X PATCH "http://localhost:3000/api/jobs/$JOB_ID" \
  -H "Content-Type: application/json" -d '{"status":"ส่งมอบและเก็บเงินแล้ว"}'
curl -s -b cookies.txt "http://localhost:3000/api/members/$MEMBER_ID"
# expect pointsBalance unchanged from the previous check — only one EARN transaction exists
```

- [ ] **Step 5: Commit**

```bash
git add src/app/api/jobs/route.ts "src/app/api/jobs/[id]/route.ts"
git commit -m "feat: link jobs to members and award points on completion"
```

---

### Task 11: `/admin/members` — searchable member list page

**Files:**
- Create: `src/app/admin/members/page.tsx`
- Create: `src/app/admin/members/MembersTable.tsx`

**Interfaces:**
- Consumes: `getRootShopId` (Task 3), `GET /api/members` is not used here (server component queries Prisma directly, following the `admin/users/page.tsx` pattern) — instead queries `prisma.member.findMany` directly.
- Produces: page at `/admin/members`, linking to `/admin/members/[id]` (Task 12) and a header button to `/admin/rewards` (Task 13), mirroring the `ร้านและสาขา` button pattern already in `src/app/admin/users/UsersTable.tsx`.

- [ ] **Step 1: Write the server component page**

Create `src/app/admin/members/page.tsx`:

```typescript
import { auth } from '@/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { MembersTable } from './MembersTable'

export default async function MembersPage() {
  const session = await auth()
  if (!session) redirect('/login')

  const rootShopId = await getRootShopId(session.user.shopId)
  const members = await prisma.member.findMany({
    where: { rootShopId, isActive: true },
    select: { id: true, name: true, phone: true, pointsBalance: true, tier: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  })

  return <MembersTable members={members} />
}
```

- [ ] **Step 2: Write the client table component**

Create `src/app/admin/members/MembersTable.tsx`:

```typescript
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Table, Tag, Button, Typography, Space, Input } from 'antd'
import { GiftOutlined } from '@ant-design/icons'
import type { MemberTier } from '@prisma/client'

const { Title } = Typography

const TIER_LABELS: Record<MemberTier, string> = {
  SILVER: 'Silver', GOLD: 'Gold', PLATINUM: 'Platinum',
}
const TIER_COLORS: Record<MemberTier, string> = {
  SILVER: 'default', GOLD: 'gold', PLATINUM: 'purple',
}

interface Member {
  id: string
  name: string
  phone: string
  pointsBalance: number
  tier: MemberTier
  createdAt: Date
}

export function MembersTable({ members }: { members: Member[] }) {
  const [search, setSearch] = useState('')

  const filtered = members.filter(m =>
    m.name.includes(search) || m.phone.includes(search)
  )

  const columns = [
    { title: 'ชื่อ', dataIndex: 'name', key: 'name' },
    { title: 'เบอร์โทร', dataIndex: 'phone', key: 'phone' },
    { title: 'แต้มคงเหลือ', dataIndex: 'pointsBalance', key: 'pointsBalance' },
    {
      title: 'ระดับ', dataIndex: 'tier', key: 'tier',
      render: (tier: MemberTier) => <Tag color={TIER_COLORS[tier]}>{TIER_LABELS[tier]}</Tag>,
    },
    {
      title: '', key: 'actions',
      render: (_: unknown, record: Member) => (
        <Link href={`/admin/members/${record.id}`}>
          <Button size="small">ดูรายละเอียด</Button>
        </Link>
      ),
    },
  ]

  return (
    <div style={{ padding: '1.5rem 2rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>สมาชิก</Title>
        <Space>
          <Link href="/admin/rewards">
            <Button icon={<GiftOutlined />}>ของรางวัล</Button>
          </Link>
        </Space>
      </div>
      <Input.Search
        placeholder="ค้นหาชื่อหรือเบอร์โทร"
        allowClear
        style={{ marginBottom: 16, maxWidth: 320 }}
        onChange={e => setSearch(e.target.value)}
      />
      <Table dataSource={filtered} columns={columns} rowKey="id" pagination={false} />
    </div>
  )
}
```

- [ ] **Step 3: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Manual verification**

```bash
npm run build
```

Expected: `/admin/members` appears in the route list, build succeeds.

- [ ] **Step 5: Commit**

```bash
git add src/app/admin/members/page.tsx src/app/admin/members/MembersTable.tsx
git commit -m "feat: add member list page"
```

---

### Task 12: `/admin/members/[id]` — member detail, ledger, and actions

**Files:**
- Create: `src/app/admin/members/[id]/page.tsx`
- Create: `src/app/admin/members/[id]/MemberDetail.tsx`

**Interfaces:**
- Consumes: `GET /api/members/[id]` (Task 5), `POST /api/members/[id]/adjust` (Task 6), `POST /api/members/transfer` (Task 7), `POST /api/members/[id]/redeem` (Task 9), `GET /api/members?search=` (Task 4, for the transfer-target picker), `GET /api/admin/rewards` (Task 8, for the redeem picker)
- Produces: page at `/admin/members/[id]`

- [ ] **Step 1: Write the server component page**

Create `src/app/admin/members/[id]/page.tsx`:

```typescript
import { auth } from '@/auth'
import { redirect, notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { MemberDetail } from './MemberDetail'

export default async function MemberDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await auth()
  if (!session) redirect('/login')

  const rootShopId = await getRootShopId(session.user.shopId)
  const member = await prisma.member.findFirst({
    where: { id, rootShopId },
    include: {
      transactions: { orderBy: { createdAt: 'desc' }, take: 50 },
      jobs: {
        select: { id: true, jobNo: true, date: true, totalPrice: true, status: true, licensePlate: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
  })
  if (!member) notFound()

  const canManagePoints = ['SUPER_ADMIN', 'SHOP_ADMIN', 'LEAD_TECH'].includes(session.user.role)

  return <MemberDetail member={member} canManagePoints={canManagePoints} />
}
```

- [ ] **Step 2: Write the client detail component**

Create `src/app/admin/members/[id]/MemberDetail.tsx`:

```typescript
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Card, Typography, Tag, Table, Button, Modal, Form, InputNumber,
  Input, Select, Alert, Progress, Descriptions,
} from 'antd'
import type { MemberTier, PointTxnType } from '@prisma/client'

const { Title } = Typography

const TIER_LABELS: Record<MemberTier, string> = { SILVER: 'Silver', GOLD: 'Gold', PLATINUM: 'Platinum' }
const TIER_COLORS: Record<MemberTier, string> = { SILVER: 'default', GOLD: 'gold', PLATINUM: 'purple' }
const TXN_LABELS: Record<PointTxnType, string> = {
  EARN: 'ได้รับแต้ม', REDEEM: 'แลกของรางวัล',
  TRANSFER_IN: 'รับโอนแต้ม', TRANSFER_OUT: 'โอนแต้มออก', ADJUST: 'ปรับแต้ม',
}
const TIER_NEXT_THRESHOLD: Record<MemberTier, number | null> = {
  SILVER: 1000, GOLD: 5000, PLATINUM: null,
}

interface Transaction {
  id: string
  type: PointTxnType
  points: number
  balanceAfter: number
  note: string | null
  createdAt: Date
}
interface JobRow {
  id: string; jobNo: string; date: string; totalPrice: number; status: string; licensePlate: string
}
interface Member {
  id: string; name: string; phone: string; pointsBalance: number; tier: MemberTier
  transactions: Transaction[]; jobs: JobRow[]
}

export function MemberDetail({ member, canManagePoints }: { member: Member; canManagePoints: boolean }) {
  const router = useRouter()
  const [adjustOpen, setAdjustOpen] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [redeemOpen, setRedeemOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const [adjustForm] = Form.useForm()
  const [transferForm] = Form.useForm()
  const [redeemForm] = Form.useForm()

  const [rewards, setRewards] = useState<{ id: string; name: string; pointsCost: number }[]>([])
  const [memberOptions, setMemberOptions] = useState<{ id: string; name: string; phone: string }[]>([])

  async function loadRewards() {
    const res = await fetch('/api/admin/rewards')
    const data = await res.json()
    setRewards(Array.isArray(data) ? data.filter((r: { isActive: boolean }) => r.isActive) : [])
  }

  async function searchMembers(phone: string) {
    if (!phone.trim()) { setMemberOptions([]); return }
    const res = await fetch(`/api/members?search=${encodeURIComponent(phone)}`)
    const data = await res.json()
    setMemberOptions(Array.isArray(data) ? data.filter((m: { id: string }) => m.id !== member.id) : [])
  }

  async function submitAdjust(values: { points: number; note?: string }) {
    setLoading(true); setError(null)
    try {
      const res = await fetch(`/api/members/${member.id}/adjust`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error); return }
      setAdjustOpen(false); adjustForm.resetFields(); router.refresh()
    } finally { setLoading(false) }
  }

  async function submitTransfer(values: { toMemberId: string; points: number }) {
    setLoading(true); setError(null)
    try {
      const res = await fetch('/api/members/transfer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromMemberId: member.id, toMemberId: values.toMemberId, points: values.points }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error); return }
      setTransferOpen(false); transferForm.resetFields(); router.refresh()
    } finally { setLoading(false) }
  }

  async function submitRedeem(values: { rewardId: string }) {
    setLoading(true); setError(null)
    try {
      const res = await fetch(`/api/members/${member.id}/redeem`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error); return }
      setRedeemOpen(false); redeemForm.resetFields(); router.refresh()
    } finally { setLoading(false) }
  }

  const nextThreshold = TIER_NEXT_THRESHOLD[member.tier]
  const progressPercent = nextThreshold ? Math.min(100, (member.pointsBalance / nextThreshold) * 100) : 100

  return (
    <div style={{ padding: '1.5rem 2rem', maxWidth: 720 }}>
      <Title level={4}>{member.name}</Title>
      {error && <Alert message={error} type="error" showIcon style={{ marginBottom: 16 }} closable onClose={() => setError(null)} />}

      <Card style={{ marginBottom: 24 }}>
        <Descriptions column={1} size="small">
          <Descriptions.Item label="เบอร์โทร">{member.phone}</Descriptions.Item>
          <Descriptions.Item label="แต้มคงเหลือ">{member.pointsBalance}</Descriptions.Item>
          <Descriptions.Item label="ระดับ">
            <Tag color={TIER_COLORS[member.tier]}>{TIER_LABELS[member.tier]}</Tag>
          </Descriptions.Item>
        </Descriptions>
        {nextThreshold && (
          <Progress percent={progressPercent} format={() => `${member.pointsBalance}/${nextThreshold}`} />
        )}

        {canManagePoints && (
          <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            <Button onClick={() => setAdjustOpen(true)}>ปรับแต้ม</Button>
            <Button onClick={() => { setTransferOpen(true); setMemberOptions([]) }}>โอนแต้ม</Button>
            <Button type="primary" onClick={() => { setRedeemOpen(true); loadRewards() }}>แลกของรางวัล</Button>
          </div>
        )}
      </Card>

      <Card title="ประวัติแต้ม" style={{ marginBottom: 24 }}>
        <Table
          dataSource={member.transactions}
          rowKey="id"
          pagination={false}
          size="small"
          columns={[
            { title: 'ประเภท', dataIndex: 'type', key: 'type', render: (t: PointTxnType) => TXN_LABELS[t] },
            { title: 'แต้ม', dataIndex: 'points', key: 'points' },
            { title: 'คงเหลือ', dataIndex: 'balanceAfter', key: 'balanceAfter' },
            { title: 'หมายเหตุ', dataIndex: 'note', key: 'note' },
            { title: 'วันที่', dataIndex: 'createdAt', key: 'createdAt', render: (d: string) => new Date(d).toLocaleString('th-TH') },
          ]}
        />
      </Card>

      <Card title="ประวัติการซ่อม">
        <Table
          dataSource={member.jobs}
          rowKey="id"
          pagination={false}
          size="small"
          columns={[
            { title: 'เลขงาน', dataIndex: 'jobNo', key: 'jobNo' },
            { title: 'ทะเบียนรถ', dataIndex: 'licensePlate', key: 'licensePlate' },
            { title: 'ราคา', dataIndex: 'totalPrice', key: 'totalPrice' },
            { title: 'สถานะ', dataIndex: 'status', key: 'status' },
          ]}
        />
      </Card>

      <Modal title="ปรับแต้ม" open={adjustOpen} onCancel={() => setAdjustOpen(false)} footer={null}>
        <Form form={adjustForm} layout="vertical" onFinish={submitAdjust}>
          <Form.Item label="จำนวนแต้ม (ติดลบได้)" name="points" rules={[{ required: true }]}>
            <InputNumber style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item label="หมายเหตุ" name="note">
            <Input />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={loading}>บันทึก</Button>
        </Form>
      </Modal>

      <Modal title="โอนแต้ม" open={transferOpen} onCancel={() => setTransferOpen(false)} footer={null}>
        <Form form={transferForm} layout="vertical" onFinish={submitTransfer}>
          <Form.Item label="โอนให้สมาชิก (ค้นหาเบอร์โทร)" name="toMemberId" rules={[{ required: true }]}>
            <Select
              showSearch
              filterOption={false}
              onSearch={searchMembers}
              options={memberOptions.map(m => ({ value: m.id, label: `${m.name} (${m.phone})` }))}
              notFoundContent={null}
            />
          </Form.Item>
          <Form.Item label="จำนวนแต้ม" name="points" rules={[{ required: true }]}>
            <InputNumber style={{ width: '100%' }} min={1} max={member.pointsBalance} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={loading}>โอนแต้ม</Button>
        </Form>
      </Modal>

      <Modal title="แลกของรางวัล" open={redeemOpen} onCancel={() => setRedeemOpen(false)} footer={null}>
        <Form form={redeemForm} layout="vertical" onFinish={submitRedeem}>
          <Form.Item label="ของรางวัล" name="rewardId" rules={[{ required: true }]}>
            <Select options={rewards.map(r => ({ value: r.id, label: `${r.name} (${r.pointsCost} แต้ม)` }))} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={loading}>แลก</Button>
        </Form>
      </Modal>
    </div>
  )
}
```

- [ ] **Step 3: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Manual verification**

```bash
npm run build
```

Expected: `/admin/members/[id]` appears in the route list, build succeeds. Full interactive verification (opening modals, submitting adjust/transfer/redeem) happens in Task 16's end-to-end pass.

- [ ] **Step 5: Commit**

```bash
git add "src/app/admin/members/[id]/page.tsx" "src/app/admin/members/[id]/MemberDetail.tsx"
git commit -m "feat: add member detail page with points ledger and management actions"
```

---

### Task 13: `/admin/rewards` — rewards catalog CRUD page

**Files:**
- Create: `src/app/admin/rewards/page.tsx`
- Create: `src/app/admin/rewards/RewardsTable.tsx`

**Interfaces:**
- Consumes: `GET/POST /api/admin/rewards`, `PATCH/DELETE /api/admin/rewards/[id]` (Task 8)
- Produces: page at `/admin/rewards`

- [ ] **Step 1: Write the server component page**

Create `src/app/admin/rewards/page.tsx`:

```typescript
import { auth } from '@/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { RewardsTable } from './RewardsTable'

export default async function RewardsPage() {
  const session = await auth()
  if (!session) redirect('/login')
  if (!['SUPER_ADMIN', 'SHOP_ADMIN'].includes(session.user.role)) redirect('/admin/members')

  const rootShopId = await getRootShopId(session.user.shopId)
  const rewards = await prisma.reward.findMany({
    where: { rootShopId },
    orderBy: { createdAt: 'asc' },
  })

  return <RewardsTable rewards={rewards} />
}
```

- [ ] **Step 2: Write the client table + create/edit modal component**

Create `src/app/admin/rewards/RewardsTable.tsx`:

```typescript
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  Table, Tag, Button, Typography, Space, Modal, Form,
  Input, InputNumber, Alert, Switch,
} from 'antd'
import { PlusOutlined, EditOutlined } from '@ant-design/icons'

const { Title } = Typography

interface Reward {
  id: string
  name: string
  description: string | null
  pointsCost: number
  stock: number | null
  isActive: boolean
}

export function RewardsTable({ rewards }: { rewards: Reward[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Reward | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [form] = Form.useForm()

  function openCreate() {
    setEditing(null)
    form.resetFields()
    setOpen(true)
  }

  function openEdit(reward: Reward) {
    setEditing(reward)
    form.setFieldsValue({
      name: reward.name, description: reward.description ?? '',
      pointsCost: reward.pointsCost, stock: reward.stock, isActive: reward.isActive,
    })
    setOpen(true)
  }

  async function onFinish(values: { name: string; description?: string; pointsCost: number; stock?: number; isActive?: boolean }) {
    setLoading(true); setError(null)
    try {
      const url = editing ? `/api/admin/rewards/${editing.id}` : '/api/admin/rewards'
      const method = editing ? 'PATCH' : 'POST'
      const res = await fetch(url, {
        method, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error); return }
      setOpen(false); router.refresh()
    } finally { setLoading(false) }
  }

  const columns = [
    { title: 'ชื่อ', dataIndex: 'name', key: 'name' },
    { title: 'แต้มที่ใช้แลก', dataIndex: 'pointsCost', key: 'pointsCost' },
    { title: 'คงเหลือ', dataIndex: 'stock', key: 'stock', render: (s: number | null) => s ?? 'ไม่จำกัด' },
    {
      title: 'สถานะ', dataIndex: 'isActive', key: 'isActive',
      render: (active: boolean) => <Tag color={active ? 'green' : 'default'}>{active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</Tag>,
    },
    {
      title: '', key: 'actions',
      render: (_: unknown, record: Reward) => (
        <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(record)}>แก้ไข</Button>
      ),
    },
  ]

  return (
    <div style={{ padding: '1.5rem 2rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>ของรางวัล</Title>
        <Space>
          <Link href="/admin/members"><Button>สมาชิก</Button></Link>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>เพิ่มของรางวัล</Button>
        </Space>
      </div>
      <Table dataSource={rewards} columns={columns} rowKey="id" pagination={false} />

      <Modal title={editing ? 'แก้ไขของรางวัล' : 'เพิ่มของรางวัล'} open={open} onCancel={() => setOpen(false)} footer={null}>
        {error && <Alert message={error} type="error" style={{ marginBottom: 16 }} />}
        <Form form={form} layout="vertical" onFinish={onFinish}>
          <Form.Item label="ชื่อ" name="name" rules={[{ required: true, message: 'กรุณากรอกชื่อ' }]}>
            <Input />
          </Form.Item>
          <Form.Item label="รายละเอียด" name="description">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item label="แต้มที่ใช้แลก" name="pointsCost" rules={[{ required: true, message: 'กรุณาระบุแต้ม' }]}>
            <InputNumber style={{ width: '100%' }} min={1} />
          </Form.Item>
          <Form.Item label="จำนวนคงเหลือ (เว้นว่าง = ไม่จำกัด)" name="stock">
            <InputNumber style={{ width: '100%' }} min={0} />
          </Form.Item>
          {editing && (
            <Form.Item label="เปิดใช้งาน" name="isActive" valuePropName="checked">
              <Switch />
            </Form.Item>
          )}
          <Button type="primary" htmlType="submit" loading={loading}>บันทึก</Button>
        </Form>
      </Modal>
    </div>
  )
}
```

- [ ] **Step 3: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Manual verification**

```bash
npm run build
```

Expected: `/admin/rewards` appears in the route list, build succeeds.

- [ ] **Step 5: Commit**

```bash
git add src/app/admin/rewards/page.tsx src/app/admin/rewards/RewardsTable.tsx
git commit -m "feat: add rewards catalog management page"
```

---

### Task 14: Nav entry for the membership system

**Files:**
- Modify: `src/app/AppShell.tsx`

**Interfaces:**
- Consumes: existing `ADMIN_ROLES` constant already defined in this file
- Produces: a "สมาชิก" sidebar link visible to `SUPER_ADMIN`/`SHOP_ADMIN`/`LEAD_TECH`, matching the existing "จัดการผู้ใช้" entry style

- [ ] **Step 1: Add the nav item**

In `src/app/AppShell.tsx`, the `navItems` array currently ends with the `SUPER_ROLES`-gated "จัดการผู้ใช้" entry:

```typescript
    ...(SUPER_ROLES.includes(user.role) ? [
      {
        key: '/admin/users',
        icon: <TeamOutlined />,
        label: <Link href="/admin/users">จัดการผู้ใช้</Link>,
      },
    ] : []),
```

Add a new `ADMIN_ROLES`-gated entry right after it (members should be visible to `LEAD_TECH` too, unlike user management which is `SUPER_ROLES`-only):

```typescript
    ...(SUPER_ROLES.includes(user.role) ? [
      {
        key: '/admin/users',
        icon: <TeamOutlined />,
        label: <Link href="/admin/users">จัดการผู้ใช้</Link>,
      },
    ] : []),
    ...(ADMIN_ROLES.includes(user.role) ? [
      {
        key: '/admin/members',
        icon: <IdcardOutlined />,
        label: <Link href="/admin/members">สมาชิก</Link>,
      },
    ] : []),
```

And add `IdcardOutlined` to the existing icon import at the top of the file:

```typescript
import {
  CarOutlined, FileTextOutlined, BarChartOutlined,
  AppstoreOutlined, SwapOutlined, TeamOutlined, MenuFoldOutlined, MenuUnfoldOutlined,
  IdcardOutlined,
} from '@ant-design/icons'
```

- [ ] **Step 2: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Manual verification**

```bash
npm run build
```

Expected: build succeeds (this file has no dedicated route, just confirm no type/lint errors).

- [ ] **Step 4: Commit**

```bash
git add src/app/AppShell.tsx
git commit -m "feat: add membership nav entry to sidebar"
```

---

### Task 15: Dashboard job form — member search and quick-add

**Files:**
- Modify: `src/app/dashboard/page.tsx`

**Interfaces:**
- Consumes: `GET /api/members?search=` and `POST /api/members` (Task 4)
- Produces: the job-intake form's "ลูกค้า/รถ" step gains a member lookup; on submit, `handleSubmit`'s request body includes `memberId` when one is selected

- [ ] **Step 1: Add member search state and handlers**

In `src/app/dashboard/page.tsx`, add to the component's state (near the existing `useState` calls, after `const [parts, setParts] = useState<PartRow[]>([])`):

```typescript
  const [memberId, setMemberId] = useState<string | null>(null)
  const [memberOptions, setMemberOptions] = useState<{ id: string; name: string; phone: string }[]>([])
  const [quickAddOpen, setQuickAddOpen] = useState(false)
```

Add the search function near `updatePart`/`removePart`:

```typescript
  async function searchMembers(phone: string) {
    if (!phone.trim()) { setMemberOptions([]); return }
    const res = await fetch(`/api/members?search=${encodeURIComponent(phone)}`)
    const data = await res.json()
    setMemberOptions(Array.isArray(data) ? data : [])
  }

  function selectMember(id: string) {
    const found = memberOptions.find(m => m.id === id)
    if (found) {
      setMemberId(found.id)
      form.setFieldsValue({ customerName: found.name, phone: found.phone })
    }
  }

  async function quickAddMember(values: { name: string; phone: string }) {
    const res = await fetch('/api/members', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    })
    const data = await res.json()
    if (res.ok) {
      setMemberId(data.id)
      form.setFieldsValue({ customerName: data.name, phone: data.phone })
      setQuickAddOpen(false)
    } else {
      message.error(data.error ?? 'เพิ่มสมาชิกไม่สำเร็จ')
    }
  }
```

- [ ] **Step 2: Add `Modal` and `AutoComplete` to the antd import, and `memberId` to the submit body**

Update the antd import at the top of the file:

```typescript
import {
  Form, Steps, Button, Input, DatePicker, TimePicker,
  InputNumber, Select, Checkbox, Upload, message, Card, Typography, Divider,
  AutoComplete, Modal,
} from 'antd'
```

In `handleSubmit`, add `memberId` to the `body` object, right after `assignedTo: values.assignedTo || null,`:

```typescript
        assignedTo:   values.assignedTo || null,
        memberId:     memberId || undefined,
```

- [ ] **Step 3: Add the member search UI to Step 2 ("ลูกค้า/รถ")**

In the Step 2 block (`<div style={{ display: step === 1 ? 'block' : 'none' }}>`), insert a member lookup right before the existing `customerName` field:

```jsx
            <Form.Item label="ค้นหาสมาชิก (เบอร์โทร)">
              <AutoComplete
                options={memberOptions.map(m => ({ value: m.id, label: `${m.name} (${m.phone})` }))}
                onSearch={searchMembers}
                onSelect={selectMember}
                placeholder="พิมพ์เบอร์โทรเพื่อค้นหา"
                style={{ width: '100%' }}
              />
              <Button type="link" style={{ padding: '4px 0' }} onClick={() => setQuickAddOpen(true)}>
                + เพิ่มสมาชิกใหม่
              </Button>
              {memberId && <div style={{ color: '#16a34a', fontSize: 13 }}>ผูกกับสมาชิกแล้ว ✓</div>}
            </Form.Item>
```

- [ ] **Step 4: Add the quick-add modal at the end of the component, before the final closing tag**

Right before the closing `</div>` of the outermost wrapper `<div style={{ minHeight: ...`, add a sibling `Modal` (i.e., after the `</Card>` and before the final `</div>` that closes the component's return):

```jsx
      <Modal title="เพิ่มสมาชิกใหม่" open={quickAddOpen} onCancel={() => setQuickAddOpen(false)} footer={null}>
        <Form layout="vertical" onFinish={quickAddMember} initialValues={{ name: form.getFieldValue('customerName'), phone: form.getFieldValue('phone') }}>
          <Form.Item label="ชื่อ" name="name" rules={[{ required: true, message: 'กรุณากรอกชื่อ' }]}>
            <Input />
          </Form.Item>
          <Form.Item label="เบอร์โทร" name="phone" rules={[{ required: true, message: 'กรุณากรอกเบอร์โทร' }]}>
            <Input />
          </Form.Item>
          <Button type="primary" htmlType="submit">เพิ่มสมาชิก</Button>
        </Form>
      </Modal>
```

- [ ] **Step 5: Verify with `tsc`**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 6: Manual verification**

```bash
npm run build
```

Expected: build succeeds. Full interactive verification (search-as-you-type, select, quick-add, submit with `memberId`) happens in Task 16.

- [ ] **Step 7: Commit**

```bash
git add src/app/dashboard/page.tsx
git commit -m "feat: add member search and quick-add to job intake form"
```

---

### Task 16: End-to-end verification and cleanup

**Files:** none (verification only)

**Interfaces:** exercises every route/page from Tasks 1-15 together.

- [ ] **Step 1: Full build and typecheck**

```bash
npx tsc --noEmit
set -a && source .env.local && set +a
npm run build
```

Expected: both clean; route list includes `/admin/members`, `/admin/members/[id]`, `/admin/rewards`, `/api/members`, `/api/members/[id]`, `/api/members/[id]/adjust`, `/api/members/[id]/redeem`, `/api/members/transfer`, `/api/admin/rewards`, `/api/admin/rewards/[id]`.

- [ ] **Step 2: Start the dev server with a writable local uploads dir and log in**

Follow the same approach used to verify the profile-page feature: `npx next dev --webpack` (this repo's `next.config.mjs` has a webpack config that conflicts with default Turbopack dev mode), a scratch `UPLOADS_DIR` isn't needed for this feature (no file uploads), and the NextAuth credentials curl flow (`GET /api/auth/csrf` → `POST /api/auth/callback/credentials` with the csrf token, cookie jar, and a locally-reset test password) to obtain an authenticated session cookie.

- [ ] **Step 3: Cross-branch membership visibility check**

Using `docker exec <postgres-container> psql -U ddreport -d ddreport -c 'SELECT id, name, "parentId" FROM "Shop";'`, find or create a branch shop under the same parent as the test account's shop (reuse the existing seeded shop tree; if the test shop has no branches, this step confirms `getRootShopId` returns the shop's own id when it has no parent, which is the common case for this app's existing single-shop test data — the branch case can be smoke-tested by temporarily setting a second shop's `parentId` to the first via `UPDATE "Shop" SET "parentId" = ... WHERE id = ...` and confirming `GET /api/members` from a session on the branch shop returns the member created under the parent, then reverting the `UPDATE`).

- [ ] **Step 4: Full flow smoke test**

Run through: create member → create job with `memberId` → mark delivered/paid → confirm points awarded with correct tier multiplier → adjust points to push into GOLD → transfer some points to a second member → create a reward → redeem it → confirm balance, tier, and stock all update correctly → confirm a `TECH`-role session is forbidden from adjust/transfer/redeem/reward-CRUD but can still search/create members and see `/admin/members` is absent from a `TECH` sidebar (only `SUPER_ADMIN`/`SHOP_ADMIN`/`LEAD_TECH` see it, per Task 14).

- [ ] **Step 5: Clean up test data and stop the server**

Delete any test `Job`/`Member`/`Reward`/`PointTransaction`/`RewardRedemption` rows created purely for this verification pass (or leave clearly-named test members like "ทดสอบ ลูกค้า" if the user prefers to inspect them — ask before deleting anything that isn't obviously your own test data), then:

```bash
pkill -f "next dev"
```

- [ ] **Step 6: Final commit (if any cleanup touched tracked files)**

Only needed if Steps 1-5 required code fixes; if verification passed without changes, there's nothing to commit here.
