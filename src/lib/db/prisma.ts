import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

/** For transactions with a lot to write. Prisma allows 5 seconds by default, which a busy SQLite file could use up waiting its turn. */
export const PATIENT = { maxWait: 10_000, timeout: 15_000 };
