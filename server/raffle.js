import { randomBytes, randomUUID, randomInt, createHash } from "node:crypto";
import { activityTransaction } from "./activity-store.js";
import { fail, reviewStatus } from "./domain.js";
import { pgTransaction, usePostgres } from "./postgres.js";
import { readState } from "./store.js";
import { drawInput, outcome } from "../shared/raffle.js";

const hash = (x) => createHash("sha256").update(x).digest("hex");
function resetRound(event) {
  event.id = randomUUID();
  event.entries ??= [];
  event.secret = randomBytes(32).toString("hex");
  event.commitment = hash(event.secret);
  event.spin = null;
}

async function directory() {
  if (!usePostgres()) return readState((s) => s.users);
  return pgTransaction(
    async (c) =>
      (
        await c.query(`select u->>'id' id,u->>'username' username,
    u->>'nickname' nickname,u->>'discordId' as "discordId",u->'active' active,
    u->'admin' admin,u->>'review' review from documents cross join lateral
    jsonb_array_elements(body->'users') u where path='dnweb/state'`)
      ).rows,
  );
}

export async function raffleAction(type, p, viewer, now = Date.now()) {
  const opening = type === "raffle.open";
  if (!viewer.admin && !["raffle.state", "raffle.enter"].includes(type))
    fail("限管理員操作", 403);
  const users = opening ? await directory() : [];
  return activityTransaction(
    async (db) => {
      let event = await db.get("raffle");
      if (opening) {
        if (event?.active) fail("已有活動進行中", 409);
        const voice = await db.get("voice_tracking");
        const date = new Date(now + 28800000);
        date.setUTCDate(
          date.getUTCDate() - date.getUTCDay() - (p.previous ? 7 : 0),
        );
        const week = date.toISOString().slice(0, 10);
        const times = voice?.weekly?.[week] || {};
        const eligible = new Map();
        for (const u of users) {
          if (
            u.active &&
            reviewStatus(u) === "approved" &&
            u.discordId &&
            times[u.discordId] > 72000000
          )
            eligible.set(u.discordId, {
              id: u.id,
              name: u.nickname || u.username,
              minutes: Math.floor(times[u.discordId] / 60000),
            });
        }
        const players = [...eligible.values()].sort(
          (a, b) => b.minutes - a.minutes,
        );
        if (!players.length) fail("此週尚無語音超過 20 小時的已綁定會員");
        event = {
          active: true,
          week,
          synced: voice.weeklySyncedAt,
          players: players.map((m, colorIndex) => ({ ...m, colorIndex })),
          startAngle: 0,
          prizes: [],
          history: [],
        };
        resetRound(event);
      } else if (type !== "raffle.state") {
        if (!event?.active || event.id !== p.id)
          fail("活動已更新，請重新確認", 409);
        if (event.spin && now < event.spin.end) fail("正在開獎", 409);
        if (type === "raffle.close") event.active = false;
        else if (type === "raffle.add") {
          const name = typeof p.name === "string" ? p.name.trim() : "";
          if (
            !name ||
            name.length > 48 ||
            event.prizes.length >= event.players.length
          )
            fail("請填寫獎項，獎項數不可超過人數");
          event.prizes.push(name);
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
              name: event.spin.winner.name,
            });
            event.entries = event.entries.filter(
              (e) => e.id !== event.spin.winner.id,
            );
            resetRound(event);
          }
          if (target > 0)
            event.prizes.unshift(...event.prizes.splice(target, 1));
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
          const result = outcome(event, hash(drawInput(event)));
          const start = now + 2200;
          event.spin = { ...result, start, end: start + result.seconds * 1000 };
        } else fail("未知操作");
      }
      if (type !== "raffle.state") db.set("raffle", event);
      if (!event?.active) return { active: false, now };
      const { secret, spin, ...view } = event;
      return {
        ...view,
        now,
        spin: spin && { start: spin.start, end: spin.end, speed: spin.speed },
        ...(spin && now >= spin.end ? { secret, winner: spin.winner } : {}),
      };
    },
    { authenticatedUser: viewer },
  );
}
