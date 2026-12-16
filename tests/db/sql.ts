import { execFileSync } from "node:child_process";

/** Runs SQL in the local database as its owner, so it can reach the private schema. */
export function execSql(sql: string) {
  return execFileSync("docker", ["exec", "supabase_db_Friend-Exchange", "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-tAc", sql], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
