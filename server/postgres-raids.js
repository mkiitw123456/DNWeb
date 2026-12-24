import { notifyRaids } from "./raid-events.js";
import { validatePlayTimes } from "../shared/play-times.js";
import { normalizeSeasonSettings } from "../shared/season-themes.js";
import { fail } from "./domain.js";
import { audit, raidView, schedulingAction } from "./scheduling.js";
import { claimDeliveries } from "./deliveries.js";
import { periods } from "../shared/scheduling.js";

const actorProjection = `(select jsonb_build_object('id',u->'id','active',u->'active','admin',u->'admin',
  'version',u->'version','username',u->'username') from jsonb_array_elements(body->'users') u
  where u->>'id'=$1 limit 1)`;

function actor(row, token) {
  if (!row) fail("公會資料尚未就緒", 503);
  if (!row.actor?.active || row.actor.version !== token.version) fail("登入已過期，請重新登入", 401);
  return row.actor;
}

export async function savePlayTimes(client, token, days, ownerId = token.id) {
  const error = validatePlayTimes(days);
  if (error) fail(error);
  const {rows} = await client.query(`update documents set body=jsonb_set(body,
    array['users',(select (idx-1)::text from jsonb_array_elements(body->'users') with ordinality as a(u,idx)
      where u->>'id'=$4 limit 1),'playTimes'],$3::jsonb)
    where path='dnweb/state' and exists (select 1 from jsonb_array_elements(body->'users') u
      where u->>'id'=$1 and u->'active'='true'::jsonb and u->>'version'=$2 and ($1=$4 or u->'admin'='true'::jsonb))
      and exists (select 1 from jsonb_array_elements(body->'users') target where target->>'id'=$4) returning 1`,
    [token.id,String(token.version),JSON.stringify(days),ownerId]);
  if (!rows.length && ownerId !== token.id) fail("無權修改或找不到這位成員",403);
  await notifyRaids(client);
  if (ownerId !== token.id) return {memberPlayTimesPatch:{ownerId,playTimes:days}};
  if (!rows.length) fail("登入已過期，請重新登入",401);
  return {profilePatch:{playTimes:days}};
}

export async function linkedGuildUsers(client, token, readOnly = false) {
  const {rows:[row]} = await client.query(`select a.actor,
    (select jsonb_agg(jsonb_build_object('id',u->'id','discordId',u->'discordId','active',true))
     from jsonb_array_elements(body->'users') u where u->'active'='true'::jsonb and u->>'discordId'<>''
       and ((a.actor->'admin'='true'::jsonb and exists (select 1 from jsonb_array_elements(body->'characters') c where c->>'ownerId'=u->>'id' and c->'raidOptIn'='true'::jsonb)) or exists
         (select 1 from jsonb_array_elements(body->'raids') r where r->'slots' @> jsonb_build_array(jsonb_build_object('ownerId',u->'id'))))) as users
    from documents cross join lateral (select ${actorProjection} ${readOnly ? "|| jsonb_build_object('admin',false)" : ""} as actor) a where path='dnweb/state'`, [token.id]);
  actor(row, token);
  return row.users || [];
}

