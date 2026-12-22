export const dailyBudget = 5_000_000_000 / 30;
export const mb = (n) => (n / 1e6).toFixed(2) + " MB";
export async function warnForDay(day, bytes, recipient, sent, send) {
  if (bytes <= dailyBudget || sent.has(day)) return;
  if (!/^\d{17,20}$/.test(recipient)) throw Error("未綁定管理者");
  const date = new Date(day * 86400000).toISOString().slice(0, 10);
  const content =
    "**DDStar 每日流量提醒**\n" +
    date +
    "（台灣時間）網站資料庫回傳量約 " +
    mb(bytes) +
    "，已超過每日預算 " +
    mb(dailyBudget) +
    "。\n請到管理後台的流量分析查看來源。此為網站估算，非 Supabase 帳單總量。";
  const error = await send(
    { discordId: recipient },
    { content },
    "ddstar-traffic-" + day,
  );
  if (error) throw Error(error);
  sent.add(day);
}
