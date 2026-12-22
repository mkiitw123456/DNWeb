import "dotenv/config";
import fs from "node:fs";
import { pgTransaction } from "../server/postgres.js";
import { dayNumber } from "../server/traffic.js";
import { sendDiscordDM } from "../server/deliveries.js";
import { warnForDay } from "../shared/traffic-budget.js";

const file = ".local/traffic-watch.json";
try {
  process.env.DDSTAR_DATABASE_URL ||= fs
    .readFileSync(".local/ddstar-runtime.url", "utf8")
    .trim();
  const today = dayNumber();
  const { rows } = await pgTransaction(async (c) => {
    await c.query("set transaction read only");
    return c.query(
      `select (body->>'day')::int as day, sum((body->>'bytes')::bigint) as bytes,
      (select u->>'discordId' from documents d, jsonb_array_elements(d.body->'users') u
       where d.path='dnweb/state' and u->>'id'=d.body->>'adminOwnerId' and u->>'active'='true') as recipient
      from documents where parent='traffic' and
        (case when parent='traffic' then (body->>'day')::int end) between $1 and $2 group by 1`,
      [today - 1, today],
    );
  });
  const previous = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, "utf8"))
    : { sent: [] };
  const sent = new Set(previous.sent.filter((day) => day >= today - 1));
  const save = () => {
    fs.writeFileSync(
      file + ".tmp",
      JSON.stringify({
        checked: new Date(),
        started: previous.started ?? today,
        sent: [...sent],
        today,
        bytes: Number(rows.find((r) => r.day === today)?.bytes || 0),
      }),
    );
    fs.renameSync(file + ".tmp", file);
  };
  for (const row of rows) {
    if (
      row.day !== today &&
      (!previous.checked || row.day < (previous.started ?? previous.today))
    )
      continue;
    await warnForDay(
      row.day,
      Number(row.bytes),
      row.recipient,
      sent,
      sendDiscordDM,
    );
    if (sent.has(row.day)) save();
  }
  save();
  process.exit(0);
} catch (e) {
  console.error("流量檢查失敗", e.code || e.name);
  process.exit(1);
}