export async function saveRaidSeat(client, token, p, now = Date.now(), restricted = false) {
  // SERIALIZABLE + FOR UPDATE retries the entire seat allocation on a concurrent edit.
  const {rows:[row]} = await client.query(`select ${actorProjection} as actor, r.raid, r.pos-1 as idx,
    (select g from jsonb_array_elements(body->'raidGuests') g where g->>'id'=$3 limit 1) as guest,
    (select jsonb_agg(jsonb_build_object('id',c->'id','gear',c->'gear','ownerId',c->'ownerId',
       'name',c->'name','professionId',c->'professionId')) from jsonb_array_elements(body->'characters') c
       where r.raid->'slots' @> jsonb_build_array(jsonb_build_object('characterId',c->'id'))) as seated,
    (select jsonb_agg(jsonb_build_object('id',u->'id','active',u->'active','username',u->'username'))
       from jsonb_array_elements(body->'users') u where r.raid->'slots' @> jsonb_build_array(jsonb_build_object('ownerId',u->'id'))) as members,
    ch.person, (select jsonb_build_object('id',u->'id','active',u->'active','username',u->'username')
      from jsonb_array_elements(body->'users') u where u->>'id'=ch.person->>'ownerId' limit 1) as owner,
    (select d from jsonb_array_elements(body->'dungeons') d where d->>'id'=r.raid->>'dungeonId' limit 1) as dungeon,
    (select jsonb_agg(jsonb_build_object('id',q->'id','startsAt',q->'startsAt','dungeonId',q->'dungeonId',
       'dungeonName',q->'dungeonName','slots',jsonb_build_array(jsonb_build_object('characterId',$3::text))))
      from jsonb_array_elements(body->'raids') q where q->>'id'<>$2 and q->>'settledAt' is null
      and q->>'dungeonId'=r.raid->>'dungeonId' and q->'slots' @> jsonb_build_array(jsonb_build_object('characterId',$3::text))) as reservations,
    (select jsonb_agg(e - 'message') from jsonb_array_elements(body->'deliveries') e
      where e->>'raidId'=$2 and e->>'status' in ('pending','sending')) as notices,
    body->'discordWebhooks'->>'log' as log, body->'discordWebhooks'->>'important' as important
    from documents left join lateral (select raid,pos from jsonb_array_elements(body->'raids')
      with ordinality as a(raid,pos) where raid->>'id'=$2 limit 1) r on true
    left join lateral (select jsonb_build_object('id',c->'id','ownerId',c->'ownerId','name',c->'name',
      'raidOptIn',c->'raidOptIn','professionId',c->'professionId','gear',c->'gear','note',c->'note','week',c->'week','runs',c->'runs') as person from jsonb_array_elements(body->'characters') c
      where c->>'id'=$3 limit 1) ch on true where path='dnweb/state' for update of documents`, [token.id,p.id,p.characterId]);
  const user = actor(row,token);
  if (restricted) user.admin = false;
  if (row.person && row.person.week !== periods(now).week) {
    row.person.week = periods(now).week;
    row.person.runs = {};
  }
  const raid = row.raid;
  const state = {raids: raid ? [raid,...(row.reservations || [])] : [], users:[...(row.members || []),...(row.owner ? [row.owner] : [])],
    raidGuests:row.guest ? [row.guest] : [], dungeons:row.dungeon ? [row.dungeon] : [], characters:[...(row.person ? [row.person] : []),...(row.seated || [])],
    deliveries:row.notices || [], discordWebhooks:{log:row.log,important:row.important}};
  schedulingAction(state,user,"raid.seat",p,now);
  state.deliveries = [];
  audit(state,user,"raid.seat",p,now);
  const jobs = claimDeliveries(state,state.deliveries.map(e=>e.id));
  const meta = {revision:raid.revision,updatedAt:raid.updatedAt,notification:raid.notification};
  if (raid.declines) meta.declines = raid.declines;
  await client.query(`update documents set body=jsonb_set(
    jsonb_set(body,array['raids',$1::text], jsonb_set(body #> array['raids',$1::text],array['slots',$2::text],$3::jsonb) || $4::jsonb),
    '{deliveries}',(select jsonb_agg(e order by i) from (
      select e,i,count(*) over () as n from jsonb_array_elements(coalesce(body->'deliveries','[]'::jsonb) || $5::jsonb)
      with ordinality as outbox(e,i)) events where i>n-30 or
      (e->>'status' in ('pending','sending') and (e->>'createdAt')::bigint>$6)))
    where path='dnweb/state'`, [String(row.idx),String(p.index),JSON.stringify(raid.slots[p.index]),JSON.stringify(meta),
    JSON.stringify(state.deliveries),now-86400000]);
  await notifyRaids(client,raid.id);
  if (p.selfService === true) return {user,jobs,state:{raidPatch:raidView(state,raid,user.admin)}};
  return {user,jobs,state:{seatPatch:{id:raid.id,index:p.index,slot:raidView(state,raid,user.admin).slots[p.index],...meta}}};
}

