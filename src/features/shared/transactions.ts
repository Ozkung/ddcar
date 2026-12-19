import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

export type Transaction = Prisma.TransactionClient

export class BusinessError extends Error {
  constructor(message: string, public readonly status = 422) {
    super(message)
    this.name = 'BusinessError'
  }
}

// Retry the entire operation when PostgreSQL detects competing writes.
export async function runTransaction<T>(operation: (tx: Transaction) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10000,
        timeout: 20000,
      })
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2034' || attempt >= 4) throw error
      await new Promise(resolve => setTimeout(resolve, 10 * (attempt + 1)))
    }
  }
}
