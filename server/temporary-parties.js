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

export function partyDraft(s,{id,dungeonId,characters,roleName},guildId) {
  const dungeon = s.dungeons.find(d => d.id === dungeonId);
  if (!dungeon || !Array.isArray(characters) || characters.length < 2 || characters.length > 8)
    fail("請選副本、一位坦與一至七位隊員");
  if (roleName !== undefined && (typeof roleName !== "string" || !roleName.trim() || roleName.trim().length>100 || /^臨時團-[a-f0-9-]{36}$/i.test(roleName.trim()))) fail("請輸入 1 至 100 字的身分組名稱，避開系統保留名稱");
  if (new Set(characters).size !== characters.length) fail("同一角色每團限選一次");
  const recipients = new Set(), owners = new Set();
  const members = characters.map(characterId => {
    const guest=s.raidGuests?.find(g=>g.id===characterId);
    if (guest) return {characterId,name:guest.name,professionId:guest.professionId || "",guest:true};
    const c = s.characters.find(c => c.id === characterId && c.raidOptIn === true);
    const owner = c && s.users.find(u => u.id === c.ownerId && u.active);
    if (!owner) fail("角色未開啟公會安排或帳號已停用");
    const discordId = /^\d{17,20}$/.test(owner.discordId || "") ? owner.discordId : null;
    if (owners.has(owner.id) || (discordId && recipients.has(discordId))) fail("同一成員每團限選一個角色");
    owners.add(owner.id);
    if (discordId) recipients.add(discordId);
    return {characterId,ownerId:owner.id,name:c.name,professionId:c.professionId || "",discordId};
  });
  return {id,dungeonId,title:dungeon.name,roleName:roleName?.trim() || "",members,guildId,createdAt:Date.now(),status:"pending"};
}

const view = t => ({id:t.id,title:t.title,status:t.status,error:t.error,roleName:t.roleName || "臨時團-"+t.id,
  professions:t.members.map(m=>m.professionId || ""),characterIds:t.members.map(m=>m.characterId),
  unlinked:t.members.map(m=>!m.guest && !m.discordId),
  guests:t.members.map(m=>m.guest===true),members:t.members.map(m=>m.name),url:t.channelId && "https://discord.com/channels/"+t.guildId+"/"+t.channelId});
async function discord(route,method="GET",body) {
  const r = await fetch("https://discord.com/api/v10"+route,{method,redirect:"error",
    signal:AbortSignal.timeout(6000),headers:{Authorization:"Bot "+process.env.DISCORD_BOT_TOKEN,"Content-Type":"application/json"},
    ...(body && {body:JSON.stringify(body)})});
  if (method==="DELETE" && r.status===404) {
    const details=await r.json().catch(()=>({}));
    if ([10003,10011].includes(details.code)) return null;
  }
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
  if (team.roleName && !team.roleNamed) {
    await request(guild+"/roles/"+team.roleId,"PATCH",{name:team.roleName});
    await save({roleNamed:true});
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
    const suffix=Array.from((team.roleName || name).replace(/\s+/g,"-")).slice(0,98).join("");
    const prefix=Array.from(team.title.trim().replace(/\s+/g,"-")).slice(0,99-Array.from(suffix).length).join("");
    channel ||= await request(guild+"/channels","POST",{type:0,name:prefix+"-"+suffix,topic,permission_overwrites:permissions});
    await save({channelId:channel.id});
    team.channelId=channel.id;
  }
  const failures=[];
  for (const m of team.members) {
    if (m.guest || !m.discordId) continue;
    try {await request(guild+"/members/"+m.discordId+"/roles/"+team.roleId,"PUT");}
    catch(e) {failures.push(m.name+"："+e.message);}
  }
  if (failures.length) throw Error(failures.join("；"));
}

export async function removeParty(team,request=discord) {
  const guild="/guilds/"+team.guildId;
  // A previous create may have reached Discord just before its ID was saved.
  const channelId=team.channelId || (await request(guild+"/channels")).find(c=>c.type===0 && c.topic==="DDStar 臨時組隊 "+team.id)?.id;
  const roleId=team.roleId || (await request(guild+"/roles")).find(r=>!r.managed && r.permissions==="0" && r.name==="臨時團-"+team.id)?.id;
  if(channelId) await request("/channels/"+channelId,"DELETE");
  if(roleId) await request(guild+"/roles/"+roleId,"DELETE");
}

async function loadDraft(payload,guild) {
  if (!usePostgres()) return readState(s=>partyDraft(s,payload,guild));
  if (!Array.isArray(payload.characters) || payload.characters.length>8 ||
      !payload.characters.every(id=>typeof id==="string" && id.length<=80)) fail("角色名單不符");
  return pgTransaction(async c=>{
    const {rows:[row]}=await c.query(`select
      (select jsonb_agg(jsonb_build_object('id',d->'id','name',d->'name')) from jsonb_array_elements(body->'dungeons') d where d->>'id'=$1) as dungeons,
      picked.characters,
      (select jsonb_agg(g) from jsonb_array_elements(body->'raidGuests') g where g->>'id'=any($2::text[])) as guests,
      (select jsonb_agg(jsonb_build_object('id',u->'id','active',u->'active','discordId',u->'discordId'))
       from jsonb_array_elements(body->'users') u where u->>'id'=any(picked.owners)) as users
      from documents cross join lateral (select array_agg(ch->>'ownerId') as owners,
        jsonb_agg(jsonb_build_object('id',ch->'id','name',ch->'name','professionId',ch->'professionId','ownerId',ch->'ownerId','raidOptIn',ch->'raidOptIn')) as characters
        from jsonb_array_elements(body->'characters') ch where ch->>'id'=any($2::text[])) picked
      where path='dnweb/state'`,[payload.dungeonId,payload.characters]);
    return partyDraft({raidGuests:row?.guests || [],dungeons:row?.dungeons || [],characters:row?.characters || [],users:row?.users || []},payload,guild);
  });
}

