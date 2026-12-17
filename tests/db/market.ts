import { group, type Person } from "./people";
import { execSql } from "./sql";

export const row = (sql: string) => JSON.parse(execSql(`select to_json(t) from (${sql}) t`));
export const rows = (sql: string) => JSON.parse(execSql(`select coalesce(json_agg(t), '[]') from (${sql}) t`));

/** A moment far enough ahead that the real market job never reaches these stocks. */
export const START = "2030-03-01 00:00";
/** START plus some hours, to the minute, as Postgres prints it in UTC. */
export const at = (hours: number) => new Date(Date.parse(`${START}Z`) + Math.round(hours * 60) * 60_000).toISOString().slice(0, 16).replace("T", " ");

/** An exchange on UTC whose prices only move when a test runs the market, starting from START. */
export async function quietGroup(size: number) {
  const g = await group(size);
  execSql(`update public.exchanges set time_zone = 'UTC' where id = '${g.id}'; update public.members set market_step_at = '${START}Z' where exchange_id = '${g.id}'`);
  /** Runs the job every 2 minutes up to a moment, the way the scheduler would. The seed makes the randomness repeatable. */
  const walk = (to: string, { from = START, seed = 0.42 } = {}) =>
    void execSql(`select setseed(${seed}); select count(private.run_market(t, '${g.id}')) from generate_series(timestamptz '${from}Z' + interval '2 minutes', '${to}Z', '2 minutes') t`);
  /** Runs it once, at one moment. */
  const run = (moment: string) => void execSql(`select private.run_market('${moment}Z', '${g.id}')`);
  const state = (p: Person) =>
    row(`select id, market, fundamentals, reference_price, market_price, pool_shares, pool_depth, pool_cash, momentum, volatility, base_volatility,
      to_char(market_step_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as step_at, chips, halted_until from public.members where id = ${g.member(p)}`);
  const set = (p: Person, values: string) => void execSql(`update public.members set ${values} where id = ${g.member(p)}`);
  /** Price history the engine wrote, from START on. */
  const points = (p: Person) => rows(`select at, price, reference, market, pool_shares, reason from public.price_points where stock_id = ${g.member(p)} and at > '${START}Z' order by at, id`);
  const events = (p: Person) => rows(`select * from public.market_events where stock_id = ${g.member(p)} order by created_at`);
  /** No events, to see the ticks alone: trading is only open in the last hour of the day. */
  const quiet = () => void execSql(`update public.exchanges set open_hour = 23, close_hour = 24 where id = '${g.id}'`);
  return { ...g, walk, run, state, set, points, events, quiet };
}

export const logSteps = (prices: number[]) => prices.slice(1).map((p, i) => Math.log(p / prices[i]));
export const spread = (xs: number[]) => Math.sqrt(xs.reduce((sum, x) => sum + x * x, 0) / xs.length);
