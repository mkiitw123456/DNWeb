import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  activityAction,
  activityView,
  activityPeriods,
  chapterOutcomes,
  normalizeActivityConfig,
  defaultActivityConfig,
} from "../server/activities.js";
import { journeyEvents } from "../server/journey.js";
let folder, firstEventDelta;
const member = {
    id: "member-a",
    username: "Explorer",
    active: true,
    admin: false,
  },
  other = { id: "member-b", username: "Friend", active: true },
  admin = { id: "admin", username: "MrAirWolf", active: true, admin: true },
  users = [member, other, admin];
const now = Date.parse("2026-11-16T12:00:00+08:00");
before(async () => {
  folder = await mkdtemp(join(tmpdir(), "dnweb-activities-"));
  process.env.LOCAL_DATA_DIR = folder;
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "";
});
after(async () => {
  await rm(folder, { recursive: true, force: true });
});
const view = (u = member, time = now) => activityView(u, users, time);
async function payload(id, u = member, time = now) {
  const v = await view(u, time),
    a = v.activities.find((x) => x.id === id);
  return {
    submissionId: crypto.randomUUID(),
    activityId: id,
    version: a.version,
    round: a.used,
    day: v.period.day,
    ...(a.content ? { contentId: a.content.id, choice: 0 } : {}),
  };
}
test("activity days and Monday weeks use Taiwan boundaries including year rollover", () => {
  assert.deepEqual(activityPeriods(Date.parse("2026-11-15T15:59:59Z")), {
    day: "2026-11-15",
    week: "2026-11-09",
  });
  assert.deepEqual(activityPeriods(Date.parse("2026-11-15T16:00:00Z")), {
    day: "2026-11-16",
    week: "2026-11-16",
  });
  assert.equal(
    activityPeriods(Date.parse("2027-01-01T00:00:00+08:00")).week,
    "2026-12-28",
  );
});
test("member view hides quiz answers, configuration and other members private data", async () => {
  const v = await view();
  assert.equal(v.activities.length, 3);
  assert.equal(v.adminConfig, null);
  const quiz = v.activities.find((a) => a.id === "quiz");
  assert.ok(quiz.content.question);
  assert.equal(quiz.content.correct, undefined);
  assert.equal(quiz.content.explanation, undefined);
  assert.equal(v.member.total, 0);
});
test("concurrent identical requests award points exactly once and retry returns original receipt", async () => {
  const p = await payload("fortune");
  const results = await Promise.all(
    Array.from({ length: 8 }, () =>
      activityAction(member, users, "activity.submit", p, now),
    ),
  );
  assert.ok(results.every((r) => r.id === results[0].id));
  const v = await view();
  assert.equal(v.member.total, 5);
  assert.equal(v.member.count, 1);
  assert.equal(v.weekly, 5);
  await assert.rejects(
    () =>
      activityAction(
        member,
        users,
        "activity.submit",
        { ...p, points: 99999 },
        now,
      ),
    { status: 409 },
  );
});
test("parallel different submission IDs cannot bypass daily limits; other member is independent", async () => {
  const p = await payload("event");
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, () =>
      activityAction(
        member,
        users,
        "activity.submit",
        { ...p, submissionId: crypto.randomUUID() },
        now,
      ),
    ),
  );
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  firstEventDelta = results.find((x) => x.status === "fulfilled").value.delta;
  assert.equal(
    results.filter((x) => x.status === "rejected" && x.reason.status === 409)
      .length,
    4,
  );
  const otherResult = await activityAction(
    other,
    users,
    "activity.submit",
    await payload("fortune", other),
    now,
  );
  assert.equal(otherResult.delta, 5);
  await assert.rejects(
    () => activityAction(member, users, "activity.history", {}, now),
    { status: 410 },
  );
  assert.equal((await view(member)).member.count, 2);
});
test("quiz is scored by server, returns explanation after submission, and rejects stale days", async () => {
  const p = await payload("quiz");
  const adminView = await view(admin);
  const correct = adminView.adminConfig.questions.find(
    (q) => q.id === p.contentId,
  ).correct;
  const r = await activityAction(
    member,
    users,
    "activity.submit",
    { ...p, choice: correct, points: 99999 },
    now,
  );
  assert.equal(r.delta, 7);
  assert.match(r.resultDetails, /正確答案/);
  const stale = await payload("fortune", other);
  await assert.rejects(
    () =>
      activityAction(other, users, "activity.submit", stale, now + 86400000),
    { status: 409 },
  );
});
test("next day and next week reset allowances and weekly scores, preserve total and history", async () => {
  let v = await view(member, now + 86400000);
  assert.ok(v.activities.every((a) => a.used === 0));
  assert.equal(v.member.total, 12 + firstEventDelta);
  v = await view(member, now + 7 * 86400000);
  assert.equal(v.weekly, 0);
  assert.equal(v.member.total, 12 + firstEventDelta);
  await activityAction(
    member,
    users,
    "activity.submit",
    await payload("fortune", member, now + 7 * 86400000),
    now + 7 * 86400000,
  );
  v = await view(member, now + 7 * 86400000);
  assert.equal(v.member.total, 17 + firstEventDelta);
  assert.equal(v.weekly, 5);
});
test("nickname edits keep member identity, history, totals and current leaderboard", async () => {
  await activityAction(
    member,
    users,
    "activity.profile",
    { nickname: "冒險者小狼" },
    now,
  );
  const v = await view();
  assert.equal(v.member.nickname, "冒險者小狼");
  assert.equal(v.member.total, 17 + firstEventDelta);
  assert.equal(
    v.leaderboard.find((x) => x.memberId === member.id).name,
    "冒險者小狼",
  );
});
test("admin correction is audited, idempotent, does not count as participation, and ordinary member denied", async () => {
  const p = {
    submissionId: crypto.randomUUID(),
    memberId: member.id,
    delta: -3,
    reason: "修正活動獎勵",
  };
  await assert.rejects(
    () => activityAction(member, users, "activity.adjust", p, now),
    { status: 403 },
  );
  const before = (await view()).member;
  const r = await activityAction(admin, users, "activity.adjust", p, now);
  await activityAction(admin, users, "activity.adjust", p, now);
  assert.equal(r.before, 17 + firstEventDelta);
  assert.equal(r.after, 14 + firstEventDelta);
  assert.equal(r.operatorId, admin.id);
  assert.equal(r.reason, p.reason);
  assert.equal((await view()).member.count, before.count);
  const report = await activityAction(
    admin,
    users,
    "activity.report",
    { from: "2026-11-01", to: "2026-11-30" },
    now,
  );
  assert.equal(report.rows.filter((r) => r.kind === "adjustment").length, 1);
  await assert.rejects(
    () =>
      activityAction(
        member,
        users,
        "activity.report",
        { from: "2026-11-01", to: "2026-11-30" },
        now,
      ),
    { status: 403 },
  );
});
test("configuration validates permissions, revisions and answers; disabling activity stops stale submissions", async () => {
  const c = (await view(admin)).adminConfig;
  await assert.rejects(
    () => activityAction(member, users, "activity.config", c, now),
    { status: 403 },
  );
  await assert.rejects(() =>
    activityAction(
      admin,
      users,
      "activity.config",
      { ...c, questions: [{ ...c.questions[0], correct: 99 }] },
      now,
    ),
  );
  const p = await payload("quiz", other);
  c.activities.find((a) => a.id === "quiz").enabled = false;
  await activityAction(admin, users, "activity.config", c, now);
  await assert.rejects(
    () => activityAction(admin, users, "activity.config", c, now),
    { status: 409 },
  );
  await assert.rejects(
    () => activityAction(other, users, "activity.submit", p, now),
    { status: 409 },
  );
  assert.equal((await view()).activities.length, 2);
});
test("invalid selection, dates and missing user cannot create ledger entries", async () => {
  await assert.rejects(async () =>
    activityAction(
      other,
      users,
      "activity.submit",
      { ...(await payload("event", other)), choice: 99 },
      now,
    ),
  );
  await assert.rejects(() =>
    activityAction(
      admin,
      users,
      "activity.report",
      { from: "2026-11-20", to: "2026-11-01" },
      now,
    ),
  );
  await assert.rejects(
    () =>
      activityAction(
        admin,
        users,
        "activity.adjust",
        {
          submissionId: crypto.randomUUID(),
          memberId: "missing",
          delta: 2,
          reason: "test",
        },
        now,
      ),
    { status: 404 },
  );
  const v = await view(other);
  assert.equal(v.member.total, 5);
});