export function scheduleTeam(teams,p,viewer,now=Date.now()) {
  const team=teams.find(t=>t.id===p.id && t.status==="ready");
  if (!team) fail("找不到已建立的小隊",404);
  if (!viewer.admin && !team.members.some(m=>m.ownerId===viewer.id)) fail("只有本隊成員可以安排時間",403);
  if ((team.start || 0)!==p.previousStart || (team.minutes || 60)!==p.previousMinutes) fail("隊伍時間已被修改，請確認最新時間",409);
  if (!Number.isSafeInteger(p.start) || (p.start!==0 && (p.start<now || p.start>now+366*86400000)) ||
      ![30,60,90,120,180].includes(p.minutes)) fail("請選未來的時間與有效時長");
  const owners=new Set(team.members.map(m=>m.ownerId || m.characterId));
  for (const other of teams) {
    if (!p.start || other.id===team.id || other.status!=="ready" || !other.start ||
        other.start>=p.start+p.minutes*60000 || other.start+(other.minutes || 60)*60000<=p.start) continue;
    const shared=other.members.filter(m=>owners.has(m.ownerId || m.characterId));
    if (shared.length) fail("撞期："+other.title+"-"+other.roleName+" 的 "+shared.map(m=>m.name).join("、")+" 已有出團",409);
  }
  team.start=p.start; team.minutes=p.minutes;
}

export async function temporaryPartyAction(type,p,viewer) {
  if (type==="temporaryParty.schedule.state" || type==="temporaryParty.schedule") {
    const result=await (type.endsWith(".state") ? parties() : parties(teams=>{
      scheduleTeam(teams,p,viewer);
      return teams;
    }));
    return {teams:result.filter(t=>t.status==="ready").map(t=>({
      id:t.id,title:t.title,roleName:t.roleName, start:t.start || 0, minutes:t.minutes || 60,
      mine:t.members.some(m=>m.ownerId===viewer.id),
      editable:viewer.admin || t.members.some(m=>m.ownerId===viewer.id),
      names:t.members.map(m=>({name:m.name,mine:m.ownerId===viewer.id}))
    }))};
  }
  if (!viewer.admin) fail("僅管理員可編排小隊",403);
  if (type==="temporaryParty.state") return {teams:(await parties()).map(view).reverse()};
  if (!["temporaryParty.create","temporaryParty.retry","temporaryParty.delete"].includes(type) || !/^[a-f0-9-]{36}$/i.test(p.id || "")) fail("小隊資料不符");
  const guild=process.env.DISCORD_GUILD_ID;
  if (!guild || !process.env.DISCORD_BOT_TOKEN) fail("缺少 Discord Bot 設定");
  const deleting=type==="temporaryParty.delete";
  const draft=type==="temporaryParty.create" ? await loadDraft(p,guild) : null;
  const attempt=randomUUID();
  const team=await parties(teams=>{
    let t=teams.find(t=>t.id===p.id);
    if (!t) {
      if (deleting) return null;
      if (!draft) fail("找不到小隊",404);
      for (const existing of teams) {
        const conflict=draft.members.find(m=>existing.members.some(other=>
          other.characterId===m.characterId));
        if (conflict) fail(conflict.name+" 已排在「"+(existing.roleName || existing.title)+"」",409);
      }
      t=draft; teams.push(t);
    }
    if (!deleting && t.status==="deleting") fail("請重試刪除小隊",409);
    if (!deleting && t.status==="ready") return {...t};
    if (t.lease>Date.now()) fail("小隊建立中，請稍後查看",409);
    Object.assign(t,{attempt,lease:Date.now()+120000,status:deleting?"deleting":"pending",error:""});
    return {...t};
  });
  const save=patch=>parties(teams=>{
    const t=teams.find(t=>t.id===team.id);
    if (t.attempt!==attempt) fail("小隊正在由其他操作更新",409);
    Object.assign(t,patch);
  });
  if (deleting && team) {
    try {
      await removeParty(team);
      await parties(teams=>{
        const i=teams.findIndex(t=>t.id===team.id && t.attempt===attempt);
        if(i>=0) teams.splice(i,1);
      });
    } catch(e){await save({status:"deleting",lease:0,error:e.message});}
  } else if (team && team.status!=="ready") {
    try {await setupParty(team,save); await save({status:"ready",lease:0});}
    catch(e){await save({status:"failed",error:e.message,lease:0});}
  }
  return {teams:(await parties()).map(view).reverse()};
}