// Per-instance, bounded snapshots. PostgreSQL selects the actor on every poll.
const panels = new Map();
// The shell already has the rest of the website. Project only the active panel on subsequent reads.
export async function guildPanel(client, token, page, readOnly = false, ownerId = token.id) {
  if (!["characters","raids"].includes(page)) fail("未知分頁");
  const fields = page === "characters" ? `
    (select jsonb_build_object('playTimes',u->'playTimes') from jsonb_array_elements(body->'users') u where u->>'id'=$2) as owner,
    body->'quantityTypes' as quantities,
    (select jsonb_agg(c - 'hp' - 'attack' - 'fatigue' - 'day') from jsonb_array_elements(body->'characters') c
       where c->>'ownerId'=$2) as characters` : `
    case when a.actor->'admin'='true'::jsonb then body->'raidGuests' end as guests,
    body->'raids' as raids, case when a.actor->'admin'='true'::jsonb then body->'raidTemplates' end as templates,
    (select jsonb_agg(jsonb_build_object('id',u->'id','active',u->'active','username',u->'username',
        'nickname',u->'nickname','playTimes',case when a.actor->'admin'='true'::jsonb then u->'playTimes' end,'discordId',case when a.actor->'admin'='true'::jsonb then u->'discordId' end))
      from jsonb_array_elements(body->'users') u where a.actor->'admin'='true'::jsonb or exists (
        select 1 from jsonb_array_elements(body->'raids') r where r->'slots' @> jsonb_build_array(jsonb_build_object('ownerId',u->'id')))) as users,
    (select jsonb_agg(jsonb_build_object('id',c->'id','ownerId',c->'ownerId','name',c->'name','gear',c->'gear',
        'note',case when a.actor->'admin'='true'::jsonb then c->'note' end, 'raidOptIn',c->'raidOptIn','professionId',c->'professionId','runs',c->'runs','week',c->'week'))
       from jsonb_array_elements(body->'characters') c where a.actor->'admin'='true'::jsonb or c->>'ownerId'=$1 or exists (
         select 1 from jsonb_array_elements(body->'raids') r where r->'slots' @> jsonb_build_array(jsonb_build_object('characterId',c->'id')))) as characters`;
  const key=JSON.stringify([token.id,token.version,page,readOnly,ownerId]);
  const cached=panels.get(key);
  const previous=cached && cached.until>Date.now() ? cached : null;
  const params=page==="characters"?[token.id,ownerId]:[token.id];
  const known="$"+(params.length+1)+"::jsonb";
  const {rows:[snapshot]} = await client.query(`with projection as materialized (
    select a.actor, body->'professions' as professions,body->'dungeons' as dungeons,body->'season' as season,
    ${fields} from documents cross join lateral (select ${actorProjection} ${readOnly ? "|| jsonb_build_object('admin',false)" : ""} as actor) a where path='dnweb/state'
    ), parts as (
      select k as name,v as item from projection p,
        jsonb_each(to_jsonb(p)-'actor'-'raids') as f(k,v)
      union all
      select 'raid:' || (raid->>'id'), raid from projection p,
        jsonb_array_elements(coalesce(nullif(to_jsonb(p)->'raids','null'::jsonb),'[]'::jsonb)) r(raid)
      union all
      select 'order', coalesce(jsonb_agg(raid->>'id' order by ord),'[]'::jsonb) from projection p,
        jsonb_array_elements(coalesce(nullif(to_jsonb(p)->'raids','null'::jsonb),'[]'::jsonb))
        with ordinality r(raid,ord)
    ), signatures as materialized (select name,item,md5(item::text) as hash from parts)
    select actor, (select jsonb_object_agg(name,hash) from signatures) as hashes,
      (select jsonb_object_agg(name,item) from signatures where hash is distinct from (${known} ->> name)) as changed
    from projection`, [...params,JSON.stringify(previous?.hashes || {})]);
  const user = actor(snapshot,token);
  const row={}, hashes=snapshot.hashes || {};
  for (const name of Object.keys(hashes)) {
    row[name]=Object.hasOwn(snapshot.changed || {},name) ? snapshot.changed[name] : previous.row[name];
  }
  if (panels.size>=48) panels.delete(panels.keys().next().value);
  panels.set(key,{hashes,row,until:Date.now()+300000});
  const raids=row.order.map(id=>row["raid:"+id]);
  if (page === "characters") {
    if (ownerId !== user.id && !user.admin) fail("僅管理員可查看其他成員",403);
    if (!row.owner) fail("找不到這位成員",404);
  }
  const week = periods().week;
  const characters = (row.characters || []).map(c => c.week === week ? c : {...c,week,runs:{}});
  const panel = {professions:row.professions || [],dungeons:row.dungeons || [],season:normalizeSeasonSettings(row.season)};
  if (page === "characters") Object.assign(panel,{characters,quantityTypes:row.quantities || []});
  else {
    const users = row.users || [];
    const active = new Set(users.filter(u=>u.active).map(u=>u.id));
    Object.assign(panel,{raidGuests:row.guests || [], raids:raids.map(r=>raidView({characters,users},r,user.admin)),
      selfRoster:characters.filter(c=>c.ownerId===user.id),
      otherRoster:user.admin ? characters.filter(c=>c.raidOptIn !== true && active.has(c.ownerId)) : [],
      roster:user.admin ? characters.filter(c=>c.raidOptIn === true && active.has(c.ownerId)) : [],
      raidUsers:user.admin ? users.filter(u=>active.has(u.id)) : [], raidTemplates:row.templates || []});
  }
  return {memberId:user.id,admin:!!user.admin,panel, ...(page === "characters" ? {profilePatch:{playTimes:row.owner.playTimes}} : {})};
}
