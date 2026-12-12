import test from "node:test";
import assert from "node:assert/strict";
import {partyDraft,setupParty,removeParty} from "../server/temporary-parties.js";

test("an undated party permits unlinked members but requires distinct owners and opted-in characters",()=>{
  const s={dungeons:[{id:"d",name:"海龍"}],users:[1,2].map(i=>({id:"u"+i,discordId:"10000000000000000"+i,active:true})),
    characters:[1,2].map(i=>({id:"c"+i,ownerId:"u"+i,raidOptIn:true,name:"角色"+i}))};
  const create=(characters)=>partyDraft(s,{id:"test",dungeonId:"d",characters},"guild");
  assert.deepEqual(create(["c2","c1"]).members.map(m=>m.name),["角色2","角色1"]);
  assert.throws(()=>create(["c1"]));
  assert.throws(()=>create(["c1","c1"]));
  s.characters[1].raidOptIn=false;
  assert.throws(()=>create(["c1","c2"]));
  s.characters[1].raidOptIn=true; s.users[1].discordId="";
  assert.equal(create(["c1","c2"]).members[1].discordId,null);
  s.users[0].discordId="";
  assert.equal(create(["c1","c2"]).members.length,2);
  s.characters[1].ownerId="u1";
  assert.throws(()=>create(["c1","c2"]),/同一成員/);
});
test("creates the channel private from the first request and reuses resources after a failed role grant",async()=>{
  const team={id:"test",guildId:"guild",title:"海龍",roleName:"海龍一車",members:[{name:"坦",discordId:"a"},{name:"隊員",discordId:"b"}]};
  const calls=[];
  team.members.push({name:"未綁定",discordId:null});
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
  assert.ok(!calls.some(x=>x.path.includes("/members/null/")));
  assert.deepEqual(calls.filter(x=>x.method==="PATCH").map(x=>[x.path,x.body.name]),[["/guilds/guild/roles/role","海龍一車"]]);
  const channel=calls.find(x=>x.body?.permission_overwrites);
  assert.equal(channel.body.name,"海龍-海龍一車");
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

test("different characters on one account can join different teams, but concurrent reservations of one character conflict",async t=>{
  const {mkdtemp,rm}=await import("node:fs/promises");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const {transact}=await import("../server/store.js");
  const {temporaryPartyAction}=await import("../server/temporary-parties.js");
  const dir=await mkdtemp(join(tmpdir(),"party-overlap-"));
  const env={INITIAL_ADMIN_PASSWORD:"test-admin",LOCAL_DATA_DIR:dir,DDSTAR_DATABASE_URL:"",FIREBASE_SERVICE_ACCOUNT_JSON:"",DISCORD_GUILD_ID:"guild",DISCORD_BOT_TOKEN:"test",VERCEL:""};
  for(const [key,value] of Object.entries(env)) {
    const previous=process.env[key];process.env[key]=value;
    t.after(()=>{if(previous===undefined) delete process.env[key];else process.env[key]=previous;});
  }
  t.after(()=>rm(dir,{recursive:true,force:true}));
  t.mock.method(globalThis,"fetch",async()=>new Response(null,{status:503}));
  await transact(s=>{
    s.users=[{id:"owner",active:true,discordId:"100000000000000001"}];
    s.characters=["a","b"].map(id=>({id,name:id,raidOptIn:true,ownerId:"owner"}));
    s.dungeons=[{id:"d",name:"副本"}];
    s.raidGuests=["x","y","z"].map(id=>({id,name:id}));
  });
  const requests=[["a","x"],["b","y"],["a","z"]].map((characters,i)=>temporaryPartyAction("temporaryParty.create",
    {id:crypto.randomUUID(),dungeonId:"d",roleName:"小隊"+i,characters},{admin:true}));
  const results=await Promise.allSettled(requests);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,2);
  const failure=results.find(r=>r.status==="rejected");
  assert.equal(failure.reason.status,409);
  assert.match(failure.reason.message,/a 已排在「小隊[02]」/);
});

test("only team members and admins schedule; different characters of the same owner cannot overlap", async()=>{
  const {scheduleTeam}=await import("../server/temporary-parties.js");
  const teams=["a","b"].map(id=>({id,status:"ready",roleName:id,title:"硬核",members:[{ownerId:"user",name:id}]}));
  const input={id:"a",previousStart:0,previousMinutes:60,start:3600000,minutes:60};
  assert.throws(()=>scheduleTeam(teams,input,{id:"other"},0),/本隊/);
  scheduleTeam(teams,input,{id:"user"},0);
  assert.throws(()=>scheduleTeam(teams,{...input,id:"b"},{id:"user"},0),/撞期/);
  scheduleTeam(teams,{...input,id:"b",start:7200000},{admin:true},0);
  assert.throws(()=>scheduleTeam(teams,input,{id:"user"},0),/已被修改/);
  scheduleTeam(teams,{...input,previousStart:3600000,start:0},{id:"user"},0);
  assert.equal(teams[0].start,0);
});
