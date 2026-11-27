import postgres from "postgres";

/**
 * Server-only Postgres client. RALLY talks to Supabase Postgres directly via
 * DATABASE_URL (use the Supabase connection pooler URL on Vercel). This keeps
 * every calculation server-side and lets the same code run against a local
 * Postgres during development and tests.
 */
type Sql = ReturnType<typeof postgres>;

const g = globalThis as unknown as { __rallySql?: Sql };

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not set. Add your Supabase Postgres connection string to .env.local (see README → Supabase setup).");
    this.name = "DatabaseNotConfiguredError";
  }
}

export function getSql(): Sql {
  if (g.__rallySql) return g.__rallySql;
  const url = process.env.DATABASE_URL;
  if (!url) throw new DatabaseNotConfiguredError();
  const local = /localhost|127\.0\.0\.1|\/var\/run|host=\//.test(url);
  g.__rallySql = postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    connect_timeout: 15,
    ssl: local || process.env.DATABASE_SSL === "disable" ? false : "require",
    prepare: false,
    onnotice: () => {},
  });
  return g.__rallySql;
}

export const isDbConfigured = () => Boolean(process.env.DATABASE_URL);
