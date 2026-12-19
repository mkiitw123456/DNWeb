import test from "node:test";
import assert from "node:assert/strict";
import { memberSchedules } from "../src/memberSchedule.js";
const users=[{id:"a",username:"Alpha",nickname:"狼",active:true},{id:"b",username:"Beta",nickname:"狼",active:true}];
const roster=[{ownerId:"a",name:"Archer"},{ownerId:"guest",guest:true,name:"來賓"}];
const raids=["Tank","Healer"].map((name,i)=>({id:i,slots:[null,{ownerId:"a",name}, {ownerId:"guest",name:"來賓",guest:true}]}));
const search=q=>memberSchedules({users,roster,raids},q);
test("partial match by account or any character includes all seats of just that owner",()=>{
  for(const query of ["  LPH ","ank","ARCH"]) {
    const people=search(query);
    assert.equal(people.length,1);
    assert.deepEqual(people[0].bookings.map(b=>b.character),["Tank","Healer"]);
  }
  assert.deepEqual(search("狼").map(p=>p.bookings.length),[2,0]);
  assert.deepEqual(search("missing"),[]);
});
test("guests keep their own schedule",()=>{
  assert.equal(search("來賓")[0].guest,true);
  assert.equal(search("來賓")[0].bookings.length,2);
});