test("scheduled event deducts its signed reward exactly once and rejects invalid probability totals", async () => {
  const c = (await view(admin)).adminConfig;
  const event = c.events[0];
  event.options[0].outcomes = [{ result: "扣血", chance: 99, stars: -1 }];
  c.schedule = { "2026-11-16": { event: event.id } };
  await assert.rejects(
    () => activityAction(admin, users, "activity.config", c, now),
    /100%/,
  );
  event.options[0].outcomes[0].chance = 100;
  await activityAction(admin, users, "activity.config", c, now);
  const p = await payload("event", other);
  assert.equal(p.contentId, event.id);
  const before = await view(other);
  const record = await activityAction(other, users, "activity.submit", p, now);
  assert.equal(record.delta, -1);
  assert.equal(record.summary, "扣血");
  assert.equal(
    (await activityAction(other, users, "activity.submit", p, now)).id,
    record.id,
  );
  const after = await view(other);
  assert.equal(after.member.total, before.member.total - 1);
  assert.equal(after.weekly, before.weekly - 1);
});

test("journey advances across days and retries, with a server-validated optional middle choice", async () => {
  const c = (await view(admin)).adminConfig;
  const chapters = c.events.filter((e) => e.id.startsWith("journey-"));
  assert.equal(chapters.length, 60);
  assert.equal(
    chapters.filter((e) => e.options.some((o) => o.revealChance === 30)).length,
    24,
  );
  const extra = chapters[1].options[2];
  extra.revealChance = 100;
  c.eventUnlimited = true; // Legacy setting must no longer bypass the daily limit.
  c.activities.find(a => a.id === "event").dailyLimit = 2;
  c.schedule = {};
  await activityAction(admin, users, "activity.config", c, now);
  const event = async (time) =>
    (await view(admin, time)).activities.find((a) => a.id === "event");
  const play = async (a, choice, time) =>
    activityAction(
      admin,
      users,
      "activity.submit",
      {
        activityId: a.id,
        version: a.version,
        day: a.day,
        round: a.used,
        contentId: a.content.id,
        submissionId: crypto.randomUUID(),
        choice,
        choiceKey: a.content.choiceKeys[choice],
        bonus: choice === a.content.extraIndex,
      },
      time,
    );
  const first = await event(now);
  assert.equal(first.content.id, "journey-1");
  await play(first, 0, now);
  await assert.rejects(() => play(first, 0, now), { status: 409 });
  const second = await event(now);
  assert.equal(second.content.extraIndex, 1);
  assert.equal(second.content.options[1], extra.text);
  const beforeBonus = await view(admin);
  const bonusPayload = {
    activityId: second.id,
    contentId: second.content.id,
    day: second.day,
    version: second.version,
    round: second.used,
    choice: 1,
    choiceKey: second.content.choiceKeys[1],
    bonus: true,
    submissionId: crypto.randomUUID(),
  };
  const submitBonus = (p) =>
    activityAction(admin, users, "activity.submit", p, now);
  const attempts = await Promise.allSettled([
    submitBonus(bonusPayload),
    submitBonus({ ...bonusPayload, submissionId: crypto.randomUUID() }),
  ]);
  assert.equal(attempts[0].status, "fulfilled");
  const record = attempts[0].value;
  assert.equal(attempts[1].reason.status, 409);
  assert.deepEqual(await submitBonus(bonusPayload), record);
  assert.equal(record.bonus, true);
  assert.equal(record.kind, "bonus");
  assert.ok(
    extra.outcomes.some(
      (o) => o.result === record.summary && o.stars === record.delta,
    ),
  );
  assert.equal(record.outcomeTier, record.delta < 0 ? "low" : "high");
  const afterBonus = await view(admin);
  assert.equal(afterBonus.member.count, beforeBonus.member.count);
  assert.equal(afterBonus.weeklyCount, beforeBonus.weeklyCount);
  assert.equal(
    afterBonus.member.total,
    beforeBonus.member.total + record.delta,
  );
  assert.equal(afterBonus.weekly, beforeBonus.weekly + record.delta);
  const main = await event(now);
  assert.equal(main.content.id, second.content.id);
  assert.equal(main.used, second.used);
  assert.equal(main.content.extraIndex, -1);
  assert.deepEqual(main.content.options, [
    second.content.options[0],
    second.content.options[2],
  ]);
  const mainResult = await play(main, 1, now);
  assert.ok(
    chapters[1].options[1].outcomes.some(
      (o) => o.result === mainResult.summary,
    ),
  );
  assert.equal(mainResult.kind, "participation");
  assert.equal((await view(admin)).member.count, beforeBonus.member.count + 1);
  await assert.rejects(() => play(second, 1, now), { status: 409 });
  const tomorrow = now + 86400000;
  const next = await event(tomorrow);
  assert.equal(next.content.id, "journey-3");
  assert.equal(next.used, 0);
  const settings = (await view(admin, tomorrow)).adminConfig;
  settings.eventUnlimited = false;
  settings.activities.find(a => a.id === "event").dailyLimit = 1;
  const chapter = settings.events.find((e) => e.id === next.content.id);
  chapter.options.push({ ...extra, revealChance: 0 });
  await activityAction(admin, users, "activity.config", settings, tomorrow);
  const hidden = await event(tomorrow);
  assert.equal(hidden.content.options.length, 2);
  await assert.rejects(() => play(hidden, 2, tomorrow));
  await assert.rejects(
    () =>
      activityAction(
        admin,
        users,
        "activity.submit",
        {
          activityId: hidden.id,
          contentId: hidden.content.id,
          day: hidden.day,
          version: hidden.version,
          round: hidden.used,
          choice: 1,
          choiceKey: 2,
          bonus: true,
          submissionId: crypto.randomUUID(),
        },
        tomorrow,
      ),
    { status: 409 },
  );
  await play(hidden, 1, tomorrow);
  assert.equal((await event(tomorrow)).content, undefined);
});

