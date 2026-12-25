export const taipeiDay = (value = Date.now()) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
export const taipeiTime = (value) =>
  new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(value);
export const dateInput = (value) => `${taipeiDay(value)}T${taipeiTime(value)}`;
export function raidCalendarDays(now = Date.now()) {
  const start = Date.parse(taipeiDay(now) + "T00:00:00+08:00");
  return Array.from({ length: 13 }, (_, i) => taipeiDay(start + (i - 3) * 86400000));
}
export const mine = (raid, userId) =>
  raid.slots.some((x) => x?.ownerId === userId);

// Administrators can put the tank in any seat. An empty first seat or a
// temporary guest must never confer scheduling privileges.
export const isRaidLeader = (slots, userId) =>
  slots.some(slot => slot && !slot.guest && !slot.unavailable &&
    slot.ownerId === userId && slot.professionId === "paladin");

export const sameRaidPeriod = (a, b) =>
  a.dungeonId === b.dungeonId && periods(a.startsAt).week === periods(b.startsAt).week;

// Prefer the configured hardcore nest when scheduling, without changing the
// order saved in the dungeon editor or the dungeon of an existing raid.
export function raidDungeons(dungeons) {
  const hardcore = dungeons.find(d => d.name.trim() === "硬核")
    ?? dungeons.find(d => d.name.includes("硬核"));
  return hardcore ? [hardcore, ...dungeons.filter(d => d !== hardcore)] : dungeons;
}

// Only the last vacancy is reserved. Tank and warrior counts are suggestions.
export function raidComposition(slots) {
  const occupied = slots.filter(Boolean);
  const has = (...ids) => occupied.some(c => !c.unavailable && ids.includes(c.professionId));
  const missing = [];
  if (!has("paladin")) missing.push("賢者");
  if (!has("mercenary","swordsman","warrior")) missing.push("傭兵或劍聖");
  const needsHealer = !has("priest");
  if (needsHealer) missing.push("祭司");
  return {missing, error: needsHealer && occupied.length >= 8 ? "滿團至少需要 1 位祭司，請保留最後一席給補師" : ""};
}

export function raidRoleChangeError(slots, index, candidate) {
  if (!candidate) return "";
  return raidComposition(slots.map((slot, i) => i === index ? candidate : slot)).error;
}

export function raidRosterError(slots) {
  return raidComposition(slots).error;
}

export function searchRoster(roster, users, query, professionId) {
  const q = query.trim().toLocaleLowerCase();
  return users
    .filter((u) => u.active)
    .map((u) => ({
      ...u,
      characters: roster.filter(
        (c) =>
          c.ownerId === u.id &&
          (!professionId || c.professionId === professionId) &&
          (!q ||
            [u.username, u.nickname, u.id, u.discordId, c.name, c.id].some(value => String(value ?? "").toLocaleLowerCase().includes(q))),
      ),
    }))
    .filter((u) => u.characters.length);
}

export function periods(now = Date.now()) {
  const day = Math.floor((now - 3600000) / 86400000);
  return { day, week: Math.floor((day - 2) / 7) };
}
// Inverse of periods().week. Week zero began Saturday 1970-01-03 09:00 in Taiwan.
export function raidWeekStart(week) {
  return (week * 7 + 2) * 86400000 + 3600000;
}
export function remainingRaidRuns(character, dungeon, startsAt) {
  if (!character || !dungeon || !Number.isFinite(startsAt)) return 0;
  const used = character.week === periods(startsAt).week ? character.runs?.[dungeon.id] || 0 : 0;
  return Math.max(0, dungeon.max - used);
}

export function raidAvailability(character, dungeon, startsAt, raids, editingId) {
  if (character?.guest) return {remaining: Infinity, reservedBy: ""};
  const remaining = remainingRaidRuns(character, dungeon, startsAt);
  if (!remaining) return { remaining: 0, reservedBy: "" };
  const week = periods(startsAt).week;
  const reservations = raids.filter(r =>
    r.id !== editingId && !r.settledAt && r.dungeonId === dungeon.id &&
    periods(r.startsAt).week === week && r.slots.some(slot => slot?.characterId === character.id)
  );
  return {
    remaining: Math.max(0, remaining - reservations.length),
    reservedBy: reservations.length >= remaining
      ? "已排 " + reservations.map(r => taipeiDay(r.startsAt) + " " + taipeiTime(r.startsAt) + " " + r.dungeonName).join("、")
      : "",
  };
}
