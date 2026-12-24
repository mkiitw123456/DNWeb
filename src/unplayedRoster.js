import { dateInput, periods, raidWeekStart, remainingRaidRuns, taipeiDay, taipeiTime } from "../shared/scheduling.js";

const weekday = new Intl.DateTimeFormat("zh-TW", {timeZone:"Asia/Taipei",weekday:"narrow"});

// A future calendar day uses the same 20:00 default as the new raid form.
export function defaultRaidTime(day, now) {
  return day && day > taipeiDay(now) ? day + "T20:00" : dateInput(now + 3600000);
}

export function calendarRaidWeek(day, now) {
  if (!day || day <= taipeiDay(now)) return periods(now).week;
  return periods(Date.parse(defaultRaidTime(day, now) + ":00+08:00")).week;
}

export function weekLabel(week, current) {
  const diff = week - current;
  if (diff < 0) return diff === -1 ? "上週" : -diff + " 週前";
  return ["本週", "下週", "下下週"][diff] ?? diff + " 週後";
}

// Keep all outstanding bookings visible, but reserve runs only for the
// selected dungeon and reset week. The calendar's day filter does not apply.
export function unplayedRoster(roster, dungeon, raids, now, selected, onlyFree) {
  const at = raidWeekStart(selected);
  const current = periods(now).week;
  const byCharacter = new Map();
  for (const raid of raids) {
    const week = periods(raid.startsAt).week;
    if (raid.settledAt || week < current) continue;
    const relevant = week === selected && raid.dungeonId === dungeon.id;
    const label = weekLabel(week, current);
    const day = taipeiDay(raid.startsAt).slice(5).replace("-", "/");
    const date = day + "（" + weekday.format(raid.startsAt) + "）" + taipeiTime(raid.startsAt);
    const booking = { id:raid.id, relevant, label, date, dungeon:raid.dungeonName };
    for (const slot of raid.slots) {
      if (!slot?.characterId || slot.guest) continue;
      if (!byCharacter.has(slot.characterId)) byCharacter.set(slot.characterId, []);
      byCharacter.get(slot.characterId).push(booking);
    }
  }
  const entries = new Map();
  const available = roster.filter(c => {
    if (c.guest || dungeon.max <= 0 || remainingRaidRuns(c,dungeon,at) !== dungeon.max) return false;
    const bookings = byCharacter.get(c.id) || [];
    const reserved = bookings.filter(b => b.relevant).length;
    if (onlyFree && reserved) return false;
    entries.set(c.id, {remaining:Math.max(0,dungeon.max-reserved),bookings});
    return true;
  });
  return {available,availability:c=>entries.get(c.id),startsAt:at};
}
