import {randomUUID} from "node:crypto";
import {fail} from "./domain.js";
import {readState, transact} from "./store.js";
import {getDoc, pgTransaction, putDoc, usePostgres} from "./postgres.js";

const path = "dnweb/temporary-parties";
async function parties(update) {
  if (usePostgres()) return pgTransaction(async c => {
    if (update) await c.query("select pg_advisory_xact_lock(hashtext($1))",[path]);
    const store = await getDoc(c,path) || {teams:[]};
    if (!update) return store.teams;
    const result = update(store.teams);
    await putDoc(c,path,store);
    return result;
  });
  if (!update) return readState(s => s.temporaryParties || []);
  return transact(s => update(s.temporaryParties ||= []));
}

export function partyDraft(s,{id,dungeonId,characters},guildId) {
  const dungeon = s.dungeons.find(d => d.id === dungeonId);
  if (!dungeon || !Array.isArray(characters) || characters.length < 2 || characters.length > 8)
    fail("請選副本、一位坦與一至七位隊員");
  const recipients = new Set();
  const members = characters.map(characterId => {
    const c = s.characters.find(c => c.id === characterId && c.raidOptIn === true);
    const owner = c && s.users.find(u => u.id === c.ownerId && u.active);
    if (!owner) fail("角色未開啟公會安排或帳號已停用");
    if (!/^\d{17,20}$/.test(owner.discordId || "")) fail(c.name+" 尚未綁定 Discord");
    if (recipients.has(owner.discordId)) fail("同一成員每團限選一個角色");
    recipients.add(owner.discordId);
    return {characterId,name:c.name,discordId:owner.discordId};
  });
  return {id,dungeonId,title:dungeon.name,members,guildId,createdAt:Date.now(),status:"pending"};
}

const view = t => ({id:t.id,title:t.title,status:t.status,error:t.error,
  members:t.members.map(m=>m.name),url:t.channelId && "https://discord.com/channels/"+t.guildId+"/"+t.channelId});
async function discord(route,method="GET",body) {
  const r = await fetch("https://discord.com/api/v10"+route,{method,redirect:"error",
    signal:AbortSignal.timeout(6000),headers:{Authorization:"Bot "+process.env.DISCORD_BOT_TOKEN,"Content-Type":"application/json"},
    ...(body && {body:JSON.stringify(body)})});
  if (!r.ok) throw Error(r.status===429 ? "Discord 忙碌中，請稍後重試" : "Discord 操作失敗（"+r.status+"），請檢查權限或成員是否仍在伺服器");
  return r.status===204 ? null : r.json();
}

export async function setupParty(team,save,request=discord) {
  const guild="/guilds/"+team.guildId, name="臨時團-"+team.id;
  if (!team.roleId) {
    const roles=await request(guild+"/roles");
    let role=roles.find(r=>r.name===name);
    if (role && (role.managed || role.permissions!=="0")) throw Error("同名身分組權限不符，請管理員檢查");
    role ||= await request(guild+"/roles","POST",{name,permissions:"0",mentionable:false});
    await save({roleId:role.id});
    team.roleId=role.id;
  }
  if (!team.channelId) {
    const topic="DDStar 臨時組隊 "+team.id;
    const channels=await request(guild+"/channels");
    let channel=channels.find(c=>c.type===0 && c.topic===topic);
    const bot=await request("/users/@me");
    const permissions=[{id:bot.id,type:1,allow:"68608",deny:"0"},{id:team.guildId,type:0,deny:"1024",allow:"0"},
      {id:team.roleId,type:0,allow:"68608",deny:"0"}];
    if (channel && !permissions.every(p=>channel.permission_overwrites?.some(x=>x.id===p.id && x.deny===p.deny && x.allow===p.allow)))
      throw Error("頻道權限與小隊設定不符，請管理員檢查");
    channel ||= await request(guild+"/channels","POST",{type:0,name:team.title+"-"+team.members[0].name,topic,permission_overwrites:permissions});
    await save({channelId:channel.id});
    team.channelId=channel.id;
  }
  const failures=[];
  for (const m of team.members) {
    try {await request(guild+"/members/"+m.discordId+"/roles/"+team.roleId,"PUT");}
    catch(e) {failures.push(m.name+"："+e.message);}
  }
  if (failures.length) throw Error(failures.join("；"));
}

async function loadDraft(payload,guild) {
  if (!usePostgres()) return readState(s=>partyDraft(s,payload,guild));
  if (!Array.isArray(payload.characters) || payload.characters.length>8 ||
      !payload.characters.every(id=>typeof id==="string" && id.length<=80)) fail("角色名單不符");
  return pgTransaction(async c=>{
    const {rows:[row]}=await c.query(`select
      (select jsonb_agg(jsonb_build_object('id',d->'id','name',d->'name')) from jsonb_array_elements(body->'dungeons') d where d->>'id'=$1) as dungeons,
      picked.characters,
      (select jsonb_agg(jsonb_build_object('id',u->'id','active',u->'active','discordId',u->'discordId'))
       from jsonb_array_elements(body->'users') u where u->>'id'=any(picked.owners)) as users
      from documents cross join lateral (select array_agg(ch->>'ownerId') as owners,
        jsonb_agg(jsonb_build_object('id',ch->'id','name',ch->'name','ownerId',ch->'ownerId','raidOptIn',ch->'raidOptIn')) as characters
        from jsonb_array_elements(body->'characters') ch where ch->>'id'=any($2::text[])) picked
      where path='dnweb/state'`,[payload.dungeonId,payload.characters]);
    return partyDraft({dungeons:row?.dungeons || [],characters:row?.characters || [],users:row?.users || []},payload,guild);
  });
}

export async function temporaryPartyAction(type,p,viewer) {
  if (!viewer.admin) fail("僅管理員可編排小隊",403);
  if (type==="temporaryParty.state") return {teams:(await parties()).map(view).reverse()};
  if (!["temporaryParty.create","temporaryParty.retry"].includes(type) || !/^[a-f0-9-]{36}$/i.test(p.id || "")) fail("小隊資料不符");
  const guild=process.env.DISCORD_GUILD_ID;
  if (!guild || !process.env.DISCORD_BOT_TOKEN) fail("缺少 Discord Bot 設定");
  const draft=type==="temporaryParty.create" ? await loadDraft(p,guild) : null;
  const attempt=randomUUID();
  const team=await parties(teams=>{
    let t=teams.find(t=>t.id===p.id);
    if (!t) {
      if (!draft) fail("找不到小隊",404);
      t=draft; teams.push(t);
    }
    if (t.status==="ready") return {...t};
    if (t.lease>Date.now()) fail("小隊建立中，請稍後查看",409);
    Object.assign(t,{attempt,lease:Date.now()+120000,status:"pending",error:""});
    return {...t};
  });
  const save=patch=>parties(teams=>{
    const t=teams.find(t=>t.id===team.id);
    if (t.attempt!==attempt) fail("小隊正在由其他操作更新",409);
    Object.assign(t,patch);
  });
  if (team.status!=="ready") {
    try {await setupParty(team,save); await save({status:"ready",lease:0});}
    catch(e){await save({status:"failed",error:e.message,lease:0});}
  }
  return {teams:(await parties()).map(view).reverse()};
}
