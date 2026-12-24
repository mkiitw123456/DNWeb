import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vipId } from "./fixtures/vip-discord.mjs";
import { register } from "../server/domain.js";
import handler from "../server/handler.js";
import { lobbyState } from "../server/lobby-state.js";
import { guildActor } from "../server/postgres.js";
import { guildPanel } from "../server/postgres-raids.js";
import { raidProjection } from "../server/raid-projection.js";
import { readState, transact } from "../server/store.js";

const season = {
  active: "spring",
  profiles: {
    spring: { motion: "soft", particles: false, hub: "moon", centerMotion: "float" },
    lunar: { animateCenter: false, ambient: "lantern" },
  },
};

async function call(type, payload, cookie) {
  const result = {};
  await handler(
    { method: "POST", headers: { cookie }, body: { type, payload } },
    {
      setHeader(key, value) {
        if (key === "Set-Cookie") result.cookie = value.split(";")[0];
      },
      status(code) {
        result.status = code;
        return this;
      },
      json(data) {
        result.data = data;
      },
    },
  );
  return result;
}

test("only admins can save a guild season and all members see it on login and refresh", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "dn-season-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const password = "season-test";
  Object.assign(process.env, {
    LOCAL_DATA_DIR: folder,
    DDSTAR_DATABASE_URL: "",
    FIREBASE_SERVICE_ACCOUNT_JSON: "",
    VERCEL: "",
    INITIAL_ADMIN_PASSWORD: password,
    INITIAL_ADMIN_DISCORD_ID: vipId(0),
    SESSION_SECRET: "season-test",
    DISCORD_GUILD_ID: vipId(0),
    DISCORD_BOT_TOKEN: "test",
  });
  await transact((s) => {
    for (const [username, discordId] of [
      ["vip", vipId(1)],
      ["guest", ""],
    ]) {
      Object.assign(register(s, { username, password }), { discordId, review: "approved" });
    }
  });
  const admin = await call("login", { username: "MrAirWolf", password });
  assert.deepEqual(admin.data.season, { active: "christmas", profiles: {} });
  assert.equal(await readState((s) => Object.hasOwn(s, "season")), false);
  assert.equal((await call("season.save", { settings: season })).status, 401);
  const saved = await call("season.save", { settings: season }, admin.cookie);
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.data.season, season);
  for (const settings of [
    null,
    { active: "unknown", profiles: {} },
    { ...season, profiles: { spring: { motion: "invalid" } } },
    { ...season, profiles: { spring: { particles: "true" } } },
    { ...season, profiles: { unknown: {} } },
    { ...season, extra: true },
  ]) {
    assert.equal((await call("season.save", { settings }, admin.cookie)).status, 400);
  }
  const disabled = { active: "none", profiles: season.profiles };
  const members = [];
  for (const username of ["vip", "guest"]) {
    const { cookie, data } = await call("login", { username, password });
    assert.equal(!!data.raidOnly, username === "guest");
    assert.deepEqual(data.season, season);
    assert.equal((await call("season.save", { settings: disabled }, cookie)).status, 403);
    members.push(cookie);
  }
  assert.deepEqual(await readState((s) => s.season), season);
  assert.equal((await call("season.save", { settings: disabled }, admin.cookie)).status, 200);
  for (const cookie of members)
    assert.deepEqual((await call("state", { lobby: true }, cookie)).data.season, disabled);
});

test("Supabase lobby, cached panels and single raid refreshes carry the guild season", async () => {
  const token = { id: randomUUID(), version: 1 };
  const actor = { ...token, active: true, admin: false };
  const db = {
    query: async (sql) => {
      assert.match(sql, /body->'season'/);
      return { rows: [{ actor: { ...actor, season } }] };
    },
  };
  const lobby = lobbyState(await guildActor(db, token.id, null, true));
  assert.deepEqual(lobby.season, season);
  assert.equal("season" in lobby.me, false);
  assert.equal("season" in lobby.users[0], false);

  for (const page of ["raids", "characters"]) {
    db.query = async (sql, args) => {
      assert.match(sql, /body->'season'/);
      const cached = JSON.parse(args.at(-1)).season;
      const hashes = { season: cached ? "new" : "old", order: "same", owner: "same" };
      const changed = !cached
        ? { order: [], owner: {}, season: null }
        : cached === "old"
          ? { season }
          : {};
      return { rows: [{ actor, hashes, changed }] };
    };
    for (const expected of [{ active: "christmas", profiles: {} }, season, season])
      assert.deepEqual((await guildPanel(db, token, page, true)).panel.season, expected);
  }
  const id = randomUUID();
  db.query = async (sql) => {
    assert.match(sql, /body->'season'/);
    return { rows: [{ ...actor, season, raid: { id, slots: [] } }] };
  };
  assert.deepEqual((await raidProjection(db, token, id, true)).season, season);
});
