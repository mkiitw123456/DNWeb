import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { raffleAction } from "../server/raffle.js";

test("raffle opens empty, follows weekly sync and freezes only the live draw", async t => {
  const folder = await mkdtemp(join(tmpdir(), "ddstar-raffle-"));
  t.after(() => rm(folder, {recursive:true,force:true}));
  delete process.env.DDSTAR_DATABASE_URL;
  delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  process.env.LOCAL_DATA_DIR = folder;
  const users = ["a","b","c"].map(id => ({id,username:id,discordId:id,active:true,review:"approved"}));
  const admin = {id:"admin",admin:true};
  await writeFile(join(folder,"state.json"),JSON.stringify({users}));
  let now = Date.parse("2026-12-14T10:00:00+08:00");
  let event;
  const run = async (action,params={},actor=admin) =>
    event = await raffleAction("raffle."+action,{id:event?.id,...params},actor,now);
  async function sync(times) {
    const path=join(folder,"activities.json");
    const state=JSON.parse(await readFile(path,"utf8"));
    state.voice_tracking={weeklySyncedAt:now,weekly:{"2026-12-13":times,"2026-12-06":{c:80000000}}};
    await writeFile(path,JSON.stringify(state));
  }
  await run("open");
  assert.equal(event.players.length,0);
  await run("add",{name:"first"});
  await run("add",{name:"second"});
  await assert.rejects(run("spin",{prize:"first"}),/尚無符合資格/);
  await sync({a:72000001,b:72000000});
  now+=61000;
  await run("state");
  assert.deepEqual(event.players.map(p=>p.id),["a"]);
  await run("enter",{value:5},users[0]);
  await sync({a:74000000,b:73000000});
  await run("spin",{prize:"first"});
  assert.equal(event.entries.length,1);
  assert.equal(event.players.length,2);
  await sync({a:75000000,b:74000000,c:73000000});
  now+=65000;
  await run("state");
  assert.equal(event.players.length,2);
  const winner=event.winner.id;
  await run("next");
  now+=61000;
  await run("state");
  assert.equal(event.players.length,2);
  assert.ok(event.players.some(m=>m.id==="c"));
  assert.ok(!event.players.some(m=>m.id===winner));
  await run("close");
  await run("open",{previous:true});
  assert.deepEqual(event.players.map(p=>p.id),["c"]);
});