test("every journey choice has a distinct favorable and adverse outcome", () => {
  const chapters = journeyEvents();
  const stories = new Set();
  for (const chapter of chapters) {
    const normal = chapter.options.filter((o) => o.revealChance === undefined);
    assert.equal(normal.length, 2);
    for (const option of normal) {
      const [high, low] = option.outcomes;
      assert.ok(high.chance > 0 && low.chance > 0);
      assert.equal(high.chance + low.chance, 100);
      assert.ok(high.stars > low.stars);
      for (const outcome of [high, low]) {
        assert.ok(outcome.result.length > 5 && !stories.has(outcome.result));
        stories.add(outcome.result);
      }
    }
  }
  assert.equal(stories.size, 240);
});

test("journey odds upgrade only original rewards, keeps removed chapters removed and expires old previews", () => {
  const chapters = journeyEvents();
  const [left, right, rare] = chapters[1].options;
  const oldOption = (o, stars) => ({
    ...o,
    outcomes: [{ result: o.outcomes[0].result, chance: 100, stars }],
  });
  const saved = {
    ...defaultActivityConfig(),
    journeyInstalled: true,
    version: 11,
    events: [
      {
        ...chapters[1],
        title: "自訂標題",
        options: [
          oldOption(right, 8),
          { ...rare, revealChance: 75 },
          oldOption(left, 3),
        ],
      },
    ],
  };
  const config = normalizeActivityConfig(saved);
  assert.equal(config.version, 12);
  assert.equal(config.events.length, 1);
  assert.equal(config.events[0].title, "自訂標題");
  assert.deepEqual(config.events[0].options, [
    saved.events[0].options[0],
    saved.events[0].options[1],
    left,
  ]);
  assert.deepEqual(config, normalizeActivityConfig(config));
});

