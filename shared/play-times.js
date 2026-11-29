export const weekdays = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"];
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const endTime = value => value === "00:00" ? "24:00" : value;

export function validatePlayTimes(days) {
  if (!Array.isArray(days) || days.length !== 7) return "請設定一週七天的時段";
  for (const [i, ranges] of days.entries()) {
    if (ranges === null) continue;
    if (!Array.isArray(ranges) || ranges.length > 24) return weekdays[i] + "的時段數量無效";
    for (const pair of ranges) {
      if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(v => typeof v === "string" && clock.test(v)))
        return weekdays[i] + "請填寫完整的開始與結束時間";
      if (pair[0] >= endTime(pair[1])) return weekdays[i] + "的跨日時段請分兩天填寫";
    }
    const sorted = [...ranges].sort(([a], [b]) => a.localeCompare(b));
    if (sorted.some(([start], j) => j && start < endTime(sorted[j-1][1]))) return weekdays[i] + "的時段重疊";
  }
  return "";
}

export function playTimeAt(days, startsAt) {
  if (!Number.isFinite(startsAt)) return null;
  const local = new Date(startsAt + 8 * 3600000);
  const day = (local.getUTCDay() + 6) % 7;
  const ranges = days?.[day];
  if (!ranges) return null;
  const time = local.toISOString().slice(11,16);
  return {
    matches: ranges.some(([a,b]) => a <= time && time < endTime(b)),
    hint: weekdays[day] + (ranges.length ? "可玩：" + ranges.map(([a,b]) => a + "–" + endTime(b)).join("、") : "整天無法遊玩"),
  };
}
