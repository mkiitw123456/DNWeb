import test from "node:test";
import assert from "node:assert/strict";
import { saveCharacterFields } from "../server/postgres-character.js";
import { periods } from "../shared/scheduling.js";

test("ID-only profession projections allow admin and member saves after Kali migration", async () => {
  const now=Date.now();
  for (const job of ["dancer","screamer","priest"]) {
    for (const admin of [true,false]) {
      const actor={id:admin?"admin":"owner",version:1,active:true,admin,username:"tester"};
      const person={id:"c",ownerId:"owner",name:"hero",professionId:job,week:periods(now).week,runs:{},quantities:{}};
      const client={async query(sql, args) {
        if (sql.includes("for update")) {
          assert.match(sql,/kaliProfessionsAdded/);
          return {rows:[{actor,owner:{id:"owner",active:true},person:structuredClone(person),idx:0,
            profession:{id:job},ready:true}]};
        }
        assert.match(sql,/update documents/);
        Object.assign(person,JSON.parse(args[1]));
      }};
      await saveCharacterFields(client,actor,"character.quickSave",
        {id:"c",details:{raidOptIn:true,note:"hello"}},{now});
      await saveCharacterFields(client,actor,"character.gear",{id:"c",gear:{weapon:"S"}},{now});
      await saveCharacterFields(client,actor,"character.save",{id:"c",name:"renamed",professionId:job},{now});
      assert.equal(person.raidOptIn,true);
      assert.equal(person.note,"hello");
      assert.equal(person.gear.weapon,"S");
      assert.equal(person.name,"renamed");
      assert.equal(person.professionId,job);
    }
  }
});

test("guilds still missing a migration fall back to the full state path",async()=>{
  const actor={id:"owner",active:true,version:1};
  const client={query:async()=>({rows:[{actor,ready:false}]})};
  assert.equal(await saveCharacterFields(client,actor,"character.quickSave",{id:"c",details:{raidOptIn:true}}),null);
});
