import MemberSchedule from "./MemberSchedule.jsx";
import { calendarRaidWeek, defaultRaidTime, unplayedRoster, weekLabel } from "./unplayedRoster.js";
import useSubmitDialog from "./useSubmitDialog.js";
import { useEffect, useState } from "react";
import { apiRequest } from "./api.js";
import { ArrowRightLeft, CalendarClock, CalendarDays, Check, Plus, Search, X } from "lucide-react";
import { Heading, Button, Field, Modal, Empty } from "./ui.jsx";
import {
  taipeiDay,
  taipeiTime,
  dateInput,
  periods,
  raidWeekStart,
  raidCalendarDays,
  isRaidLeader,
  mine,
  sameRaidPeriod,
  searchRoster,
  raidAvailability,
  raidComposition,
  raidDungeons,
  raidRoleChangeError,
  raidRosterError,
} from "../shared/scheduling.js";
import { fullLegend, gearSlots } from "../shared/gear.js";
import { playTimeAt } from "../shared/play-times.js";
const statusLabel = {
  unsent: "尚未通知",
  pending: "準備通知",
  sending: "傳送中",
  sent: "已於 Discord 通知",
  failed: "通知失敗，可重試",
  partial: "部分團員未收到私訊",
  unconfigured: "尚未設定出團 Webhook",
};
const gradeColors = { A: "#d8751f", S: "#9353d6", L: "#a82348" };
const weekDate = week => taipeiDay(raidWeekStart(week)).slice(5).replace("-", "/");
function RaidWeekHint({startsAt, now}) {
  if (!Number.isFinite(startsAt)) return null;
  const week = periods(startsAt).week;
  return <p className="raid-week-hint" role="status">
    <strong>{weekLabel(week,periods(now).week)}場次</strong>
    <span>{weekDate(week)} 09:00 至 {weekDate(week+1)} 08:59</span>
  </p>;
}
function RoleHint({slots}) {
  const {missing, error} = raidComposition(slots);
  if (error) return <small className="error">{error}</small>;
  if (missing.includes("祭司")) return <small>尚缺補師 · 最後一席保留給祭司</small>;
  if (missing.length && slots.filter(Boolean).length < 8) return <small>建議補入 · {missing.join("、")}</small>;
  return null;
}
function seatAvailability(character, slots, index, runs) {
  if (!runs.remaining) return runs;
  const reason = raidRoleChangeError(slots,index,character);
  return reason ? {remaining:0,reservedBy:reason} : runs;
}
const raidTime = raid => taipeiDay(raid.startsAt) + " " + taipeiTime(raid.startsAt);

function TimeDialog({ raid, current, onClose, onSave }) {
  const [value, setValue] = useState(dateInput(raid.startsAt));
  const next = Date.parse(value + ":00+08:00");
  const stale = !current || current.revision !== raid.revision;
  return <Modal title="修改出團時間" onClose={onClose}>
    <form onSubmit={e => {
      e.preventDefault();
      if (!stale && next > Date.now() && next !== raid.startsAt) onSave(next);
    }}>
      <p className="raid-change-summary">{raid.dungeonName} · 原定 {raidTime(raid)}</p>
      <Field label="新出團日期與時間（台灣）" type="datetime-local" required
        min={dateInput(Date.now()+60000)} value={value} onChange={e => setValue(e.target.value)} />
      <RaidWeekHint startsAt={next} now={Date.now()} />
      {stale ? <p className="error">排班已更新，請關閉後重新確認。</p> :
        <p className="hint">保留副本和名單，原出席確認會失效。儲存後請重新發送預告，讓團員確認新時間。</p>}
      <div className="form-actions">
        <Button type="button" onClick={onClose}>取消</Button>
        <Button primary disabled={stale || !(next > Date.now()) || next === raid.startsAt}>儲存時間</Button>
      </div>
    </form>
  </Modal>;
}

function TransferDialog({ target, options, raids, onClose, onConfirm }) {
  const [choice, setChoice] = useState(options.find(o => !o.reason)?.from.id);
  const selected = options.find(o => o.from.id === choice);
  const current = raid => raids.some(r => r.id === raid.id && r.revision === raid.revision &&
    !r.savingSeats && !r.settledAt && r.startsAt > Date.now());
  const stale = !current(target) || (selected && !current(selected.from));
  return <Modal title="確認換車" onClose={onClose}>
    <div className="raid-move">
      <strong>原隊伍{options.length > 1 && " · 請選擇要轉出的角色和場次"}</strong>
      {options.map(({ from, character, reason }) =>
        <label key={from.id} className="raid-move-source" data-selected={choice === from.id}>
          {options.length > 1 && <input type="radio" name="source" value={from.id}
            checked={choice === from.id} disabled={!!reason} onChange={() => setChoice(from.id)} />}
          <span><b>{character.name}</b> · {raidTime(from)}
            {reason && <small className="error">{reason}</small>}
          </span>
        </label>
      )}
      <strong>換到</strong>
      <div className="raid-move-target">{target.dungeonName} · {raidTime(target)}</div>
    </div>
    {stale ? <p className="error">隊伍已變動，請關閉後重新確認。</p> :
      <p className="hint">換車成功才會釋出原座位。若新隊伍額滿或不符合限制，仍會留在原隊伍。</p>}
    <div className="form-actions">
      <Button onClick={onClose}>取消</Button>
      <Button primary disabled={!selected || stale} onClick={() => onConfirm(selected)}>確認換車</Button>
    </div>
  </Modal>;
}

function transferOptions(raids, target, own, dungeon, now) {
  if (!target.slots.includes(null)) return [];
  const options = [];
  for (const from of raids) {
    if (from.id === target.id || from.startsAt <= now || from.settledAt || from.savingSeats ||
        !sameRaidPeriod(from, target)) continue;
    const character = own.find(c => from.slots.some(s => s && !s.guest &&
      s.characterId === c.id && s.ownerId === c.ownerId));
    if (!character) continue;
    const runs = seatAvailability(character, target.slots, target.slots.indexOf(null),
      raidAvailability(character, dungeon, target.startsAt, raids, from.id));
    options.push({from, character, reason:runs.remaining ? "" : runs.reservedBy || "場次已用完"});
  }
  return options;
}