test("late journey risk begins at 15 and reaches one win in ten", () => {
  const option = { outcomes: [{ chance: 65, stars: 4 }, { chance: 35, stars: 1 }] };
  assert.equal(chapterOutcomes(option, "journey-14"), option.outcomes);
  const start = chapterOutcomes(option, "journey-15"), end = chapterOutcomes(option, "journey-60");
  assert.ok(start[0].chance > end[0].chance);
  assert.ok(start[1].stars < 0);
  assert.deepEqual(end.map(o => [o.chance, o.stars]), [[10, 4], [90, -3]]);
});

test("absolute star balances guard permissions, stale totals and duplicated saves", async () => {
  const target = {id:"balance-target", username:"Test", active:false};
  const accounts = [...users,target];
  const read = actor => activityAction(actor,accounts,"activity.balance.state",{memberId:target.id},now);
  const save = params => activityAction(admin,accounts,"activity.adjust",params,now);
  await assert.rejects(()=>read(member),{status:403});
  assert.equal((await read(admin)).total,0);
  const edit = {memberId:target.id,targetTotal:123,expectedTotal:0,reason:"test",submissionId:crypto.randomUUID()};
  const record = await save(edit);
  assert.equal(record.after,123);
  assert.deepEqual(await save(edit),record);
  await assert.rejects(()=>save({...edit,submissionId:crypto.randomUUID(),targetTotal:70}),{status:409});
  assert.equal((await read(admin)).total,123);
  const zero = await save({...edit,submissionId:crypto.randomUUID(),expectedTotal:123,targetTotal:0});
  assert.equal(zero.delta,-123);
  assert.equal((await read(admin)).total,0);
});

