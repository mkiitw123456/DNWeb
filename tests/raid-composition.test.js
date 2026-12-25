import test from "node:test";
import assert from "node:assert/strict";
import { action, initialState, reset } from "../server/domain.js";
import { saveRaidSeat } from "../server/postgres-raids.js";
import { raidComposition, raidDungeons, raidRoleChangeError } from "../shared/scheduling.js";

const now = Date.parse("2026-12-30T19:00+08:00");
process.env.INITIAL_ADMIN_PASSWORD = "raid-composition-tests";

function setup() {
  const s = initialState(), admin = s.users[0];
  const jobs = ["paladin", "mercenary", "priest", "hunter", "hunter", "hunter", "hunter", "hunter",
    "swordsman", "mercenary", "priest", "priest", "paladin"];
  for (const [i, professionId] of jobs.entries()) {
    s.users.push({id:"u"+i, username:"member"+i, active:true});
    s.characters.push({id:"c"+i, name:"hero"+i, ownerId:"u"+i, professionId, raidOptIn:true});
  }
  reset(s,now);
  const save = (indices, edit = false) => action(s,admin,"raid.save",{
    ...(edit ? {id:s.raids[0].id,revision:s.raids[0].revision} : {}),
    dungeonId:s.dungeons[0].id, startsAt:new Date(now+3600000).toISOString(),
    slots:Array.from({length:8},(_,i) => indices[i] == null ? null : "c"+indices[i]),
  },now);
  function seat(index, characterId) {
    const raid = s.raids[0];
    action(s,admin,"raid.seat",{id:raid.id,revision:raid.revision,index,characterId},now);
  }
  function join(i) {
    const raid = s.raids[0];
    action(s,s.users[i+1],"raid.seat",{id:raid.id,revision:1,index:0,characterId:"c"+i,
      dungeonId:raid.dungeonId,startsAt:raid.startsAt,selfService:true},now);
  }
  return {s,save,seat,join};
}

test("hardcore is the preferred nest without mutating global order or dropping alternatives", () => {
  const a={name:"天啟"}, b={name:"海龍硬核"}, c={name:"硬核"};
  const original = [a,b,c];
  assert.deepEqual(raidDungeons(original),[c,a,b]);
  assert.deepEqual(original,[a,b,c]);
  assert.deepEqual(raidDungeons([a,b]),[b,a]);
  assert.deepEqual(raidDungeons([a]),[a]);
  assert.deepEqual(raidDungeons([]),[]);
});

test("only the last seat requires a healer, tank and warrior are recommendations", () => {
  const {s,save,join} = setup();
  save([]);
  for (const i of [3,4,5,6,7,0,12]) join(i);
  assert.throws(()=>join(1), /祭司/);
  join(2);
  assert.deepEqual(raidComposition(s.raids[0].slots),{missing:["傭兵或劍聖"],error:""});
  save([2,10,11,3,4,5,6,7],true);
  assert.equal(raidComposition(s.raids[0].slots).error,"");
});

test("no upper limits on paladins, warriors or priests", () => {
  const {s,save,join,seat} = setup();
  save([0,1,2]);
  for (const i of [8,10,12,9,11]) join(i);
  seat(5,"c3");
  save([0,1,2,8,10,12,9,11],true);
  assert.deepEqual(raidComposition(s.raids[0].slots),{missing:[],error:""});
});

test("a saved team, a manual swap and profession changes cannot eliminate the last required seat", () => {
  const {s,save,seat} = setup();
  assert.throws(()=>save([0,1,8,3,4,5,6,7]),/祭司/);
  save([0,1,2,3,4,5,6,7]);
  assert.throws(()=>seat(2,"c8"),/祭司/);
  assert.throws(()=>save([0,1,8,3,4,5,6,7],true),/祭司/);
  const change = () => action(s,s.users[3],"character.save",{id:"c2",name:"hero2",professionId:"hunter"},now);
  assert.throws(change,/祭司/);
  assert.equal(s.characters[2].professionId,"priest");
  s.raids[0].settledAt = now;
  change();
  assert.equal(s.characters[2].professionId,"hunter");
});

test("guest roles use the same limits and a legacy team can be repaired through removals", () => {
  const {s,save,seat}=setup();
  save([0,1,3,4,5,6,7]);
  s.raidGuests=[{id:"g",name:"Guest",professionId:""},{id:"g2",name:"Guest2",professionId:"priest"}];
  assert.throws(()=>seat(7,"g"),/祭司/);
  seat(7,"g2");
  const slots=s.raids[0].slots;
  assert.equal(raidRoleChangeError(slots,1,{professionId:"hunter"}),"");
  s.characters[3].professionId = "paladin";
  s.characters[4].professionId = "paladin";
  seat(7,null);
  save([0,1,3,4,5,6],true);
  seat(2,null);
  seat(3,null);
  seat(2,"c2");
  assert.deepEqual(raidComposition(s.raids[0].slots),{missing:[],error:""});
});

test("partial PostgreSQL save uses the current roster on lock, protecting the healer seat before write",async()=>{
  const {s,save}=setup();
  save([0,1,3,4,5,6,7]);
  const raid=s.raids[0], actor=s.users[13];
  let queries=0;
  const client={query:async sql=>{
    assert.match(sql,/for update of documents/i);
    queries++;
    return {rows:[{actor,raid,person:s.characters[12],owner:actor,dungeon:s.dungeons[0],
      seated:s.characters,members:s.users}]};
  }};
  await assert.rejects(saveRaidSeat(client,{id:actor.id,version:actor.version},{
    selfService:true,id:raid.id,index:0,characterId:"c12",revision:0,
    startsAt:raid.startsAt,dungeonId:raid.dungeonId,
  },now),/祭司/);
  assert.equal(queries,1);
  assert.equal(raid.slots.filter(Boolean).length,7);
});