function RaidRecruit({ raid, raids, now, data, own, onJoin, onTransfer, onTime, onLeave, pending }) {
  if (raid.settledAt || raid.startsAt <= now) return null;
  const disabled = pending || !!raid.savingSeats;
  if (mine(raid, data.me.id)) {
    return <div className="raid-recruit">
      {isRaidLeader(raid.slots, data.me.id) && <Button disabled={disabled} onClick={onTime}><CalendarClock size={16} />修改時間</Button>}
      <Button disabled={disabled} onClick={onLeave}>退出隊伍</Button>
    </div>;
  }
  const dungeon = data.dungeons.find(d => d.id === raid.dungeonId);
  const options = transferOptions(raids, raid, own, dungeon, now);
  const canJoin = !options.length || own.some(c =>
    raidAvailability(c, dungeon, raid.startsAt, raids, raid.id).remaining);
  return <div className="raid-recruit">
    {options.length > 0 && <Button primary disabled={disabled} onClick={() => onTransfer(options)}>
      <ArrowRightLeft size={16} />換到此隊
    </Button>}
    {canJoin && <Button primary={!options.length} disabled={disabled || !raid.slots.includes(null)}
      onClick={onJoin}>{raid.slots.includes(null) ? "加入隊伍" : "已滿團"}</Button>}
  </div>;
}

