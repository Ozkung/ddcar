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
