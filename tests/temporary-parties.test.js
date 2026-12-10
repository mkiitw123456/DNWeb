import test from "node:test";
import assert from "node:assert/strict";
import {partyDraft,setupParty,removeParty} from "../server/temporary-parties.js";

test("an undated party requires a tank, distinct linked members and opted-in characters",()=>{
  const s={dungeons:[{id:"d",name:"海龍"}],users:[1,2].map(i=>({id:"u"+i,discordId:"10000000000000000"+i,active:true})),
    characters:[1,2].map(i=>({id:"c"+i,ownerId:"u"+i,raidOptIn:true,name:"角色"+i}))};
  const create=(characters)=>partyDraft(s,{id:"test",dungeonId:"d",characters},"guild");
  assert.deepEqual(create(["c2","c1"]).members.map(m=>m.name),["角色2","角色1"]);
  assert.throws(()=>create(["c1"]));
  assert.throws(()=>create(["c1","c1"]));
  s.characters[1].raidOptIn=false;
  assert.throws(()=>create(["c1","c2"]));
  s.characters[1].raidOptIn=true; s.users[1].discordId="";
  assert.throws(()=>create(["c1","c2"]));
});
test("creates the channel private from the first request and reuses resources after a failed role grant",async()=>{
  const team={id:"test",guildId:"guild",title:"海龍",roleName:"海龍一車",members:[{name:"坦",discordId:"a"},{name:"隊員",discordId:"b"}]};
  const calls=[];
  let missing=true;
  async function request(path,method="GET",body){
    calls.push({path,method,body});
    if(path==="/users/@me") return {id:"bot"};
    if(method==="GET")return [];
    if(method==="POST")return {id:path.endsWith("roles")?"role":"channel"};
    if(path.includes("/members/b/") && missing) throw Error("成員不在伺服器");
  }
  const save=async patch=>Object.assign(team,patch);
  await assert.rejects(setupParty(team,save,request),/隊員/);
  missing=false;
  await setupParty(team,save,request);
  assert.equal(calls.filter(x=>x.method==="POST").length,2);
  assert.deepEqual(calls.filter(x=>x.method==="PATCH").map(x=>[x.path,x.body.name]),[["/guilds/guild/roles/role","海龍一車"]]);
  const channel=calls.find(x=>x.body?.permission_overwrites);
  assert.ok(channel.body.permission_overwrites.some(p=>p.id==="guild" && p.deny==="1024"));
  assert.ok(channel.body.permission_overwrites.some(p=>p.id==="role" && (Number(p.allow)&3072)===3072));
});

test("deletion targets the team's stored IDs even when role names match",async()=>{
  const calls=[];
  await removeParty({guildId:"guild",channelId:"channel-a",roleId:"role-a",roleName:"同名小隊"},
    async(path,method)=>calls.push([path,method]));
  assert.deepEqual(calls,[["/channels/channel-a","DELETE"],["/guilds/guild/roles/role-a","DELETE"]]);
});

test("scheduled guests can occupy seats without a Discord role grant",async()=>{
  const guest={id:"g",name:"臨時坦",professionId:"paladin"};
  const state={raidGuests:[guest],dungeons:[{id:"d",name:"海龍"}],characters:[{id:"c",ownerId:"u",raidOptIn:true,name:"會員"}],users:[{id:"u",active:true,discordId:"100000000000000001"}]};
  const payload={id:"test",dungeonId:"d",characters:["g","c"]};
  const team=partyDraft(state,payload,"guild");
  assert.equal(team.members[0].guest,true);
  assert.equal(team.members[0].professionId,"paladin");
  assert.throws(()=>partyDraft(state,{...payload,characters:["g","g"]},"guild"));
  const grants=[];
  await setupParty({...team,roleId:"r",channelId:"ch"},async()=>{},async path=>grants.push(path));
  assert.deepEqual(grants,["/guilds/guild/members/100000000000000001/roles/r"]);
});