function memberHint(member, scheduleHint) {
  const note = member?.note?.trim();
  return [note && `角色備註：${note}`, scheduleHint].filter(Boolean).join("\n") || undefined;
}
function MemberCard({ member, professions, subtitle, guildOwners, nickname, bookings }) {
  const profession = professions.find((p) => p.id === member.professionId);
  const gear = member.gear || {};
  return (
    <span className="raid-member">
      {guildOwners.has(member.ownerId) && <span className="raid-guild-star" role="img" aria-label="公會成員" title="公會成員">★</span>}
      {profession?.icon && (
        <img
          className="raid-job-icon"
          src={profession.icon}
          alt={profession.name}
        />
      )}
      <strong>{member.name}{nickname && !member.guest && <small className="raid-owner"> · {nickname}</small>}</strong>
      {member.guest ? <small>臨時人員</small> : subtitle && <small>{subtitle}</small>}
      {!member.guest && <span className="raid-gear">
        {gearSlots.map(({id, label}) => {
          const grade = gear[id];
          const description = label + "：" + (gradeColors[grade] ? grade + " 級" : "未設定");
          return <span key={id} className="raid-gear-item" role="img" aria-label={description} title={description}>
            <i aria-hidden="true" style={{backgroundColor: gradeColors[grade] || "var(--muted)"}} />{label}
          </span>;
        })}
      </span>}
      {bookings?.map(b => (
        <span className="raid-booking" data-selected={b.relevant} key={b.id}>
          <CalendarDays size={13} aria-hidden="true" />
          <span>{b.label}已排 · {b.date} {b.dungeon}</span>
        </span>
      ))}
    </span>
  );
}
export function CharacterPicker({
  unscheduled = false,
  guildOwners,
  data,
  available,
  availability,
  startsAt,
  slots = [],
  index,
  children,
  onPick,
  onClose,
}) {
  const professions = [...data.professions];
  if (
    available.some((c) => !professions.some((p) => p.id === c.professionId))
  ) {
    professions.push({ id: "", name: "未設定職業" });
  }
  const [query, setQuery] = useState("");
  const [selectedProfessions, setSelectedProfessions] = useState([]);
  const guests = available.filter(c => c.guest && c.name.toLowerCase().includes(query.trim().toLowerCase()) &&
    selectedProfessions.includes(data.professions.some(p => p.id === c.professionId) ? c.professionId : ""));
  const groups = searchRoster(
    available.filter((c) => {
      const id = data.professions.some((p) => p.id === c.professionId)
        ? c.professionId
        : "";
      return selectedProfessions.includes(id);
    }),
    data.raidUsers ?? data.users,
    query,
  );
  const chosenOwners = new Set(
    slots
      .filter((_, i) => i !== index)
      .map((id) => data.roster.find((c) => c.id === id)?.ownerId),
  );
  return (
    <Modal title={onPick ? "選擇成員" : "還沒打的玩家"} onClose={onClose} explicitCloseOnly>
      {children}
      <fieldset className="raid-professions">
        <legend>職業篩選</legend>
        <div className="raid-profession-options">
          {professions.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={selectedProfessions.includes(p.id)}
              onClick={() =>
                setSelectedProfessions((prev) =>
                  prev.includes(p.id)
                    ? prev.filter((id) => id !== p.id)
                    : [...prev, p.id],
                )
              }
            >
              {p.icon && <img src={p.icon} width="24" height="24" alt="" />}
              <span>{p.name}</span>
              {selectedProfessions.includes(p.id) && (
                <Check size={13} aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
      </fieldset>
      <Field
        label={!onPick && !data.me.admin ? "搜尋暱稱或角色名稱" : "搜尋暱稱、ID、帳號或角色名稱"}
        placeholder="輸入任意片段，不分大小寫"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
        }}
      />
      <p className="hint">
        {unscheduled ? "同一帳號每團限選一位角色。第一席為帶隊坦。" : onPick ? "會員角色須有可用場次，同一帳號每團限選一位。臨時人員可直接選取。" : "列出所選週次已用 0 場的角色。其他週或其他副本的排班也會顯示，不占本次查詢的場次。"}
      </p>
      <div className="roster-search-results">
        {guests.map(c => {
          const {remaining, reservedBy} = availability(c);
          return <button key={c.id} className="member-choice" disabled={chosenOwners.has(c.id) || !remaining} onClick={() => onPick(c.id)}>
            <MemberCard member={c} professions={professions} guildOwners={guildOwners} />
            {chosenOwners.has(c.id) && <small>已在團內</small>}
            {reservedBy && <small>{reservedBy}</small>}
          </button>;
        })}
        {groups.flatMap((u) => {
          const schedule = onPick && !unscheduled && playTimeAt(u.id === data.me.id ? data.me.playTimes : u.playTimes, startsAt);
          const conflict = schedule?.matches === false;
          const Row = onPick ? "button" : "div";
          return u.characters.map((c) => {
            const { remaining, reservedBy, bookings } = availability(c);
            return (
            <Row
              className={onPick && conflict ? "member-choice time-conflict" : "member-choice"}
              title={memberHint(c, schedule?.hint)}
              key={c.id}
              disabled={onPick ? chosenOwners.has(u.id) || !remaining : undefined}
              onClick={onPick ? () => onPick(c.id) : undefined}
            >
              <MemberCard
                guildOwners={guildOwners}
                nickname={u.nickname || u.username}
                member={c}
                bookings={bookings}
                professions={data.professions}
                subtitle={
                  !onPick ? (remaining ? "可排 " + remaining + " 場" : "已排滿") :
                  unscheduled ? reservedBy || (chosenOwners.has(u.id) ? "已在團內" : "") : reservedBy ||
                  "剩 " +
                    remaining +
                    " 場" +
                    (chosenOwners.has(u.id) ? " · 已在團內" : "")
                }
              />
              {onPick && conflict && <small>時間不符</small>}
            </Row>
            );
          });
        })}
        {!groups.length && !guests.length && (
          <p className="hint">
            {selectedProfessions.length
              ? onPick ? "沒有符合條件且仍有此副本場次的角色。" : "沒有符合查詢條件的角色。"
              : "勾選職業即可查看會員角色。"}
          </p>
        )}
      </div>
    </Modal>
  );
}
function UnplayedPlayers({data, guildOwners, onClose, ...props}) {
  const [result,setResult] = useState(null);
  const [error,setError] = useState("");
  const [attempt,setAttempt] = useState(0);
  useEffect(() => {
    if (data.me.admin) return;
    let live = true;
    apiRequest("raid.unplayed.state",{}).then(value => {
      if (live) setResult(value);
    }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  },[data.me.admin, data.me.id, attempt]);
  if (!data.me.admin && !result) return <Modal title="還沒打的玩家" onClose={onClose}>
    {error ? <><p role="alert">{error}</p><Button onClick={()=>{setError("");setAttempt(n=>n+1);}}>重新查詢</Button></>
      : <p role="status">正在查詢公會安排的角色…</p>}
  </Modal>;
  return <UnplayedList {...props} onClose={onClose}
    data={data.me.admin ? data : {...data,roster:result.roster,raidUsers:result.raidUsers}}
    guildOwners={!data.me.admin && result.owners ? new Set(result.owners) : guildOwners}/>;
}
function UnplayedList({data, guildOwners, raids, today, selectedDay, onClose}) {
  const [dungeonId, setDungeonId] = useState(data.dungeons[0]?.id);
  const current = periods(today).week;
  const calendarWeek = calendarRaidWeek(selectedDay,today);
  const [chosenWeek, setChosenWeek] = useState(null);
  const selected = Math.max(current, chosenWeek ?? calendarWeek);
  const weeks = [current,current+1];
  if (calendarWeek > current+1) weeks.push(calendarWeek);
  const [onlyFree, setOnlyFree] = useState(false);
  const dungeon = data.dungeons.find(d => d.id === dungeonId) || data.dungeons[0];
  if (!dungeon) return null;
  const result = unplayedRoster(data.roster, dungeon, raids, today, selected, onlyFree);
  return <CharacterPicker data={data} guildOwners={guildOwners} {...result} onClose={onClose}>
    {!data.me.admin && <p className="hint">只顯示已開啟公會安排的角色。請勾選下方職業查看名單。</p>}
    <div className="unplayed-fields">
      <Field label="副本"><select value={dungeon.id} onChange={e => setDungeonId(e.target.value)}>
        {data.dungeons.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select></Field>
      <Field label="週次（週六 09:00 重置）"><select value={selected}
        onChange={e => setChosenWeek(Number(e.target.value))}>
        {weeks.map(week => <option key={week} value={week}>{weekLabel(week,current)} · {weekDate(week)} 起</option>)}
      </select></Field>
    </div>
    <label className="unplayed-filter">
      <input type="checkbox" checked={onlyFree} onChange={e=>setOnlyFree(e.target.checked)} />
      只看{weekLabel(selected,current)}尚未排「{dungeon.name}」的角色
    </label>
  </CharacterPicker>;
}
export default function Raids({ data: state, mutate, busy, isSaving, ask, pendingSeats = [] }) {
  const [includeAll,setIncludeAll] = useState(false);
  const [joining,setJoining] = useState(null);
  const [timeEdit, setTimeEdit] = useState(null);
  const [transfer, setTransfer] = useState(null);
  const [changing, setChanging] = useState(false);
  const own = (state.selfRoster ?? state.characters ?? []).filter(c => c.ownerId === state.me.id);
  const data = {...state, dungeons:raidDungeons(state.dungeons), roster:[...(state.me.admin ? state.roster || [] : own),
    ...(state.me.admin && includeAll ? state.otherRoster || [] : []), ...(state.raidGuests || []).map(g => ({...g, guest:true, ownerId:g.id}))]};
  const [searchOpen, setSearchOpen] = useState(false);
  const [visitId, setVisitId] = useState(null);
  useEffect(() => {
    if (!visitId) return;
    const card = document.getElementById("raid-" + visitId);
    card?.focus({preventScroll:true});
    card?.scrollIntoView({block:"center"});
    setVisitId(null);
  }, [visitId]);
  const settlement = useSubmitDialog();
  const guestDialog = useSubmitDialog();
  const [guildOwners, setGuildOwners] = useState(() => new Set());
  const [guildError, setGuildError] = useState(false);
  useEffect(() => {
    let live = true, pending = false;
    async function refresh() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const { owners } = await apiRequest("raid.guildMembers.state");
        if (live) { setGuildOwners(new Set(owners)); setGuildError(false); }
      } catch {
        if (live) { setGuildOwners(new Set()); setGuildError(true); }
      } finally { pending = false; }
    }
    refresh();
    const timer = setInterval(refresh, 300000);
    document.addEventListener("visibilitychange", refresh);
    return () => { live = false; clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [data.me.id]);
  const [scope, setScope] = useState("all"),
    [selectedDay, setSelectedDay] = useState(() => taipeiDay()),
    [step, setStep] = useState(1),
    [picker, setPicker] = useState(null);
  const noteDialog = useSubmitDialog();
  const note = noteDialog.draft;
  const raidDialog = useSubmitDialog();
  const { draft, setDraft } = raidDialog;
  const templateDialog = useSubmitDialog();
  const templateSource = templateDialog.draft;
  const [templateName, setTemplateName] = useState("");
  const [quick, setQuick] = useState(null);
  const quickDungeon =
    quick && data.dungeons.find((d) => d.id === quick.raid.dungeonId);
  const quickRuns = (c) => raidAvailability(c,quickDungeon,quick.raid.startsAt,raids,quick.raid.id);
  const quickAvailability = (c) => seatAvailability(c,quick.raid.slots,quick.index,quickRuns(c));
  const [showUnplayed, setShowUnplayed] = useState(false);
  const users = data.raidUsers ?? data.users;
  const nicknames = new Map(users.map(u => [u.id, u.nickname || u.username]));
  const today = Date.now();
  const currentWeek = periods(today).week;
  const [, setTimeTick] = useState(0);
  const nextBoundary = (data.raids || []).reduce((next, raid) =>
    !raid.settledAt && raid.startsAt > today ? Math.min(next, raid.startsAt) : next,
    raidWeekStart(currentWeek+1));
  useEffect(() => {
    // Enable settlement at departure even when the roster hasn't changed.
    const timer = setTimeout(() => setTimeTick(n=>n+1), Math.max(0,nextBoundary-Date.now())+50);
    return () => clearTimeout(timer);
  }, [nextBoundary]);
  const days = raidCalendarDays(today);
  const raids = (data.raids || [])
    .filter(r => !r.settledAt || today - r.settledAt < 3 * 86400000)
    .map((raid) => {
      const edits = pendingSeats.filter(item => item.id === raid.id);
      if (!edits.length) return raid;
      const slots = [...raid.slots];
      for (const edit of edits) {
        if (edit.characterId == null) continue; // Show removals after confirmation.
        const character = data.roster.find(c => c.id === edit.characterId);
        if (character) slots[edit.index] = {...character, characterId:character.id};
      }
      return {...raid, slots, savingSeats:edits.map(e => e.index), precedingSeat:edits.at(-1).receipt};
    })
    .sort((a, b) => a.startsAt - b.startsAt);
  const shown = raids.filter(
    (r) =>
      (scope === "all" || (scope === "mine" ? mine(r,data.me.id) : !mine(r,data.me.id) && !r.settledAt && r.startsAt > today && r.slots.includes(null))) &&
      (!selectedDay || taipeiDay(r.startsAt) === selectedDay),
  );
  const add = () => {
    raidDialog.open({
      submissionId: crypto.randomUUID(),
      startsAt: defaultRaidTime(selectedDay,Date.now()),
      dungeonId: data.dungeons[0]?.id || "",
      slots: Array(8).fill(null),
    });
    setStep(1);
  };
  const dungeon = data.dungeons.find((d) => d.id === draft?.dungeonId);
  const startsAt = Date.parse((draft?.startsAt || "") + ":00+08:00");
  const availability = (c) =>
    raidAvailability(c, dungeon, startsAt, raids, draft?.id);
  const remaining = (c) => availability(c).remaining;
  const joinRaid = joining && raids.find(r => r.id === joining.id);
  async function saveChange(type, payload, day) {
    if (changing) return;
    setChanging(true);
    setTimeEdit(null);
    setTransfer(null);
    try {
      const saved = await mutate(type, payload, type === "raid.transfer" ? "已換到新隊伍" : "已更新出團時間");
      if (saved) {
        setScope("all");
        setSelectedDay(taipeiDay(day));
        setVisitId(payload.id);
      }
    } finally {
      setChanging(false);
    }
  }
  const changeSeat = (r,characterId,index) => mutate("raid.seat", {
    id:r.id, startsAt:r.startsAt, dungeonId:r.dungeonId, revision:r.revision,
    selfService:true, characterId, index,
  },characterId ? "已加入出團" : "已退出出團");
  const available = draft
    ? data.roster.filter((c) => remaining(c) > 0 || availability(c).reservedBy)
    : [];
  const eligibleIds = new Set(
    available.filter((c) => remaining(c) > 0).map((c) => c.id),
  );
  const originalRaid = draft?.id && raids.find(r => r.id === draft.id);
  const originalSeats = originalRaid?.slots || [];
  const draftStale = draft?.id && originalRaid?.revision !== draft.revision;
  const retainedSeat = (id, index) => originalSeats[index]?.characterId === id &&
    !originalSeats[index].unavailable && !data.roster.some(c => c.id === id);
  const draftMembers = draft?.slots.map((id,i) => id &&
    (data.roster.find(c => c.id === id) || (retainedSeat(id,i) ? originalSeats[i] : null))) || [];
  const invalidRoles = draft && raidRosterError(draftMembers);
  const invalidSlots =
    draft?.slots.filter((id, index) => id && !eligibleIds.has(id) && !retainedSeat(id, index)).length || 0;
  const close = () => {
    raidDialog.close();
    setPicker(null);
  };
  return (
    <div className="raids-page">
      <Heading
        title="出團排班"
        description="台灣時間 · 滿團至少 1 位祭司，同帳號限一角。建議配置：賢者 1 位、傭兵或劍聖合計 1–2 位、祭司 1–2 位，全身 L 建議不超過 3 位。"
        onAdd={add}
        addLabel="新增出團"
      />
      <div className="raid-admin-tools">
        {data.me.admin && <>
        <Button aria-pressed={includeAll} onClick={()=>setIncludeAll(v=>!v)}>{includeAll ? "選人範圍：所有角色" : "選人範圍：公會安排"}</Button>
        <Button onClick={()=>setSearchOpen(true)}><Search size={16}/> 查詢個人排班</Button>
        </>}
        <Button disabled={!data.dungeons.length} onClick={() => setShowUnplayed(true)}>查看還沒打的玩家</Button>
        {data.me.admin && <Button onClick={() => guestDialog.open({name:"", professionId:""})}>新增臨時人員</Button>}
      </div>
      {data.me.admin && searchOpen && <MemberSchedule users={users} roster={data.roster} raids={raids}
        onClose={()=>setSearchOpen(false)} onVisit={raid=>{
          setScope("all");
          setSelectedDay(taipeiDay(raid.startsAt));
          setSearchOpen(false);
          setVisitId(raid.id);
        }} />}
      {data.me.admin && guestDialog.draft && <Modal title="新增臨時人員" onClose={guestDialog.close}>
        <form onSubmit={event => {
          event.preventDefault();
          guestDialog.submit(person => mutate("raid.guestAdd", person, "已新增臨時人員"));
        }}>
          <Field label="名稱" autoFocus required maxLength={40} value={guestDialog.draft.name}
            onChange={e => guestDialog.setDraft({...guestDialog.draft, name:e.target.value})} />
          <Field label="職業"><select value={guestDialog.draft.professionId}
            onChange={e => guestDialog.setDraft({...guestDialog.draft, professionId:e.target.value})}>
            <option value="">未指定</option>
            {data.professions.map(job => <option key={job.id} value={job.id}>{job.name}</option>)}
          </select></Field>
          <p className="hint">新增後即可在各團選用，不受副本場次或可遊玩時間限制。</p>
          <div className="actions"><Button type="button" onClick={guestDialog.close}>取消</Button>
            <Button primary type="submit" disabled={busy || !guestDialog.draft.name.trim()}>新增</Button></div>
        </form>
      </Modal>}

      {showUnplayed && <UnplayedPlayers data={data} guildOwners={guildOwners}
        raids={raids} today={today} selectedDay={selectedDay} onClose={() => setShowUnplayed(false)} />}
      {guildError && <p className="hint" role="status">暫時無法確認 Discord 公會身分，排班仍可使用。</p>}
      <section className="raid-calendar" aria-label="我的出團日曆">
        <div className="section-title">
          <h2>
            <CalendarDays size={18} /> 我的出團日曆
          </h2>
          <small>前三天及從今天起十天 · 底色標示你有出團的日期</small>
        </div>
        <div className="raid-week">
          {days.map((day, i) => {
            const own = raids.filter(
              (r) => mine(r, data.me.id) && taipeiDay(r.startsAt) === day,
            );
            return (
              <button
                key={day}
                className={`${own.length ? "has-raid" : ""} ${selectedDay === day ? "selected" : ""}`}
                aria-pressed={selectedDay === day}
                aria-label={`${day} ${own.length} 場我的出團`}
                onClick={() => {
                  setSelectedDay(selectedDay === day ? "" : day);
                }}
              >
                <span>
                  {i === 3
                    ? "今天"
                    : new Intl.DateTimeFormat("zh-TW", {
                        timeZone: "Asia/Taipei",
                        weekday: "short",
                      }).format(new Date(day + "T12:00:00+08:00"))}
                </span>
                <strong>{day.slice(5).replace("-", "/")}</strong>
                <small>{own.length ? `${own.length} 場` : "無排班"}</small>
              </button>
            );
          })}
        </div>
      </section>
      {data.me.admin && data.raidTemplates?.length > 0 && (
        <section className="raid-templates" aria-label="常用出團名單">
          <h2>常用出團名單</h2>
          <p className="hint">套用成員後優先選擇硬核，可再調整副本與時間。</p>
          <div className="template-list">
            {data.raidTemplates.map((t) => (
              <div key={t.id}>
                <div>
                  <strong>{t.name}</strong>
                  <small>
                    {t.dungeonName} · {t.slots.filter(Boolean).length} 人
                  </small>
                </div>
                <Button
                  onClick={() => {
                    raidDialog.open({
                      submissionId: crypto.randomUUID(),
                      startsAt: defaultRaidTime(selectedDay,Date.now()),
                      dungeonId: data.dungeons.find(d => d.name.includes("硬核"))?.id || t.dungeonId,
                      slots: [...t.slots],
                      fromTemplate: true,
                    });
                    setStep(1);
                  }}
                >
                  套用 {t.name}
                </Button>
                <Button
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await ask(
                        `刪除常用名單「${t.name}」？既有排班不會受到影響。`,
                      )
                    )
                      mutate(
                        "raidTemplate.delete",
                        { id: t.id },
                        "常用名單已刪除",
                      );
                  }}
                >
                  刪除範本
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}
      <div className="raid-filters">
        <div className="tabs">
          {[
            ["all", "所有出團"],
            ["open", "可加入"],
            ["mine", "只看自己"],
          ].map(([value, label]) => (
            <button
              key={value}
              aria-pressed={scope === value}
              className={scope === value ? "active" : ""}
              onClick={() => setScope(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {selectedDay && (
          <Button onClick={() => setSelectedDay("")}>
            {selectedDay} · 清除日期篩選 <X size={14} />
          </Button>
        )}
      </div>
      {shown.length ? (
        <div className="raid-cards">
          {shown.map((r) => (
            <article id={"raid-"+r.id} tabIndex={-1} className={mine(r, data.me.id) ? "raid-card raid-card-mine" : "raid-card"} key={r.id}>
              <header>
                <span className="raid-date">
                  {r.joinNow &&
                  ["sent", "pending", "sending"].includes(r.notification)
                    ? "直接進隊"
                    : weekLabel(periods(r.startsAt).week,currentWeek) + " · " + taipeiDay(r.startsAt) +
                      " · " +
                      taipeiTime(r.startsAt) +
                      (r.startsAt < Date.now() ? " · 已開團" : "")}
                </span>
                <h2>{r.dungeonName}</h2>
                <small>
                  {r.slots.filter(Boolean).length} / 8 人 · 全身 L {r.slots.filter(fullLegend).length} 人
                  {mine(r, data.me.id) ? " · 你在這一團" : ""}
                </small>
                {!r.settledAt && <RoleHint slots={r.slots} />}
                {data.me.admin && <Button className="raid-note-edit" onClick={() => noteDialog.open({
                  id:r.id, previous:r.note || "", note:r.note || "", label:raidTime(r)+" · "+r.dungeonName
                })}>{r.note ? "編輯備註" : "新增備註"}</Button>}
              </header>
              {r.note && <div className="raid-note"><strong>出團備註</strong>{r.note}</div>}
              <RaidRecruit raid={r} raids={raids} now={today} data={data} own={own} pending={changing}
                onTime={() => setTimeEdit(r)} onJoin={() => setJoining(r)}
                onTransfer={options => setTransfer({target:r, options})}
                onLeave={async () => {
                  if (await ask("確定要退出這一團嗎？"))
                    await changeSeat(r, null, r.slots.findIndex(x => x?.ownerId === data.me.id));
                }} />
              <ol className="raid-slots">
                {r.slots.map((slot, i) => (
                  <li
                    key={i}
                    data-attendance={slot && !slot.guest ? (slot.rsvp?.status === "yes" ? "yes" : "pending") : undefined}
                    title={data.me.admin ? memberHint(slot) : undefined}
                    className={slot?.ownerId === data.me.id ? "is-me" : ""}
                  >
                    {slot ? (
                      <MemberCard
                        member={slot}
                        nickname={data.me.admin && (nicknames.get(slot.ownerId) || slot.username)}
                        guildOwners={guildOwners}
                        professions={data.professions}
                        subtitle={slot.unavailable ? "已停用" : slot.guest ? "" : slot.rsvp?.status === "yes" ? "已確認出席" : slot.rsvp?.sent ? "等待出席回覆" : slot.rsvp ? "等待送達" : "尚未確認"}
                      />
                    ) : (
                      <span className="muted">待補</span>
                    )}
                    {r.savingSeats?.includes(i) && <small role="status">儲存中…</small>}
                    {data.me.admin && !r.settledAt && (
                      <div className="seat-tools">
                        <Button
                          disabled={busy || r.savingSeats?.includes(i)}
                          onClick={() => setQuick({ raid: r, index: i })}
                        >
                          {slot ? "換人" : "新增"}
                        </Button>
                        {slot && (
                          <Button
                            disabled={busy || r.savingSeats?.includes(i)}
                            onClick={async () => {
                              if (
                                await ask(
                                  "移除第 " +
                                    (i + 1) +
                                    " 席的 " +
                                    slot.name +
                                    "？",
                                )
                              )
                                await mutate(
                                  "raid.seat",
                                  {
                                    id: r.id,
                                    revision: r.revision,
                                    index: i,
                                    characterId: null,
                                  },
                                  "已移除成員",
                                  r.precedingSeat,
                                );
                            }}
                          >
                            移除
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              <footer>
                <span
                  className={
                    ["failed", "unconfigured"].includes(r.notification)
                      ? "error"
                      : "muted"
                  }
                >
                  {statusLabel[r.notification] || "尚未通知"}
                </span>
                {r.previewSummary && r.previewSummary.revision === r.revision && (
                  <div className="raid-preview-report" role="status">
                    <strong>預告私訊已送達 {r.previewSummary.delivered} / {r.previewSummary.total} 人</strong>
                    {data.me.admin && r.previewReport?.members?.filter(m => m.reason).map(m => (
                      <div key={m.ownerId}>{m.name}（{m.character}） · {m.reason}</div>
                    ))}
                  </div>
                )}
                {data.me.admin && r.declines?.length > 0 && (
                  <small>已請假：{r.declines.map(d => d.name).join("、")}</small>
                )}
                {r.settledAt && <strong> · 已結算</strong>}
                {(!r.settledAt || data.me.admin) && (
                  <div className="raid-actions">
                    {!r.settledAt && (
                      <Button
                        primary
                        disabled={
                          isSaving("raid.settle", {id:r.id}) ||
                          r.savingSeats?.length ||
                          r.startsAt > today ||
                          !r.slots.some(Boolean)
                        }
                        onClick={() => settlement.open({raid:r, hasDrops:null, names:""})}
                      >
                        結算
                      </Button>
                    )}
                    {data.me.admin && <Button
                      disabled={busy || r.savingSeats?.length}
                      onClick={() => {
                        templateDialog.open(r);
                        setTemplateName(r.dungeonName + " 常用團");
                      }}
                    >
                      存為常用團
                    </Button>}
                    {!r.settledAt && (
                      <>
                        <Button
                          disabled={busy || r.savingSeats?.length}
                          onClick={() => {
                            raidDialog.open({
                              ...r,
                              startsAt: dateInput(r.startsAt),
                              slots: r.slots.map((x) => x?.characterId || null),
                            });
                            setStep(2);
                          }}
                        >
                          編輯
                        </Button>
                        {[false, true].map((joinNow) => (
                          <Button
                            key={String(joinNow)}
                            disabled={
                              isSaving("raid.notify", {id:r.id}) ||
                              r.savingSeats?.length ||
                              (!joinNow && r.startsAt < today) ||
                              (["pending", "sending"].includes(r.notification) &&
                                Date.now() - (r.notificationAt || 0) < 60000)
                            }
                            onClick={async () => {
                              const team = `${raidTime(r)}「${r.dungeonName}」`;
                              const prompt = joinNow
                                ? `通知 ${team} 的團員直接進隊？Discord 出團頻道會顯示名單並標記已綁定的團員。`
                                : `由 Bot 私訊 ${team} 的時間與名單？只會傳給尚未收到這次預告的團員。`;
                              if (await ask(prompt))
                                await mutate(
                                  "raid.notify",
                                  { id: r.id, revision: r.revision, joinNow },
                                  "已處理通知，請查看卡片傳送狀態",
                                );
                            }}
                          >
                            {joinNow
                              ? "通知直接進隊"
                              : "預告通知"}
                          </Button>
                        ))}
                        {data.me.admin && <Button
                          disabled={busy || r.savingSeats?.length}
                          onClick={async () => {
                            if (
                              await ask(
                                `刪除 ${taipeiDay(r.startsAt)} ${taipeiTime(r.startsAt)} 的「${r.dungeonName}」團？`,
                                {yes:"是", no:"否"},
                              )
                            )
                              mutate(
                                "raid.delete",
                                { id: r.id, revision: r.revision },
                                "排班已刪除",
                              );
                          }}
                        >
                          刪除
                        </Button>}
                      </>
                    )}
                  </div>
                )}
              </footer>
            </article>
          ))}
        </div>
      ) : (
        <Empty
          title="目前沒有出團"
          description={
            selectedDay
              ? "這一天沒有符合篩選的排班。"
              : "建立排班後，成員就能在這裡查看出團時間與名單。"
          }
        />
      )}
      {timeEdit && <TimeDialog raid={timeEdit} current={raids.find(r => r.id === timeEdit.id)}
        onClose={() => setTimeEdit(null)} onSave={next => saveChange("raid.reschedule", {
          id:timeEdit.id, revision:timeEdit.revision, startsAt:new Date(next).toISOString(),
        }, next)} />}
      {transfer && <TransferDialog {...transfer} raids={raids} onClose={() => setTransfer(null)}
        onConfirm={({from, character}) => {
          const {id, revision, startsAt, dungeonId} = transfer.target;
          saveChange("raid.transfer", {id, revision, startsAt, dungeonId, characterId:character.id,
            fromId:from.id, fromRevision:from.revision}, startsAt);
        }} />}
      {joinRaid && <Modal title={"加入隊伍 · "+joinRaid.dungeonName} onClose={()=>setJoining(null)}>
        <p>{taipeiDay(joinRaid.startsAt)} · {taipeiTime(joinRaid.startsAt)}　選擇自己的角色</p>
        <RaidWeekHint startsAt={joinRaid.startsAt} now={today} />
        <RoleHint slots={joinRaid.slots} />
        <div className="roster-search-results">
          {!own.length && <p>請先到角色資訊新增角色。</p>}
          {own.map(c=>{
            const runs = seatAvailability(c,joinRaid.slots,joinRaid.slots.indexOf(null),
              raidAvailability(c,data.dungeons.find(d=>d.id===joinRaid.dungeonId),joinRaid.startsAt,raids,joinRaid.id));
            const reason = mine(joinRaid,data.me.id) ? "你已在這一團" : joinRaid.startsAt !== joining.startsAt || joinRaid.dungeonId !== joining.dungeonId ? "排班已變更，請重新選擇"
              : !joinRaid.slots.includes(null) ? "已滿團" : !runs.remaining ? runs.reservedBy || "場次已用完" : "";
            return <button key={c.id} className="member-choice" disabled={!!reason || busy} onClick={()=>{
              setJoining(null);
              changeSeat(joinRaid,c.id,joinRaid.slots.indexOf(null));
            }}><MemberCard member={c} professions={data.professions} guildOwners={guildOwners}
              subtitle={reason || "剩 "+runs.remaining+" 場"} /></button>;
          })}
        </div>
      </Modal>}
      {note && <Modal title="出團備註" onClose={noteDialog.close}>
        <form onSubmit={e => {
          e.preventDefault();
          noteDialog.submit(() => mutate("raid.note", {id:note.id, note:note.note, previous:note.previous}, "已更新出團備註"));
        }}>
          <p>{note.label}</p>
          <Field label="所有人都看得到，留空儲存即可移除">
            <textarea rows={5} maxLength={300} value={note.note}
              onChange={e => noteDialog.setDraft({...note,note:e.target.value})}/>
          </Field>
          <div className="form-actions">
            <small>{note.note.length} / 300</small>
            <Button type="button" onClick={noteDialog.close}>取消</Button>
            <Button primary disabled={busy || note.note.trim() === note.previous}>儲存備註</Button>
          </div>
        </form>
      </Modal>}
      {quick && (!raids.some(r => r.id === quick.raid.id && !r.settledAt && r.revision === quick.raid.revision)) ? (
        <Modal title="排班已更新" onClose={() => setQuick(null)}>
          <p>這一團的名單已變更，請重新選擇座位。</p>
          <Button onClick={() => setQuick(null)}>回到排班</Button>
        </Modal>
      ) : quick && (
        <CharacterPicker
          guildOwners={guildOwners}
          data={data}
          available={data.roster.filter(c => {
            const runs = quickRuns(c);
            return runs.remaining > 0 || runs.reservedBy;
          })}
          startsAt={quick.raid.startsAt}
          availability={quickAvailability}
          slots={quick.raid.slots.map((s) => s?.characterId)}
          index={quick.index}
          onClose={() => setQuick(null)}
          onPick={(id) => {
            setQuick(null);
            mutate(
              "raid.seat",
              {
                includeAll, id: quick.raid.id,
                revision: quick.raid.revision,
                index: quick.index,
                characterId: id,
              },
              "已更新席次",
              quick.raid.precedingSeat,
            );
          }}
        >
          <RaidWeekHint startsAt={quick.raid.startsAt} now={today} />
          <RoleHint slots={quick.raid.slots} />
        </CharacterPicker>
      )}
      {settlement.draft && (
        <Modal title={"結算 · " + settlement.draft.raid.dungeonName} onClose={settlement.close}>
          <form onSubmit={e => {
            e.preventDefault();
            const {hasDrops,names} = settlement.draft;
            const drops = hasDrops ? names.split("\n").map(name => name.trim()).filter(Boolean) : [];
            if (hasDrops === null || (hasDrops && !drops.length)) return;
            settlement.submit(({raid}) => mutate("raid.settle",
              {id:raid.id, revision:raid.revision, drops},
              drops.length ? "已結算，掉落物已登記到分紅區" : "已完成出團結算"));
          }}>
            <p className="raid-change-summary">{raidTime(settlement.draft.raid)}（台灣時間）</p>
            <p className="hint">{settlement.draft.raid.slots.filter(Boolean).map(s => s.name).join("、")}</p>
            <strong>這團有掉落要分紅的物品嗎？</strong>
            <div className="drop-choices">
              {[true,false].map(yes => (
                <Button key={String(yes)} type="button"
                  aria-pressed={settlement.draft.hasDrops === yes}
                  onClick={() => settlement.setDraft(d => ({...d, hasDrops:yes}))}>
                  {yes ? "有，登記物品" : "沒有"}
                </Button>
              ))}
            </div>
            {settlement.draft.hasDrops && (
              <Field label="物品名稱（每行一件，可分開售出）">
                <textarea required rows={4} placeholder="例如 海龍鱗片" value={settlement.draft.names}
                  onChange={e => {
                    const names = e.target.value;
                    settlement.setDraft(d => ({...d,names}));
                  }} />
              </Field>
            )}
            <p className="hint">結算會核對場次並鎖定名單，每件物品售出後固定分成 8 份。</p>
            <div className="form-actions">
              <Button type="button" onClick={settlement.close}>取消</Button>
              <Button primary disabled={busy || settlement.draft.hasDrops === null || (settlement.draft.hasDrops && !settlement.draft.names.trim())}>確認結算</Button>
            </div>
          </form>
        </Modal>
      )}
      {templateSource && (
        <Modal
          title="儲存常用出團名單"
          onClose={templateDialog.close}
          explicitCloseOnly
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await templateDialog.submit(() => mutate(
                  "raidTemplate.save",
                  {
                    raidId: templateSource.id,
                    revision: templateSource.revision,
                    name: templateName,
                  },
                  "常用出團名單已儲存",
                ));
            }}
          >
            <Field
              label="範本名稱"
              required
              maxLength={60}
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
            />
            <p className="hint">
              儲存此團的八個位置。下次套用時優先選擇硬核，可自行調整。
            </p>
            <div className="form-actions">
              <Button primary disabled={busy}>
                儲存常用名單
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {draft && (
        <Modal
          title={
            draft.id && !data.me.admin ? "編輯出團 · 日期與副本" : step === 1
              ? "新增出團 · 日期與副本"
              : `${draft.id ? "編輯" : "安排"}出團 · 八人名單`
          }
          onClose={close}
          explicitCloseOnly
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const selectedTime = new FormData(e.currentTarget).get(
                "startsAt",
              );
              if (step === 1 && data.me.admin) {
                setDraft((current) => ({
                  ...current,
                  startsAt: selectedTime,
                  skipped: current.fromTemplate ? invalidSlots : 0,
                  slots: current.fromTemplate
                    ? current.slots.map((id) =>
                        eligibleIds.has(id) ? id : null,
                      )
                    : current.slots,
                }));
                setStep(2);
                return;
              }
              if (draftStale || invalidSlots || invalidRoles) return;
              const savedDay = selectedTime.slice(0,10);
              await raidDialog.submit(async () => {
                const saved = await mutate(
                  "raid.save",
                  {
                    id: draft.id,
                    revision: draft.revision,
                    submissionId: draft.id ? undefined : draft.submissionId,
                    dungeonId: draft.dungeonId,
                    ...(draft.id && !data.me.admin ? {} : {includeAll, slots: draft.slots}),
                    startsAt: new Date(
                      selectedTime + ":00+08:00",
                    ).toISOString(),
                  },
                  "出團排班已儲存",
                );
                if (saved) { setSelectedDay(savedDay); setScope("all"); }
                return saved;
              });
            }}
          >
            <div className="form-grid">
              <Field
                label="出團日期與時間（台灣）"
                type="datetime-local"
                name="startsAt"
                onInput={(e) => {
                  const value = e.currentTarget.value;
                  setDraft((current) => ({ ...current, startsAt: value }));
                }}
                onBlur={(e) => {
                  const value = e.currentTarget.value;
                  setDraft((current) => ({ ...current, startsAt: value }));
                }}
                required
                value={draft.startsAt}
                onChange={(e) =>
                  setDraft({ ...draft, startsAt: e.target.value })
                }
              />
              <Field label="副本名稱">
                <select
                  required
                  value={draft.dungeonId}
                  onChange={(e) =>
                    setDraft({ ...draft, dungeonId: e.target.value })
                  }
                >
                  <option value="">請選擇副本</option>
                  {data.dungeons.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <RaidWeekHint startsAt={startsAt} now={today} />
            {!data.me.admin && !draft.id && <Field label="開團角色">
              <select required value={draft.slots[0] || ""} onChange={e=>setDraft({...draft,slots:[e.target.value,...Array(7).fill(null)]})}>
                <option value="">{own.length ? "選擇自己的角色" : "請先到角色資訊新增角色"}</option>
                {own.map(c=><option key={c.id} disabled={!remaining(c)} value={c.id}>{c.name} · {availability(c).reservedBy || "剩 "+remaining(c)+" 場"}</option>)}
              </select>
            </Field>}
            {!data.dungeons.length && (
              <p className="hint">請先到管理後台建立副本。</p>
            )}
            {draft.id && !data.me.admin && (
              <>
                {originalRaid && <p className="raid-change-summary">原定 {raidTime(originalRaid)} · {originalRaid.dungeonName}</p>}
                <p>{draftMembers.filter(Boolean).map(c => c.name).join("、") || "目前尚無成員"}</p>
                <p className="hint">名單會保留。修改時間或副本後，原出席確認會失效，請重新發送預告。</p>
                {invalidSlots > 0 && <p role="alert">有成員無法參加這個場次，請重新選擇時間或副本。</p>}
                {invalidRoles && <p role="alert">{invalidRoles}</p>}
              </>
            )}
            {step === 2 && data.me.admin && (
              <>
                <p className="hint">
                  可先保留空位，系統會為缺少的職業預留名額。修改已通知的名單後，請重新按「預告通知」。
                </p>
                <RoleHint slots={draftMembers} />
                {draft.skipped > 0 && (
                  <p role="status">
                    常用名單有 {draft.skipped}{" "}
                    個位置的角色已失效或場次用完，已留空待補。
                  </p>
                )}
                {invalidSlots > 0 && (
                  <p role="alert">部分位置已無法出團，請清除或更換角色。</p>
                )}
                <div className="raid-editor-slots">
                  {draft.slots.map((id, i) => {
                    const c = draftMembers[i];
                    return (
                      <div key={i}>
                        <button
                          type="button"
                          title={memberHint(c)}
                          aria-label={`選擇位置 ${i + 1}`}
                          onClick={() => setPicker(i)}
                        >
                          {c ? (
                            <MemberCard
                              member={c}
                              nickname={nicknames.get(c.ownerId) || c.username}
                              guildOwners={guildOwners}
                              professions={data.professions}
                              subtitle={retainedSeat(id, i) ? "已排入此團" : `剩 ${remaining(c)} 場`}
                            />
                          ) : (
                            <>
                              <Plus size={18} />
                              <span>
                                {id ? "角色已失效，請重選" : "選擇角色"}
                              </span>
                            </>
                          )}
                        </button>
                        {id && (
                          <button
                            type="button"
                            aria-label={`清除位置 ${i + 1}`}
                            onClick={() =>
                              setDraft({
                                ...draft,
                                slots: draft.slots.map((x, j) =>
                                  j === i ? null : x,
                                ),
                              })
                            }
                          >
                            <X size={16} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            {draftStale && <p role="alert" className="error">排班已更新，請取消後重新開啟編輯。</p>}
            <div className="form-actions">
              <Button type="button" onClick={close}>
                取消
              </Button>
              <Button
                primary
                disabled={busy || draftStale || !dungeon || (!data.me.admin && !draft.id && (!draft.slots[0] || invalidSlots > 0)) || (step === 2 && (invalidSlots > 0 || !!invalidRoles))}
              >
                {step === 2 ? "儲存出團" : data.me.admin ? "建立並安排成員" : "開團招募"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {picker !== null && draft && (
        <CharacterPicker
          guildOwners={guildOwners}
          data={data}
          available={available}
          startsAt={startsAt}
          availability={c => seatAvailability(c,draftMembers,picker,availability(c))}
          slots={draft.slots}
          index={picker}
          onClose={() => setPicker(null)}
          onPick={(id) => {
            setDraft({
              ...draft,
              slots: draft.slots.map((x, i) => (i === picker ? id : x)),
            });
            setPicker(null);
          }}
        >
          <RaidWeekHint startsAt={startsAt} now={today} />
          <RoleHint slots={draftMembers} />
        </CharacterPicker>
      )}
    </div>
  );
}
