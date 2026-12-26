import { PrismaClient } from "@prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"
import { Pool } from "pg"
import { attachDatabasePool } from "@vercel/functions"

const prismaClientSingleton = (): PrismaClient => {
  const connectionString = process.env.DATABASE_URL
  
  if (!connectionString) {
    // If during build, don't crash, just log and return a Recursive Proxy
    // This allows nested property access like prisma.tenant.findUnique() to NOT fail with a TypeError 
    // until the actual execution is attempted.
    if (process.env.NODE_ENV === 'production' || process.env.NEXT_PHASE === 'phase-production-build') {
      console.warn("⚠️ [Prisma] DATABASE_URL missing during build. Routes must be marked dynamic if they use DB.")
      
      const createRecursiveProxy = (path: string = ""): unknown => {
        return new Proxy(() => {}, {
          get: (target, prop) => {
            if (prop === 'then') return undefined;
            if (typeof prop === 'symbol') return (target as unknown as Record<symbol, unknown>)[prop];
            return createRecursiveProxy(path ? `${path}.${String(prop)}` : String(prop));
          },
          apply: () => {
            throw new Error(`❌ [Prisma] DATABASE_URL missing. Action attempted on 'prisma.${path}()' during build or runtime.`);
          }
        });
      };

      // Typed as PrismaClient so database calls are type-checked everywhere
      return createRecursiveProxy() as PrismaClient;
    }
    
    console.error("❌ [Prisma] DATABASE_URL is missing in environment variables.")
    throw new Error("Misconfigured database connection. Please check your .env files.")
  }
  
  // Each serverless instance keeps a few connections, not pg's default 10, so many instances at
  // once don't use up the Supabase pooler. PG_POOL_MAX overrides it (the tests use 1).
  const pool = new Pool({
    connectionString,
    max: Number(process.env.PG_POOL_MAX || 5),
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000,
  })
  // Vercel freezes idle instances, which stops the idle timer: without this their connections stay
  // open and a burst of visitors uses up the pooler (EMAXCONN, 2026-12-27). Does nothing off Vercel.
  attachDatabasePool(pool)
  const adapter = new PrismaPg(pool)
  
  return new PrismaClient({ adapter })
}


declare global {
  var prisma: undefined | ReturnType<typeof prismaClientSingleton>
}

export const prisma = globalThis.prisma ?? prismaClientSingleton()

if (process.env.NODE_ENV !== "production") globalThis.prisma = prisma
