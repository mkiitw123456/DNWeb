import { createHash, randomUUID } from "node:crypto";
import { activityTransaction } from "./activity-store.js";
import { fail } from "./domain.js";
import { readState } from "./store.js";
import { taipeiDay } from "../shared/scheduling.js";

const channel = "1560425720419713165";
const endpoint = "https://discord.com/api/v10/channels/" + channel + "/messages";
const linked = u => u?.active && /^\d{17,20}$/.test(u.discordId);
const clean = s => s.replace(/[\r\n]/g," ").replace(/[\\*_`~|<>@]/g,"\\$&");

export async function sponsorFor(userId) {
  const user = await readState(s => s.users.find(u => u.id === userId));
  if (!linked(user)) fail("請選擇已綁定 Discord 的贊助者");
  return {id:user.id, name:user.nickname || user.username};
}

export function results(event) {
  return event.spin ? [...event.history,{
    prize:event.prizes[0], sponsor:event.sponsors?.[0] || null,
    id:event.spin.winner.id, name:event.spin.winner.name,
  }] : event.history;
}

export function announcements(rows, users, date, roundId) {
  const members = new Map(users.map(u => [u.id,u]));
  const header = "## 🎉 DDStar｜" + date + " 公會抽獎結果\n謝謝大家來同樂，也謝謝每一位贊助獎品的夥伴 💙\n\n**獎品 ｜ 贊助者 → 得獎者**";
  const footer = "\n\n📩 請得獎者主動私訊同一列左側的贊助者，提供角色 ID 並約好領獎時間。\n恭喜各位得獎者，我們下次抽獎見！";
  const pages = [];
  let content = header, ids = new Set();
  function finish() {
    pages.push({content:content+footer,allowed_mentions:{parse:[],users:[...ids]},
      nonce:createHash("sha256").update(roundId+"/"+pages.length).digest("hex").slice(0,24), enforce_nonce:true});
    content=header;
    ids=new Set();
  }
  for (const row of rows) {
    const donor=members.get(row.sponsor?.id), winner=members.get(row.id);
    const mentions=[];
    const tag=(u,name)=>{
      if (!linked(u)) return clean(name);
      mentions.push(u.discordId);
      return "<@"+u.discordId+">";
    };
    const line="\n**"+clean(row.prize)+"** ｜ "+tag(donor,row.sponsor?.name || "公會管理員")+" → "+tag(winner,row.name);
    if (content.length+line.length+footer.length>2000 || ids.size>98) finish();
    content+=line;
    for (const id of mentions) ids.add(id);
  }
  finish();
  return pages;
}

// Claim the round before contacting Discord. Persist each receipt independently,
// so retrying a later page never resends earlier pages.
export async function settleRaffle(p, viewer, now, send=fetch) {
  const token=process.env.DISCORD_BOT_TOKEN, guild=process.env.DISCORD_GUILD_ID;
  if (!viewer.admin) fail("限管理員操作",403);
  if (!token || guild!=="1552490009414737950") fail("請確認公會與 Discord Bot 設定",503);
  const tx=fn=>activityTransaction(fn,{authenticatedUser:viewer});
  const attempt=randomUUID();
  const claim=await tx(async db=>{
    const event=await db.get("raffle");
    if (!event?.active || event.id!==p.id) fail("活動已更新或已結算",409);
    if (event.spin && now<event.spin.end) fail("正在開獎",409);
    if (event.prizes.length>(event.spin?1:0)) fail("還有未抽出的獎項",409);
    if (!results(event).length) fail("目前沒有得獎紀錄");
    if (event.delivery?.status==="sending" && now-event.delivery.at<90000) fail("公告正在傳送",409);
    event.delivery ??= {date:taipeiDay(now), receipts:[]};
    Object.assign(event.delivery,{attempt,at:now,status:"sending"});
    event.revision=randomUUID();
    db.set("raffle",event);
    return event;
  });
  const update=async (fn)=>tx(async db=>{
    const e=await db.get("raffle");
    if (!e?.active || e.id!==p.id || e.delivery?.attempt!==attempt) fail("結算狀態已變更",409);
    fn(e,db);
    e.revision=randomUUID();
    db.set("raffle",e);
  });
  try {
    const rows=results(claim);
    let pages=claim.delivery.pages;
    if (!pages) {
      pages=await readState(s=>announcements(rows,s.users,claim.delivery.date,claim.id));
      await update(e=>{e.delivery.pages=pages;});
    }
    let last;
    for (const page of pages.slice(claim.delivery.receipts.length)) {
      const response=await send(endpoint,{method:"POST",headers:{
        Authorization:"Bot "+token,"Content-Type":"application/json"},
        body:JSON.stringify(page),signal:AbortSignal.timeout(8000),redirect:"error"});
      if (!response.ok) throw Error("Discord rejected request");
      last=(await response.json()).id;
      if (!last) throw Error("Missing receipt");
      await update(e=>e.delivery.receipts.push(last));
    }
    await update((e,db)=>{
      e.history=rows;
      e.spin=null;
      e.prizes=[];
      e.sponsors=[];
      e.active=false;
      e.delivery.status="sent";
      delete e.delivery.pages;
      last=e.delivery.receipts.at(-1);
      e.announcement="https://discord.com/channels/"+guild+"/"+channel+"/"+last;
      db.set("raffle_result_"+e.id,{week:e.week,history:rows,announcement:e.announcement,settledAt:now});
    });
    return {active:false,now,announcement:"https://discord.com/channels/"+guild+"/"+channel+"/"+last};
  } catch {
    await update(e=>{e.delivery.status="failed";});
    fail("尚未確認公告送達，得獎名單已保留。請先查看特別公告，再決定是否重試。",502);
  }
}
