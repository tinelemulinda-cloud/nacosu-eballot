// One small query helper. Uses the DATABASE_URL that Vercel adds when you connect a Postgres database.
import { SCHEMA, VERSION } from "./schema.js";
let run = null;

export function setDb(fn) { run = fn; } // used by the tests

async function connect() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw Object.assign(new Error("No database is connected. Add one under Storage in Vercel, then redeploy."), { status: 503 });
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10000 });
  pool.on("error", (e) => console.error("database connection lost", e.message));
  return async (sql, params) => (await (params ? pool.query(sql, params) : pool.query(sql))).rows;
}

let ready = null;
async function upgrade() {
  const v = await run("select to_regclass('eb_version') t").then((r) => (r[0].t ? run("select v from eb_version") : []));
  if (!v[0] || v[0].v < VERSION) await run("select pg_advisory_xact_lock(7077);" + SCHEMA); // one implicit transaction
}
export async function q(sql, params) {
  if (!run) run = await connect();
  ready ||= upgrade().catch((e) => { ready = null; throw e; });
  await ready;
  return run(sql, params);
}
export const one = async (sql, params) => (await q(sql, params))[0] || null;
