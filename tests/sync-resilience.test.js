import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { action, initialState, reset } from "../server/domain.js";
import { lobbyState } from "../server/lobby-state.js";
import { resetRunPreview } from "../server/scheduling.js";
import { raidProjection } from "../server/raid-projection.js";

const before = Date.parse("2026-12-26T08:59+08:00");
process.env.INITIAL_ADMIN_PASSWORD = "local-sync-tests-only";

function setup() {
  const s = initialState(), u = s.users[0];
  const d = s.dungeons[0];
  d.max = 2;
  action(s,u,"character.save",{name:"Test",professionId:"paladin"},before);
  const c = s.characters[0];
  const guard = {week:c.week,used:0,reset:0};
  const save = (at, check=guard, count=1) => action(s,u,"character.quickSave",{
    id:c.id, runs:{[d.id]:count}, runGuards:{[d.id]:check}, details:{note:"ok"}
  },at);
  return {s,u,d,c,save};
}

test("a stale Saturday draft requires confirmation with the new week and cannot overwrite other fields",()=>{
  const {s,d,c,save} = setup();
  const next = before+120000;
  reset(s,next);
  const expected = {week:c.week,used:0,reset:0};
  assert.throws(()=>save(next),e=>{
    assert.equal(e.status,409);
    assert.deepEqual(e.runConflict,{key:d.id,actual:expected});
    return true;
  });
  assert.equal(c.runs[d.id] ?? 0,0);
  assert.notEqual(c.note,"ok");
  const result = save(next,expected);
  assert.equal(result.runs[d.id],1);
  assert.equal(result.note,"ok");
});

test("an admin reset invalidates a pending draft even when both usage counts are zero",()=>{
  const {s,u,d,c,save} = setup();
  const at = before+1;
  action(s,u,"dungeon.resetRuns",{id:d.id,stamp:resetRunPreview(s,d.id,at).stamp},at);
  assert.throws(()=>save(at+1),e=>e.runConflict.actual.reset===at);
  assert.equal(c.runs[d.id] ?? 0,0);
  assert.equal(save(at+2,{week:c.week,used:0,reset:at},"complete").runs[d.id],2);
});

test("an unchanged retry is idempotent but cannot replace an intervening run count",()=>{
  const {d,c,save} = setup();
  save(before);
  assert.equal(save(before+1).runs[d.id],1);
  assert.throws(()=>save(before+2,undefined,2),e=>e.status===409 && e.runConflict.actual.used===1);
  assert.throws(()=>save(before+3,null,2),e=>e.status===409);
  assert.equal(c.runs[d.id],1);
});

test("compact lobby carries only the signed-in member and no scheduling or credential data",()=>{
  const shell = lobbyState({id:"a",username:"member",version:1,active:true,review:"approved",
    password:"private",directory:[{id:"other"}],lobbyReady:true,maintenanceAt:123});
  assert.equal(shell.compact,true);
  assert.equal(shell.me.id,"a");
  assert.deepEqual(shell.users.map(u=>u.id),["a"]);
  assert.deepEqual(shell.raids,[]);
  assert.deepEqual(shell.characters,[]);
  for (const key of ["password","version","directory","lobbyReady","maintenanceAt"]) {
    assert.equal(key in shell.me,false);
    assert.equal(key in shell.users[0],false);
  }
});

test("one-party updates respect membership, preview receipts and private character notes",async()=>{
  const id=randomUUID(),token={id:"admin",version:1};
  const row={active:true,admin:true,version:1,raid:{id,revision:3,
    slots:[{ownerId:"a",characterId:"hero"}],previewReport:{revision:3,members:["a"]}},
    users:[{id:"a",active:true}],characters:[{id:"hero",ownerId:"a",note:"private"}]};
  const db={query:async(_sql,params)=>({rows:params[1]===id?[row]:[]})};
  const admin=await raidProjection(db,token,id,false);
  assert.equal(admin.raidPatch.slots[0].note,"private");
  assert.deepEqual(admin.raidPatch.previewReport.members,["a"]);
  const limited=await raidProjection(db,token,id,true);
  assert.equal(limited.raidPatch.slots[0].note,undefined);
  assert.equal(limited.raidPatch.previewReport,undefined);
  assert.equal(await raidProjection(db,token,randomUUID(),false),null);
  await assert.rejects(raidProjection(db,{...token,version:2},id,false),e=>e.status===401);
});
