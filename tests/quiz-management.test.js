import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { activityAction, activityView } from "../server/activities.js";
import { activityTransaction } from "../server/activity-store.js";
let folder;
const admin = { id: "owner", username: "owner", active: true, admin: true },
  member = { id: "player", username: "player", active: true },
  users = [admin, member];
const now = Date.parse("2026-11-17T12:00:00+08:00");
before(async () => {
  folder = await mkdtemp(join(tmpdir(), "ddstar-quiz-"));
  process.env.LOCAL_DATA_DIR = folder;
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "";
});
after(() => rm(folder, { recursive: true, force: true }));
test("lobby requests omit the admin editor but dedicated admin reads retain it", async () => {
  const lobby = await activityAction(admin,users,"activity.state",{lobby:true,separateRank:true},now);
  const full = await activityAction(admin,users,"activity.state",{separateRank:true},now);
  assert.equal(lobby.adminConfig,null);
  assert.ok(full.adminConfig.questions.length);
  assert.deepEqual(lobby.activities,full.activities);
  assert.deepEqual(lobby.member,full.member);
  assert.equal((await activityAction(member,users,"activity.state",{lobby:false},now)).adminConfig,null);
});
test("reports recover legacy quiz scores while keeping member order and existing fields", async () => {
  const roster = ["legacy2","blank","tracked"].map(id => ({id,username:id,active:true}));
  await activityTransaction(async db => {
    db.set("member_legacy2",{memberId:"legacy2",nickname:"Old",total:80,count:4,fish:["kept"]});
    db.set("member_tracked",{memberId:"tracked",quizStats:{points:30,count:7,correct:5}});
    for (const [index,row] of [{summary:"答對了！"},{quizCorrect:true},{activityId:"fortune"}].entries())
      db.set("records/ledger/recover"+index,{memberId:"legacy2",kind:"participation",activityId:"quiz",delta:4,...row});
  });
  const quiz = () => activityAction(admin,roster,"activity.quizScores",{},now);
  const first = await quiz();
  assert.deepEqual(first.members.map(m=>[m.memberId,m.points,m.correct]),[
    ["legacy2",8,2],["blank",0,0],["tracked",30,5],
  ]);
  assert.deepEqual(await quiz(),first);
  const {members} = await activityAction(admin,roster,"activity.report",{from:"2026-11-01",to:"2026-11-30"},now);
  assert.equal(members[0].total,80);
  assert.equal(members[0].fish,undefined);
  assert.deepEqual((await activityTransaction(db=>db.get("member_legacy2"))).fish,["kept"]);
});
test("fortune editing validates results and changes actual published introduction and draw", async () => {
  const v = await activityView(admin, users, now),
    c = structuredClone(v.adminConfig);
  c.fortuneIntro = "今日星光";
  c.fortuneBody = "抽出你的祝福";
  c.fortunes = [{ title: "今日祝福", body: "唯一的結果" }];
  delete c.questions[0].difficulty;
  await activityAction(admin, users, "activity.config", c, now);
  const state = await activityView(member, users, now),
    a = state.activities.find((x) => x.id === "fortune");
  assert.equal(a.content.intro, c.fortuneIntro);
  assert.equal(a.content.body, c.fortuneBody);
  assert.equal(state.adminConfig, null);
  const r = await activityAction(
    member,
    users,
    "activity.submit",
    {
      submissionId: crypto.randomUUID(),
      activityId: a.id,
      day: state.period.day,
      version: a.version,
    },
    now,
  );
  assert.equal(r.summary, "今日祝福");
  assert.equal(r.resultDetails, "唯一的結果");
  const current = (await activityView(admin, users, now)).adminConfig;
  await assert.rejects(() =>
    activityAction(
      admin,
      users,
      "activity.config",
      { ...current, fortunes: [] },
      now,
    ),
  );
  await assert.rejects(
    () => activityAction(member, users, "activity.config", current, now),
    { status: 403 },
  );
  assert.equal(current.questions[0].difficulty, undefined);
});
test("quiz score is separate, server-scored, idempotent and not affected by other activities or general adjustments", async () => {
  const state = await activityView(member, users, now),
    a = state.activities.find((x) => x.id === "quiz");
  const c = (await activityView(admin, users, now)).adminConfig;
  const p = {
    submissionId: crypto.randomUUID(),
    activityId: a.id,
    day: state.period.day,
    version: a.version,
    contentId: a.content.id,
    choice: c.questions.find((q) => q.id === a.content.id).correct,
    quizPoints: 99999,
  };
  await Promise.all([
    activityAction(member, users, "activity.submit", p, now),
    activityAction(member, users, "activity.submit", p, now),
  ]);
  await activityAction(
    admin,
    users,
    "activity.adjust",
    {
      submissionId: crypto.randomUUID(),
      memberId: member.id,
      delta: 20,
      reason: "一般積分",
    },
    now,
  );
  const v = await activityView(member, users, now);
  assert.equal(v.member.quizStats.points, 7);
  assert.equal(v.member.quizStats.count, 1);
  assert.equal(v.member.quizStats.correct, 1);
  assert.equal(v.member.total, 32);
  await assert.rejects(
    () => activityAction(member, users, "activity.quizScores", {}, now),
    { status: 403 },
  );
  const report = await activityAction(
    admin,
    users,
    "activity.quizScores",
    {},
    now,
  );
  assert.equal(report.members.find((m) => m.memberId === member.id).points, 7);
  await activityTransaction(async (db) => {
    for (const [key] of db.entries())
      if (key.startsWith("records/ledger/")) db.delete(key);
  });
  assert.equal(
    (await activityView(member, users, now + 40 * 86400000)).member.quizStats
      .points,
    7,
  );
});
test("legacy retained quiz rows backfill once, excluding non-quiz rows", async () => {
  const old = { id: "legacy", username: "old", active: true };
  await activityTransaction(async (db) => {
    db.set("member_legacy", {
      memberId: "legacy",
      total: 100,
      count: 20,
      nickname: "",
    });
    db.set("records/ledger/oldquiz", {
      memberId: "legacy",
      activityId: "quiz",
      kind: "participation",
      delta: 7,
      summary: "答對了！",
    });
    db.set("records/ledger/oldfortune", {
      memberId: "legacy",
      activityId: "fortune",
      kind: "participation",
      delta: 5,
    });
  });
  const first = await activityView(old, [...users, old], now);
  assert.equal(first.member.quizStats.points, 7);
  assert.equal(first.member.quizStats.correct, 1);
  assert.equal(first.member.total, 100);
  const second = await activityView(old, [...users, old], now);
  assert.deepEqual(first.member.quizStats, second.member.quizStats);
});
