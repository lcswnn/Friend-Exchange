import { execFileSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

type Local = { API_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY: string };

const avatar = {
  head: "afro",
  face: "smile",
  facialHair: "none",
  accessories: "none",
  skinColor: "ae5d29",
  clothingColor: "78e185",
  headContrastColor: "2c1b18",
};

let local: Local;
let admin: SupabaseClient;
let n = 0;

const options = { auth: { persistSession: false, autoRefreshToken: false } };

/** A ticker no other test run has used. */
function freshTicker() {
  return Array.from({ length: 5 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join("");
}

async function person({ verified = true } = {}) {
  const email = `db-${Date.now()}-${n++}@example.com`;
  const password = "long-enough";
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  const client = createClient(local.API_URL, local.PUBLISHABLE_KEY, options);
  const login = await client.auth.signInWithPassword({ email, password });
  if (login.error) throw login.error;
  if (!verified) execSql(`update auth.users set email_confirmed_at = null where id = '${made.data.user.id}'`);
  return { client, id: made.data.user.id };
}

function execSql(sql: string) {
  return execFileSync("docker", ["exec", "supabase_db_Friend-Exchange", "psql", "-U", "postgres", "-tAc", sql], {
    encoding: "utf8",
  }).trim();
}

async function claim(client: SupabaseClient, over: Partial<{ name: string; ticker: string; avatar: unknown }> = {}) {
  const { data, error } = await client.rpc("claim_account", {
    p_name: over.name ?? "Jake",
    p_ticker: over.ticker ?? freshTicker(),
    p_avatar: over.avatar === undefined ? avatar : over.avatar,
  });
  if (error) throw error;
  return data as string;
}

beforeAll(() => {
  const out = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  local = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
  admin = createClient(local.API_URL, local.SECRET_KEY, options);
});

describe("claim_account", () => {
  it("creates the account, trimming the name and capitalizing the ticker", async () => {
    const { client, id } = await person();
    const ticker = freshTicker();
    expect(await claim(client, { name: "  Jake   B ", ticker: ticker.toLowerCase() })).toBe("ok");
    const { data } = await client.from("accounts").select("id, display_name, ticker, avatar, banned").single();
    expect(data).toEqual({ id, display_name: "Jake B", ticker, avatar, banned: false });
  });

  it("refuses a ticker someone already has, in any case", async () => {
    const ticker = freshTicker();
    expect(await claim((await person()).client, { ticker })).toBe("ok");
    expect(await claim((await person()).client, { ticker: ticker.toLowerCase() })).toBe("taken");
  });

  it("gives a ticker to exactly one of 8 people claiming it at once", async () => {
    const ticker = freshTicker();
    const people = await Promise.all(Array.from({ length: 8 }, () => person()));
    const results = await Promise.all(people.map((p) => claim(p.client, { ticker })));
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
    expect(results.filter((r) => r === "taken")).toHaveLength(7);
  });

  it("allows one account per person", async () => {
    const { client } = await person();
    expect(await claim(client)).toBe("ok");
    expect(await claim(client)).toBe("already_claimed");
  });

  it("requires a verified email", async () => {
    const { client } = await person({ verified: false });
    expect(await claim(client)).toBe("not_verified");
  });

  it.each(["A", "TOOLONG", "AB1", "A B", "", "ÉCLAT"])("rejects the ticker %j", async (ticker) => {
    expect(await claim((await person()).client, { ticker })).toBe("invalid_ticker");
  });

  it.each(["", "   ", "x".repeat(31), "​​", "Jake‮eno"])("rejects the name %j", async (name) => {
    expect(await claim((await person()).client, { name })).toBe("invalid_name");
  });

  it.each([
    ["a list", []],
    ["null", null],
    ["a missing part", { head: "afro" }],
    ["an unknown part", { ...avatar, extra: "x" }],
    ["markup in a value", { ...avatar, skinColor: '"/><script>' }],
    ["a nested value", { ...avatar, head: { a: 1 } }],
  ])("rejects an avatar that is %s", async (_, bad) => {
    expect(await claim((await person()).client, { avatar: bad })).toBe("invalid_avatar");
  });

  it("blocks listed words in tickers and disguised in names", async () => {
    execSql("insert into private.blocked_words values ('zzbadword', 'anywhere'), ('zqx', 'word'), ('zqxj', 'ticker') on conflict do nothing");
    const { client } = await person();
    expect(await claim(client, { ticker: "ZQX" })).toBe("blocked_ticker");
    expect(await claim(client, { ticker: "ZQXJ" })).toBe("blocked_ticker");
    for (const name of ["zzbadword", "ZZ B4DW0RD", "zz.bád.word", "xXzzbadwordXx", "Mr Zqx"]) {
      expect(await claim(client, { name }), name).toBe("blocked_name");
    }
    expect(await claim(client, { name: "Zqxanne Zqxj" })).toBe("ok");
  });

  it("lets ordinary names through the real list", async () => {
    for (const name of ["Spicy Tycoon", "Raccoon Pakistan", "Dick Van Dyke", "José Núñez", "李小龙", "Kim 👩‍🚀"]) {
      expect(await claim((await person()).client, { name }), name).toBe("ok");
    }
  });
});

describe("ticker_status", () => {
  it("says available, taken, invalid, or blocked", async () => {
    const { client } = await person();
    const status = async (p_ticker: string) => (await client.rpc("ticker_status", { p_ticker })).data;
    const ticker = freshTicker();
    expect(await status(ticker)).toBe("available");
    await claim(client, { ticker });
    expect(await status(ticker.toLowerCase())).toBe("taken");
    expect(await status("A1")).toBe("invalid");
    execSql("insert into private.blocked_words values ('zqx', 'word') on conflict do nothing");
    expect(await status("ZQX")).toBe("blocked");
  });
});

describe("change_ticker", () => {
  const change = async (client: SupabaseClient, p_ticker: string) => {
    const { data, error } = await client.rpc("change_ticker", { p_ticker });
    if (error) throw error;
    return data as string;
  };
  const daysAgo = (id: string, days: number) => execSql(`update public.accounts set ticker_changed_at = now() - interval '${days} days' where id = '${id}'`);
  async function listed() {
    const p = await person();
    const ticker = freshTicker();
    await claim(p.client, { ticker });
    return { ...p, ticker };
  }

  it("changes it once, then not again for 30 days", async () => {
    const { client, id } = await listed();
    const [second, third] = [freshTicker(), freshTicker()];
    expect(await change(client, second.toLowerCase())).toBe("ok");
    const { data } = await client.from("accounts").select("ticker, avatar").single();
    expect(data).toEqual({ ticker: second, avatar });
    expect(await change(client, third)).toBe("too_soon");
    daysAgo(id, 29);
    expect(await change(client, third)).toBe("too_soon");
    daysAgo(id, 30);
    expect(await change(client, third)).toBe("ok");
  });

  it("lets only one of 5 changes sent at once through", async () => {
    const { client } = await listed();
    const results = await Promise.all(Array.from({ length: 5 }, () => change(client, freshTicker())));
    expect(results.toSorted()).toEqual(["ok", "too_soon", "too_soon", "too_soon", "too_soon"]);
  });

  it("holds the old ticker for 30 days, then lets it go", async () => {
    const a = await listed();
    const b = await listed();
    const c = await person();
    await change(a.client, freshTicker());
    expect((await b.client.rpc("ticker_status", { p_ticker: a.ticker })).data).toBe("taken");
    expect(await change(b.client, a.ticker)).toBe("taken");
    expect(await claim(c.client, { ticker: a.ticker })).toBe("taken");
    execSql(`update private.ticker_reservations set held_until = now() where ticker = '${a.ticker}'`);
    expect(await change(b.client, a.ticker)).toBe("ok");
  });

  it("holds it when the owner changes a ticker by hand, and lets the person have it back", async () => {
    const a = await listed();
    execSql(`update public.accounts set ticker = '${freshTicker()}' where id = '${a.id}'`);
    expect(await claim((await person()).client, { ticker: a.ticker })).toBe("taken");
    expect(await change(a.client, a.ticker)).toBe("ok");
  });

  it("refuses bad, blocked, taken, and unchanged tickers without using up the change", async () => {
    execSql("insert into private.blocked_words values ('zqx', 'word') on conflict do nothing");
    const { client, ticker } = await listed();
    const other = await listed();
    expect(await change(client, "A1")).toBe("invalid_ticker");
    expect(await change(client, "ZQX")).toBe("blocked_ticker");
    expect(await change(client, other.ticker)).toBe("taken");
    expect(await change(client, ticker)).toBe("same");
    expect(await change(client, freshTicker())).toBe("ok");
  });

  it("needs a finished account that isn't banned", async () => {
    expect(await change((await person()).client, freshTicker())).toBe("no_account");
    const { client, id } = await listed();
    execSql(`update public.accounts set banned = true where id = '${id}'`);
    expect(await change(client, freshTicker())).toBe("no_account");
  });
});

describe("update_avatar", () => {
  it("saves a new avatar for you only", async () => {
    const [a, b] = [await person(), await person()];
    await claim(a.client);
    await claim(b.client);
    const next = { ...avatar, head: "bun" };
    expect((await a.client.rpc("update_avatar", { p_avatar: next })).data).toBe("ok");
    expect((await a.client.from("accounts").select("avatar").single()).data).toEqual({ avatar: next });
    expect((await b.client.from("accounts").select("avatar").single()).data).toEqual({ avatar });
  });

  it("refuses a broken one", async () => {
    const { client } = await person();
    await claim(client);
    expect((await client.rpc("update_avatar", { p_avatar: { ...avatar, skinColor: '"/><script>' } })).data).toBe("invalid_avatar");
    expect((await client.rpc("update_avatar", { p_avatar: null })).data).toBe("invalid_avatar");
  });
});

describe("who can touch what", () => {
  it("gives signed-out visitors nothing", async () => {
    const anon = createClient(local.API_URL, local.PUBLISHABLE_KEY, options);
    expect((await anon.from("accounts").select()).error).not.toBeNull();
    expect((await anon.rpc("ticker_status", { p_ticker: "JAKE" })).error).not.toBeNull();
    expect((await anon.rpc("claim_account", { p_name: "a", p_ticker: "JAKE", p_avatar: avatar })).error).not.toBeNull();
    expect((await anon.rpc("change_ticker", { p_ticker: "JAKE" })).error).not.toBeNull();
    expect((await anon.rpc("update_avatar", { p_avatar: avatar })).error).not.toBeNull();
  });

  it("shows people only their own row and lets them write nothing directly", async () => {
    const a = await person();
    const b = await person();
    await claim(a.client);
    await claim(b.client);
    const seen = await a.client.from("accounts").select("id");
    expect(seen.data).toEqual([{ id: a.id }]);

    const c = await person();
    const row = { id: c.id, display_name: "C", ticker: freshTicker(), avatar };
    expect((await c.client.from("accounts").insert(row)).error).not.toBeNull();
    expect((await a.client.from("accounts").update({ ticker: "HACK" }).eq("id", a.id)).error).not.toBeNull();
    expect((await a.client.from("accounts").delete().eq("id", a.id)).error).not.toBeNull();
  });

  it("keeps the blocklist and held tickers private", async () => {
    const { client } = await person();
    expect((await client.schema("private").from("blocked_words").select()).error).not.toBeNull();
    expect((await client.schema("private").from("ticker_reservations").select()).error).not.toBeNull();
  });
});
