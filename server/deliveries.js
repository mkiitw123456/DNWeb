import { pgTransaction, usePostgres } from "./postgres.js";
import { transact } from "./store.js";

function currentDividend(s, event) {
  if (!event.dividendId) return;
  return s.dividends?.find(g => g.id === event.dividendId)?.items
    .find(i => i.id === event.itemId && i.eventId === event.id);
}

function currentRaid(s, event) {
  return s.raids?.find(
    (raid) =>
      raid.id === event.raidId &&
      raid.revision === event.revision &&
      raid.notificationEventId === event.id,
  );
}

export async function deliverEvents(ids) {
  if (!ids.length) return;
  const jobs = await transact((s) => claimDeliveries(s, ids));
  await sendClaimedDeliveries(jobs);
}

export function claimDeliveries(s, ids) {
  // Claim the entire batch in one transaction. All deliveries share the
  // guild document, so one concurrent transaction per webhook causes retries.
  const jobs = [];
  for (const id of new Set(ids)) {
    const event = s.deliveries?.find((e) => e.id === id);
    if (
      !event ||
      event.status === "sent" ||
      (event.status === "sending" && Date.now() - event.attemptAt < 60000)
    )
      continue;
    const url = s.discordWebhooks?.[event.channel];
    const raid = currentRaid(s, event);
    event.attemptAt = Date.now();
    const dividend = currentDividend(s, event);
    if (event.channel === "raid" && !raid && !dividend) {
      event.status = "obsolete";
      continue;
    }
    const privatePreview = event.channel === "raid" && Array.isArray(event.recipients);
    event.status = privatePreview || url ? "sending" : "unconfigured";
    if (dividend) Object.assign(dividend, {status:event.status, attemptAt:event.attemptAt});
    if (raid) raid.notification = event.status;
    if (privatePreview || url)
      jobs.push({
        id,
        url: privatePreview ? undefined : url,
        recipients: privatePreview ? event.recipients : undefined,
        message: event.message,
        attemptAt: event.attemptAt,
        channel: event.channel,
        ...(event.collectionImage && {collectionImage:event.collectionImage}),
      });
  }
  return jobs;
}

export async function sendDiscordDM(member, message, nonce) {
  if (member.alreadySent) return "";
  if (!member.discordId) return "尚未綁定 Discord";
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) return "尚未設定 Discord Bot";
  const post = (path, body) => fetch("https://discord.com/api/v10/" + path, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(6000),
    headers: { Authorization: "Bot " + token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const failure = async response => {
    if (response.status === 429) return "Discord 限制傳送頻率，請稍後重試";
    const detail = await response.json().catch(() => ({}));
    return detail.code === 50007 ? "Discord 不允許 Bot 私訊此成員" : "Discord 傳送失敗";
  };
  try {
    const channel = await post("users/@me/channels", { recipient_id: member.discordId });
    if (!channel.ok) return await failure(channel);
    const { id } = await channel.json();
    if (!/^\d{17,20}$/.test(id)) return "無法建立私訊";
    const sent = await post("channels/" + id + "/messages", {
      ...(member.rsvpKey && {components:[{type:1, components:[
        {type:2, style:3, label:"可以出席", custom_id:"raid:yes:"+member.rsvpKey},
        {type:2, style:2, label:"這場不能來", custom_id:"raid:no:"+member.rsvpKey},
      ]}]}),
      content: message.content, allowed_mentions: { parse: [] }, nonce, enforce_nonce: true,
    });
    return sent.ok ? "" : await failure(sent);
  } catch {
    return "無法確認送達，請稍後重試";
  }
}

export async function sendClaimedDeliveries(jobs) {
  if (!jobs.length) return;
  const results = await Promise.all(
    jobs.map(async ({ id, url, message, attemptAt, recipients, collectionImage }) => {
      if (recipients) {
        const members = await Promise.all(recipients.map(async (member, index) => ({
          ownerId: member.ownerId, name: member.name, character: member.character,
          reason: await sendDiscordDM(member, message, id.slice(0, 20) + "-" + index),
        })));
        const received = members.filter(m => !m.reason).length;
        const status = received === members.length ? "sent" : received ? "partial" : "failed";
        return { id, attemptAt, status, members };
      }
      let status = "failed";
      try {
        const body = collectionImage
          ? await (await import("./collection-image.js")).collectionForm(message,collectionImage)
          : JSON.stringify(message);
        const response = await fetch(url, {
          method: "POST",
          headers: collectionImage ? undefined : { "Content-Type": "application/json" },
          body,
          redirect: "error",
          signal: AbortSignal.timeout(8000),
        });
        if (response.ok) status = "sent";
      } catch {
        /* Keep failure visible; never log secret URLs. */
      }
      return { id, attemptAt, status };
    }),
  );
  if (usePostgres() && jobs.every(job => job.channel && job.channel !== "raid")) {
    // Webhook receipts only change their matching attempt. A late reply must
    // never overwrite a newer retry or revive a pruned event.
    await pgTransaction(c => c.query(`
      update documents set body = jsonb_set(body, '{deliveries}', (
        select jsonb_agg(case when receipt.status is null then e
                              else e || jsonb_build_object('status', receipt.status) end order by i)
        from jsonb_array_elements(body->'deliveries') with ordinality as entries(e,i)
        left join jsonb_to_recordset($1::jsonb) as receipt(id text, "attemptAt" bigint, status text)
          on receipt.id = e->>'id' and receipt."attemptAt" = (e->>'attemptAt')::bigint
      )) where path='dnweb/state' and jsonb_array_length(body->'deliveries') > 0
    `, [JSON.stringify(results)]));
    return;
  }
  await transact((s) => {
    for (const { id, attemptAt, status, members } of results) {
      const event = s.deliveries.find((e) => e.id === id);
      if (!event || event.attemptAt !== attemptAt) continue;
      event.status = status;
      const dividend = currentDividend(s, event);
      if (dividend) dividend.status = status;
      const raid = currentRaid(s, event);
      if (members) {
        const target = s.raids.find(r => r.id === event.raidId);
        for (const member of members) {
          const key = event.recipients.find(r => r.ownerId === member.ownerId)?.rsvpKey;
          const seat = key && target?.slots.find(slot => slot?.rsvp?.key === key);
          if (seat && !member.reason) seat.rsvp.sent = true;
        }
      }
      if (raid) {
        raid.notification = status;
        if (members) {
          const delivered = new Set(raid.previewReport?.deliveredOwnerIds || []);
          for (const member of members) if (member.reason === "") delivered.add(member.ownerId);
          raid.previewReport = {revision:raid.revision, members, deliveredOwnerIds:[...delivered]};
        }
        if (status === "sent") raid.notifiedAt = Date.now();
      }
    }
  });
}
