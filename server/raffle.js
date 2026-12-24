import { settleRaffle, sponsorFor } from "./raffle-announcement.js";
import {voiceWeek,voiceTotals} from "./voice-week.js";
import { randomBytes, randomUUID, randomInt, createHash } from "node:crypto";
import { activityTransaction } from "./activity-store.js";
import { fail, reviewStatus } from "./domain.js";
import { readState } from "./store.js";
import { drawInput, outcome } from "../shared/raffle.js";

const hash = (x) => createHash("sha256").update(x).digest("hex");
function resetRound(event) {
  event.id = randomUUID();
  event.entries ??= [];
  // Keep each player's submitted number, but draw an independent phase per prize.
  for (const entry of event.entries) entry.phase = randomInt(3);
  event.secret = randomBytes(32).toString("hex");
  event.commitment = hash(event.secret);
  event.spin = null;
}

async function roster(db, week) {
  if (db.raffleWeek) return db.raffleWeek(week);
  const voice = await db.get("voice_tracking");
  const times = voiceTotals(voice, week);
  const members = await readState(s => s.users.map(u => ({ ...u, ms: times[u.discordId] })));
  return { synced: voice?.lastSeen, members };
}

// Preserve seat order, colors and submitted numbers between syncs.
async function refresh(db, event, now) {
  // Map pre-migration Sunday keys to the Saturday of the same weekend.
  event.week = voiceWeek(Date.parse(event.week + "T09:00:00+08:00")).week;
  const data = await roster(db, event.week);
  const won = new Set(event.history.map(h => h.id));
  // Older completed rounds stored only display names, so retain their original roster.
  if (won.has(undefined)) {
    event.checkedAt = now;
    return;
  }
  const eligible = new Map();
  for (const u of data?.members || []) {
    if (u.active && reviewStatus(u) === "approved" && u.discordId &&
        u.ms > 72000000 && !won.has(u.id)) {
      eligible.set(u.discordId, {
        id: u.id, name: u.nickname || u.username, minutes: Math.floor(u.ms / 60000),
      });
    }
  }
  const remaining = new Map([...eligible.values()].map(m => [m.id, m]));
  const keep = [];
  let colorIndex = event.nextColor ?? event.history.length + event.players.length;
  for (const player of event.players) {
    if (remaining.has(player.id)) {
      keep.push({ ...player, ...remaining.get(player.id) });
      remaining.delete(player.id);
    }
  }
  for (const m of [...remaining.values()].sort((a,b) => b.minutes - a.minutes))
    keep.push({ ...m, colorIndex: colorIndex++ });
  event.nextColor = colorIndex;
  event.players = keep;
  const ids = new Set(keep.map(m => m.id));
  event.entries = event.entries.filter(e => ids.has(e.id));
  event.synced = data?.synced ?? null;
  event.checkedAt = now;
}