test("legacy weekly rankings exclude signed admin edits exactly once and preserve earned points", async () => {
  const { activityTransaction } = await import("../server/activity-store.js");
  const time = Date.parse("2026-12-14T12:00:00+08:00");
  const { week } = activityPeriods(time);
  await activityTransaction(async db => {
    db.set(`week_${week}`, {members: {
      [member.id]: {memberId:member.id, points:1005,count:1},
      [other.id]: {memberId:other.id, points:-30,count:0},
    }});
    for (const [id, delta] of [[member.id,1000],[other.id,-30]]) {
      db.set(`records/ledger/old-adjust-${id}`, {week,memberId:id,kind:"adjustment",delta});
    }
  });
  const before = await activityAction(admin,users,"activity.balance.state",{memberId:member.id},time);
  await activityAction(admin,users,"activity.adjust",{memberId:member.id,expectedTotal:before.total,targetTotal:99999,
    reason:"ranking regression",submissionId:crypto.randomUUID()},time);
  for (let read=0; read<2; read++) {
    const current = await view(member,time);
    assert.equal(current.member.total,99999);
    assert.equal(current.weekly,5);
    assert.equal(current.weeklyCount,1);
    assert.deepEqual(current.leaderboard.map(row=>row.memberId),[member.id]);
  }
});

test("weekly snapshot cuts off at Taipei 09:00 even with a late first viewer; wallet and own standings stay live", async () => {
  const {activityTransaction} = await import("../server/activity-store.js");
  const cutoff = Date.parse("2027-01-04T09:00:00+08:00"); // Monday
  const snapshot = time => activityAction(member,users,"activity.leaderboard.state",{},time);
  const {week} = activityPeriods(cutoff);
  const post = {memberId:member.id,week,kind:"participation",createdAt:cutoff,delta:3};
  await activityTransaction(db => {
    db.set("week_"+week,{activityPointsOnly:true,members:{
      [member.id]:{memberId:member.id,points:8,count:2},
      [other.id]:{memberId:other.id,points:1,count:1},
    }});
    db.set("records/ledger/boundary-play",post);
    db.set("records/ledger/boundary-other",{...post,memberId:other.id,delta:1});
  });
  assert.notEqual((await snapshot(cutoff-1)).week,week);
  const first = await snapshot(cutoff+3600000);
  assert.deepEqual(first.leaderboard.map(r=>[r.memberId,r.points,r.count]),[[member.id,5,1]]);
  const live = await activityAction(member,users,"activity.state",{separateRank:true},cutoff+7200000);
  assert.equal(live.weekly,8);
  assert.equal(live.weeklyCount,2);
  assert.equal("leaderboard" in live,false);
  const summary = await activityAction(member,users,"activity.summary",{separateRank:true},cutoff+7200000);
  assert.equal("leaderboard" in summary,false);
  assert.deepEqual(await snapshot(cutoff+86399999),first);
  assert.deepEqual((await snapshot(cutoff+86400000)).leaderboard.map(r=>r.points),[8,1]);
});