export async function raffleAction(type, p, viewer, now = Date.now()) {
  const opening = type === "raffle.open";
  if (!viewer.admin && !["raffle.state", "raffle.enter"].includes(type))
    fail("限管理員操作", 403);

  if (type === "raffle.settle") return settleRaffle(p,viewer,now);
  const sponsor = type === "raffle.add" && p.sponsorId ? await sponsorFor(p.sponsorId) : null;
  return activityTransaction(
    async (db) => {
      let event;
      if (type === "raffle.state" && typeof p.revision === "string" && db.raffleSnapshot) {
        const row = await db.raffleSnapshot(p.revision, now);
        if (row?.snapshot === null) return { unchanged: true, now };
        event = row?.snapshot;
      } else event = await db.get("raffle");
      if (opening) {
        if (event?.active) fail("已有活動進行中", 409);

        const {week} = voiceWeek(now, p.previous);
        event = {
          active: true,
          week,
          players: [],
          startAngle: 0,
          prizes: [],
          sponsors: [],
          history: [],
        };
        resetRound(event);
        await refresh(db, event, now);
      } else if (type !== "raffle.state") {
        if (!event?.active || event.id !== p.id)
          fail("活動已更新，請重新確認", 409);
        if (event.delivery) fail("這場活動已進入結算，請確認公告傳送狀態",409);
        event.sponsors ??= event.prizes.map(()=>null);
        if (event.spin && now < event.spin.end) fail("正在開獎", 409);
        if (type === "raffle.close") event.active = false;
        else if (type === "raffle.remove") {
          if (!Number.isInteger(p.index) || p.index < 0 || p.index >= event.prizes.length ||
              p.prize !== event.prizes[p.index] || (event.spin && p.index === 0))
            fail("獎項已更新或已開獎，請重新確認", 409);
          event.prizes.splice(p.index, 1);
          event.sponsors.splice(p.index, 1);
        } else if (type === "raffle.add") {
          const name = typeof p.name === "string" ? p.name.trim() : "";
          if (!name || name.length > 48) fail("請輸入 1 至 48 字的獎項名稱");
          event.prizes.push(name);
          event.sponsors.push(sponsor);
        } else if (
          type === "raffle.select" ||
          (type === "raffle.next" && event.spin)
        ) {
          const index = type === "raffle.select" ? p.index : 1;
          if (
            type === "raffle.select" &&
            (!Number.isInteger(index) ||
              index < 1 ||
              index >= event.prizes.length ||
              event.prizes[index] !== p.prize)
          )
            fail("請選擇尚未開獎的獎項", 409);
          const target = index - (event.spin ? 1 : 0);
          if (event.spin) {
            delete event.dial;
            event.startAngle = (event.startAngle ?? 0) + event.spin.turns;
            event.players = event.players.filter(
              (m) => m.id !== event.spin.winner.id,
            );
            event.history.push({
              prize: event.prizes.shift(),
              sponsor: event.sponsors.shift(),
              id: event.spin.winner.id,
              name: event.spin.winner.name,
            });
            event.entries = event.entries.filter(
              (e) => e.id !== event.spin.winner.id,
            );
            resetRound(event);
            await refresh(db, event, now);
          }
          if (target > 0) {
            event.prizes.unshift(...event.prizes.splice(target, 1));
            event.sponsors.unshift(...event.sponsors.splice(target, 1));
          }
        } else if (event.spin || !event.prizes.length)
          fail("請先確認目前獎項", 409);
        else if (type === "raffle.enter") {
          if (!event.players.some((m) => m.id === viewer.id))
            fail("不在本輪抽獎名單", 403);
          if (event.entries.some((e) => e.id === viewer.id))
            fail("本次活動已送出數字", 409);
          if (!Number.isInteger(p.value) || p.value < 0 || p.value > 99)
            fail("請輸入 0 至 99 的整數");
          event.entries.push({
            id: viewer.id,
            value: p.value,
            phase: randomInt(3),
          });
        } else if (type === "raffle.spin") {
          if (p.prize !== event.prizes[0])
            fail("獎項已變更，請確認後再抽", 409);
          await refresh(db, event, now);
          if (!event.players.length) fail("尚無符合資格的成員，請等候語音時數同步", 409);
          const result = outcome(event, hash(drawInput(event)));
          const start = now + 250;
          event.spin = { ...result, start, end: start + result.seconds * 1000 };
        } else fail("未知操作");
      }
      // Only one transaction refreshes the shared roster per minute, even with many viewers.
      const refreshDue = type === "raffle.state" && event?.active && !event.spin && !event.delivery &&
        now - (event.checkedAt ?? 0) >= 60000;
      if (refreshDue) await refresh(db, event, now);
      if (type !== "raffle.state" || refreshDue) {
        event.revision = randomUUID();
        db.set("raffle", event);
      }
      // A spin's database revision stays fixed as its outcome becomes visible.
      // Separate public versions keep the first reveal from being skipped.
      const revealed = event?.spin && now >= event.spin.end;
      const revision = event?.revision && (
        !event.active ? "closed:" + event.revision : revealed ? "won:" + event.revision : event.revision
      );
      if (type === "raffle.state" && revision && revision === p.revision &&
          (!event.active || (!event.delivery && (!event.spin || revealed)))) return { unchanged: true, now };
      if (!event?.active) return { active: false, now, ...(revision && {revision}), ...(event?.announcement && {announcement:event.announcement}) };
      const { secret, spin, checkedAt, nextColor, delivery, ...view } = event;
      return {
        ...view,
        revision,
        ...(delivery && {deliveryStatus:delivery.status==="sending" && now-delivery.at>=90000 ? "failed" : delivery.status}),
        now,
        spin: spin && { start: spin.start, end: spin.end, speed: spin.speed },
        ...(revealed ? { secret, winner: spin.winner } : {}),
      };
    },
    { authenticatedUser: viewer },
  );
}
