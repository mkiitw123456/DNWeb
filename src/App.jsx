import PageBoundary from "./PageBoundary.jsx";
import { brandLogo } from "./brandAssets.js";
import { watchRaids } from "./watchRaids.js";
import { SeasonBadge, SeasonProvider, SeasonTrim, seasonStyle, useGuildSeason } from "./SeasonTheme.jsx";
import { FpsBadge } from "./Performance.jsx";
import {changeView} from "./changeView.js";
import { applySeatPatch, applyCharacterPatch } from "./guildPatches.js";
import { useStarRewards } from "./StarRewards.jsx";
import { notify, useFeedback } from "./FeedbackHost.jsx";
import StarLoading from "./StarLoading.jsx";
import SettingsPanel from "./SettingsPanel.jsx";
import ThemeSettings, { applyTheme, loadTheme } from "./ThemeSettings.jsx";
import DiscordSetup from "./DiscordSetup.jsx";
import GuidedTour from "./GuidedTour.jsx";
import "./personalization.css";
import { apiRequest, initialSession, performRequest, trackWrite } from "./api.js";
import useCharacterSaves from "./useCharacterSaves.js";
import { RecordDraftContext } from "./useRecordEditor.js";
import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  lazy,
  Suspense,
} from "react";
import {
  Coins,
  Gift,
  CalendarDays,
  Compass,
  Castle,
  Trophy,
  UsersRound,
  Settings,
  ShieldCheck,
  LogOut,
  ChevronRight,
} from "lucide-react";
import { Button, Field, FormErrorContext, Modal } from "./ui.jsx";
const Competitions = lazy(() => import("./Competitions.jsx"));
const Plaza = lazy(() => import("./Plaza.jsx"));
const Casino = lazy(() => import("./Casino.jsx"));
const Racecourse = lazy(() => import("./Racecourse.jsx"));
function preloadablePage(load) {
  let ready;
  let Fallback = lazy(load);
  function Page(props) {
    const Component = ready || Fallback;
    return <Component {...props} />;
  }
  Page.resetModule = () => { ready = undefined; Fallback = lazy(load); };
  Page.preload = async () => { ready = (await load()).default; };
  return Page;
}
const Characters = preloadablePage(() => import("./Characters.jsx"));
const Admin = preloadablePage(() => import("./Admin.jsx"));
const Dividends = preloadablePage(() => import("./Dividends.jsx"));
const Raids = preloadablePage(() => import("./Raids.jsx"));
const Raffle = preloadablePage(() => import("./Raffle.jsx"));
const pages = {raffle:Raffle, characters:Characters, raids:Raids, admin:Admin, dividends:Dividends};
import Lobby from "./Lobby.jsx";

function duplicateWrite(pending, type, payload) {
  const target = payload.id ?? payload.channel ?? payload.createKey ?? payload.submissionId ?? "";
  const last = pending.findLast((w) => w.type === type && w.target === target &&
    (type !== "raid.seat" || w.seat.index === payload.index));
  if (!last) return false;
  // A changed value can be submitted while the previous edit is being saved.
  // Creates, deletions and other one-shot actions only run once per target.
  const editable =
    type === "profile.nickname" || type === "profile.playTimes" ||
    type === "discordSettings.save" ||
    type === "webhook.save" ||
    (type.endsWith(".save") && !!payload.id);
  return !editable || last.signature === JSON.stringify(payload);
}
function pendingRecord(type, payload) {
  if (!payload.id) return null;
  const editors = {
    "character.save": ["characters", ["name", "professionId", "gear"]],
    "dungeon.save": ["dungeons", ["name", "max"]],
    "profession.save": ["professions", ["name", "discordEmoji"]],
    "quantityType.save": ["quantityTypes", ["name"]],
  };
  const editor = editors[type];
  if (!editor) return null;
  const [collection, keys] = editor;
  const fields = Object.fromEntries(keys.filter(key => payload[key] !== undefined)
    .map(key => [key, key === "max" ? Number(payload[key]) : payload[key]]));
  return { collection, fields };
}
const hiddenPages = new Set(["competitions", "plaza"]);

export default function App() {
  const [confirmed, setData] = useState(null),
    [loading, setLoading] = useState(true),
    [requestedPage, setPage] = useState("lobby"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [pendingWrites, setPendingWrites] = useState([]);
  const data = useMemo(() => {
    if (!confirmed) return confirmed;
    let preview = confirmed;
    for (const write of pendingWrites) {
      if (write.actor !== confirmed.me.id) continue;
      if (write.profile) preview = { ...preview, me: { ...preview.me, ...write.profile } };
      if (write.record) {
        const { collection, fields } = write.record;
        preview = { ...preview, [collection]: preview[collection].map(row =>
          row.id === write.target ? { ...row, ...fields,
            ...(fields.gear ? {gear:{...row.gear,...fields.gear}} : {}) } : row) };
      }
    }
    return preview;
  }, [confirmed, pendingWrites]);
  const season = useGuildSeason(data?.season);
  const page = data?.raidOnly
    ? (["settings","raids","dividends"].includes(requestedPage) ? requestedPage : "characters")
    : hiddenPages.has(requestedPage) ? "lobby" : requestedPage;
  const { sync: syncStars } = useStarRewards();
  const starMember = data?.activity?.member;
  useEffect(() => {
    syncStars(data?.me.id ?? null, starMember?.total, starMember?.lastRecordAt, !data?.raidOnly);
  }, [data?.me.id, data?.raidOnly, starMember?.total, starMember?.lastRecordAt, syncStars]);
  const lock = useRef(false);
  const revision = useRef(0);
  const refreshShell = useRef(null);
  const currentPage = useRef(page);
  currentPage.current = page;
  const latestData = useRef(null);
  latestData.current = data;
  const needsPanel = data?.compact && (page === "admin" ||
    (["characters","raids"].includes(page) && !data.loadedPanels?.[page]));
  const panelScope = useRef(null);
  panelScope.current = data?.storage === "Supabase" && (page === "raids" || (!data.raidOnly && page === "characters"))
    ? {page, memberId:data.me.id, admin:!!data.me.admin} : null;
  const tail = useRef(Promise.resolve());
  const writes = useRef([]);
  const authVersion = useRef(0);
  const sessionMember = useRef(null);
  const generation = authVersion.current;
  const editorDrafts = useMemo(
    () => ({
      records: new Map(),
      isCurrent: () => authVersion.current === generation,
    }),
    [generation],
  );
  const invalidate = useCallback((expected) => {
    if (authVersion.current !== expected) return;
    authVersion.current++;
    sessionMember.current = null;
    revision.current++;
    setData(null);
  }, []);
  const onUnauthorized = useCallback(
    () => invalidate(generation),
    [generation, invalidate],
  );
  const enqueueWrite = useCallback((work) => {
    const result = tail.current.then(work);
    tail.current = result.catch(() => {});
    return result;
  }, []);
  const memberCharacterSaved = useRef(null);
  const characterSaves = useCharacterSaves(
    setData,
    revision,
    refreshShell,
    enqueueWrite,
    {
      memberCharacterSaved,
      ask: (...args) => ask(...args),
      memberId: data?.me.id,
      isCurrent: () => authVersion.current === generation,
      onUnauthorized,
    },
  );
  const { hasPending } = characterSaves;
  const isSaving = (type, payload = {}) =>
    busy || duplicateWrite(pendingWrites, type, payload);
  const [confirmation, setConfirmation] = useState(null);
  const [registering, setRegistering] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false),
    [discordOpen, setDiscordOpen] = useState(false),
    [tourOpen, setTourOpen] = useState(false);
  useEffect(() => {
    applyTheme(loadTheme(data?.me.id || "guest"));
  }, [data?.me.id]);
  const [sessionChecked, setSessionChecked] = useState(false);
  const ask = (message, labels) =>
    new Promise((resolve) => setConfirmation({ message, resolve, labels }));
  const answer = (value) => {
    confirmation.resolve(value);
    setConfirmation(null);
  };
  const request = apiRequest;
  useEffect(() => {
    let live = true;
    const refresh = (initial = false, scope = panelScope.current, raidId = null, light = false) => {
      if (
        lock.current ||
        writes.current.length ||
        hasPending.current ||
        (initial !== true && document.hidden)
      )
        return;
      const current = ++revision.current;
      const expected = authVersion.current;
      const oneRaid = scope?.page === "raids" && raidId &&
        latestData.current?.raids?.some(r=>r.id === raidId) ? raidId : undefined;
      return (initial === true ? initialSession : scope
        ? request("guildPanel.state",{page:scope.page,raidId:oneRaid})
        : request("state",light ? {lobby:true} : {}))
        .then((d) => {
          if (live && current === revision.current) {
            if (d?.raidPatch) {
              if (d.memberId !== scope.memberId || d.admin !== scope.admin ||
                  !!d.limited !== !!latestData.current?.raidOnly) return refresh(false,null);
              setData(previous => previous?.me.id !== d.memberId ? previous : {
                ...previous, season:d.season ?? previous.season, raids:previous.raids.map(r=>r.id === d.raidPatch.id &&
                  r.revision <= d.raidPatch.revision ? d.raidPatch : r)
              });
              return;
            }
            if (d?.panel) {
              if (d.memberId !== scope.memberId || d.admin !== scope.admin ||
                  !!d.limited !== !!latestData.current?.raidOnly) return refresh(false,null);
              setData(previous => previous?.me.id === d.memberId ? {
                ...previous,...d.panel,me:{...previous.me,...d.profilePatch},
                loadedPanels:{...previous.loadedPanels,[scope.page]:true},
              } : previous);
              return;
            }
            const memberId = d?.me?.id ?? null;
            if (sessionMember.current !== memberId) {
              authVersion.current++;
              sessionMember.current = memberId;
            }
            setData(previous => previous && d && previous.me.id === d.me.id && previous.me.admin === d.me.admin && !d.raidOnly && !previous.raidOnly
              ? d.compact ? {...previous,season:d.season ?? previous.season,me:{...previous.me,...d.me},users:previous.compact ? d.users : previous.users}
                : { ...d, activity: d.activity ?? previous.activity } : d);
            setSessionChecked(true);
          }
        })
        .then(() => live && current === revision.current ? true : undefined)
        .catch((e) => {
          if (live && current === revision.current) {
            if (scope && e.status === 403) return refresh(false,null);
            if (e.status === 401) {
              invalidate(expected);
              setSessionChecked(true);
            }
            if (e.message !== "請先登入") setError(e.message);
          }
          return false;
        })
        .finally(() => {
          if (live) setLoading(false);
        });
    };
    refreshShell.current = refresh;
    refresh(true);
    let lastPoll = Date.now();
    const poll = () => {
      if (document.hidden || Date.now() - lastPoll < 60000) return;
      lastPoll = Date.now();
      refresh(false, panelScope.current, null,
        ["lobby","settings","raffle","dividends"].includes(currentPage.current));
    };
    const timer = setInterval(poll, 300000);
    window.addEventListener("focus", poll);
    return () => {
      live = false;
      refreshShell.current = null;
      clearInterval(timer);
      window.removeEventListener("focus", poll);
    };
  }, [request, hasPending, invalidate]);
  useEffect(() => {
    if (page !== "raids" || !data?.me.id) return;
    return watchRaids(id => refreshShell.current?.(false,panelScope.current,id));
  }, [page, data?.me.id]);
  useEffect(() => {
    if (!data?.me.id || data.storage !== "Supabase" || data.raidOnly ||
      !(page === "characters" || (page === "admin" && data.compact))) return;
    let stopped = false, retry;
    async function enter() {
      const result = await refreshShell.current?.();
      if (!stopped && result === undefined) retry = setTimeout(enter,300);
    }
    enter();
    return () => { stopped = true; clearTimeout(retry); };
  }, [page, data?.me.id, data?.storage, data?.raidOnly, data?.compact]);
  useFeedback(error);
  async function mutate(type, payload, message = "已儲存", precedingSeat = null) {
    if (
      authVersion.current !== generation ||
      lock.current ||
      duplicateWrite(writes.current, type, payload)
    )
      return false;
    const auth = type === "login" || type === "register";
    if (auth) {
      lock.current = true;
      setBusy(true);
    }
    const version = authVersion.current;
    const ticket = {
      type,
      target: payload.id ?? payload.channel ?? payload.createKey ?? payload.submissionId ?? "",
      signature: JSON.stringify(payload),
      actor: data?.me.id,
      profile: type === "profile.nickname" ? { nickname: payload.nickname.trim() }
        : type === "profile.playTimes" && (!payload.ownerId || payload.ownerId === data.me.id) ? {playTimes:payload.days}
        : type === "onboarding.tourComplete" ? { tourCompleted: true }
        : type === "onboarding.discordSkip" ? { discordSetupDone: true } : null,
      record: pendingRecord(type, payload),
      seat: type === "raid.seat" ? {...payload, receipt:{revision:null}} : undefined,
    };
    writes.current = [...writes.current, ticket];
    setPendingWrites(writes.current);
    revision.current++;
    setError("");
    const confirmGearDrafts = type === "character.save" && payload.id
      ? characterSaves.captureGearDrafts(payload.id, payload.gear) : null;
    characterSaves.flush();
    let reconcile = false;
    try {
      return await trackWrite(type, () => enqueueWrite(async () => {
        if (authVersion.current !== version) return false;
        const partial = type === "raid.seat" || (type === "character.save" && payload.id);
        // Link consecutive seat edits to the actual revision acknowledged by the server.
        // An intervening admin edit still conflicts; a rejected predecessor stops the chain.
        if (precedingSeat && precedingSeat.revision == null)
          throw Object.assign(new Error("前一個席次未儲存，請確認名單後再調整。"), {status:409});
        const body = precedingSeat ? {...payload,revision:precedingSeat.revision} : payload;
        let next;
        let requestBody = partial ? {...body, partial:true} : body;
        for (;;) {
          try {
            next = await performRequest(type, requestBody);
            break;
          } catch (error) {
            const review = error.raidSettlementReview;
            if (type !== "raid.settle" || !Array.isArray(review)) throw error;
            const names = review.map(item => item.name + "（已用 " + item.used + " 場）").join("、");
            const prompt = names ? names + " 已登記場次。略過這些角色，只扣其餘團員並完成結算？"
              : "場次已再次變動，現在全員都可以扣場。確定重新結算？";
            if (!await ask(prompt) || authVersion.current !== version) return false;
            requestBody = {...body, skipUsed:Object.fromEntries(review.map(item => [item.id,item.used]))};
          }
        }
        if (ticket.seat) ticket.seat.receipt.revision = next?.seatPatch?.revision ??
          next?.raids?.find(raid => raid.id === payload.id)?.revision;
        if (authVersion.current !== version) return false;
        revision.current++;
        if (type === "register" && next.review === "pending") {
          setError("申請已送出，請等管理員審核通過後再登入。");
          return true;
        }
        if (auth) {
          authVersion.current++;
          sessionMember.current = next.me.id;
        }
        if (type === "character.delete") characterSaves.forget(payload.id);
        confirmGearDrafts?.();
        if (next?.characterPatch) memberCharacterSaved.current?.(next.characterPatch);
        setData((current) => {
          if (next?.memberPlayTimesPatch) return current;
          if (next?.profilePatch) return current && {...current,me:{...current.me,...next.profilePatch}};
          if (next?.raidPatches || next?.raidPatch) {
            const patches = next.raidPatches ?? [next.raidPatch];
            return current && {...current, raids:current.raids.map(r =>
              patches.find(patch => patch.id === r.id && r.revision <= patch.revision) ?? r)};
          }
          if (next?.seatPatch) return current && applySeatPatch(current, next.seatPatch);
          if (next?.characterPatch) return current && applyCharacterPatch(current, next.characterPatch);
          if (
            !next ||
            !current ||
            current.me.id !== next.me.id ||
            current.me.admin !== next.me.admin
          )
            return next;
          return { ...next, activity: next.activity ?? current.activity };
        });
        notify(message);
        return next || true;
      }));
    } catch (e) {
      if (authVersion.current !== version) return false;
      if (e.status === 401) invalidate(version);
      reconcile = !auth && (!e.status || e.status >= 500 || (type.startsWith("raid.") && [403,404,409].includes(e.status)));
      if (auth) setError(e.message);
      else notify(e.message, "error");
      return false;
    } finally {
      writes.current = writes.current.filter((w) => w !== ticket);
      setPendingWrites(writes.current);
      if (auth) {
        lock.current = false;
        setBusy(false);
      }
      if (reconcile) tail.current.then(() => refreshShell.current?.());
    }
  }
  const shellSaving = pendingWrites.length > 0;
  useEffect(() => {
    if (!shellSaving) return;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [shellSaving]);
  const onActivityChange = useCallback(
    (activity) => {
      // An activity mutation may complete while an older shell refresh is in flight.
      if (authVersion.current !== generation) return;
      revision.current++;
      setData((current) => {
        if (!current || authVersion.current !== generation) return current;
        if (typeof activity === "function") {
          const next = activity(current.activity);
          return next === current.activity ? current : { ...current, activity: next };
        }
        if (activity === null) return { ...current, activity: null };
        if (
          current.me.id !== activity?.member?.memberId ||
          (activity.adminConfig && !current.me.admin)
        )
          return current;
        return { ...current, activity };
      });
    },
    [generation],
  );
  const shared = {
    data,
    mutate,
    busy,
    isSaving,
    ask,
    request,
    onUnauthorized,
    onActivityChange,
  };
  const discordNeeded =
    data &&
    !data.me.discordSetupDone &&
    !data.me.discordId &&
    !data.me.discordPendingId;
  const tourNeeded = data && !data.me.tourCompleted;
  if (loading) return <StarLoading />;
  if (!data && !sessionChecked)
    return (
      <div className="session-loading">
        <h1>暫時無法恢復連線</h1>
        <p>{error || "請檢查網路連線後再試一次。"}</p>
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              setData(await request());
              setSessionChecked(true);
            } catch (e) {
              if (e.status === 401) setSessionChecked(true);
              else setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "重新連線中…" : "重新連線"}
        </Button>
      </div>
    );
  if (!data)
    return (
      <main className="login session-enter" aria-busy={busy} data-season={season.id} style={seasonStyle(season)}>
        <SeasonTrim theme={season} />
        {busy && (
          <StarLoading
            overlay
            message={
              registering
                ? "正在建立你的冒險者帳號…"
                : "正在登入，星光為你引路…"
            }
          />
        )}
        <div className="login-brand brand">
          <img
            className="brand-logo"
            src={brandLogo}
            alt="DDStar 公會標誌"
            width="40"
            height="40"
          />
          <strong>DDStar</strong>
          <SeasonBadge theme={season} />
        </div>
        <section>
          <h1>{registering ? "建立帳號" : "歡迎回來"}</h1>
          <p>
            {registering
              ? "填寫帳號、密碼和公會 Discord 名稱，管理員審核通過後即可登入。"
              : "登入，準備下一場冒險。"}
          </p>
          <form
            key={registering ? "register" : "login"}
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              if (
                await mutate(
                  registering ? "register" : "login",
                  Object.fromEntries(form),
                  registering ? "註冊申請已送出" : "登入成功",
                )
              ) {
                setPage("lobby");
                setRegistering(false);
              }
            }}
          >
            <Field
              label="帳號"
              name="username"
              autoComplete="username"
              maxLength={30}
              required
            />
            {registering && <Field label="公會 Discord 名稱" name="discordName" maxLength={80} required />}
            <Field
              label="密碼"
              name="password"
              type="password"
              autoComplete={registering ? "new-password" : "current-password"}
              maxLength={128}
              required
            />
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <Button primary disabled={busy}>
              {busy
                ? registering
                  ? "註冊中…"
                  : "登入中…"
                : registering
                  ? "送出審核申請"
                  : "登入 DDStar"}
              <ChevronRight size={18} />
            </Button>
          </form>
          <Button
            type="button"
            disabled={busy}
            onClick={() => {
              setRegistering(!registering);
              setError("");
            }}
          >
            {registering ? "已有帳號？返回登入" : "註冊帳號"}
          </Button>
          <small>保持登入，下次開啟即可繼續使用。</small>
        </section>
      </main>
    );
  const nav = [
    ["lobby", "冒險大廳", Compass],
    ["plaza", "公會宅邸", Castle],
    ["characters", "角色資訊", UsersRound],
    ["competitions", "比賽", Trophy],
    ["raids", "出團排班", CalendarDays],
    ["dividends", "分紅區", Coins],
    ["raffle", "抽獎專區", Gift],
  ];
  return (
    <FormErrorContext.Provider value={error}>
      <SeasonProvider value={season}>
      <div className="app" data-season={season.id} style={seasonStyle(season)}>
        <SeasonTrim theme={season} />
        <FpsBadge />
        <aside className="sidebar">
          <div className="brand">
            <img
              className="brand-logo"
              src={brandLogo}
              alt="DDStar 公會標誌"
              width="40"
              height="40"
            />
            <strong>DDStar</strong>
            <SeasonBadge theme={season} />
          </div>
          <nav aria-label="主要導覽">
            {nav.filter(([id]) => !hiddenPages.has(id) && (!data.raidOnly || ["characters","raids","dividends"].includes(id))).map(([id, label, Icon]) => (
              <button
                key={id}
                className={page === id ? "active" : ""}
                aria-current={page === id ? "page" : undefined}
                onClick={() => {
                  if (page === id) return;
                  changeView(() => setPage(id), pages[id]?.preload);
                }}
              >
                <Icon size={19} strokeWidth={1.7} />
                {label}
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="personal-preferences" data-tour="preferences">
              <button
                className={page === "settings" ? "active" : ""}
                aria-current={page === "settings" ? "page" : undefined}
                onClick={() => changeView(() => setPage("settings"))}
              >
                <Settings size={19} />
                設定
              </button>
            </div>
            {data.me.admin && (
              <button
                className={page === "admin" ? "active" : ""}
                aria-current={page === "admin" ? "page" : undefined}
                aria-label="管理後台"
                onClick={() => changeView(() => setPage("admin"), Admin.preload)}
              >
                <ShieldCheck size={19} strokeWidth={1.7} />
                管理後台
              </button>
            )}
            <div className="user">
              <span className="avatar">
                {(data.me.nickname || data.me.username)[0]}
              </span>
              <div>
                {data.me.nickname || data.me.username}
                <small>{data.me.admin ? "管理員" : "公會成員"}</small>
              </div>
              <button
                aria-label="登出"
                disabled={busy}
                onClick={async () => {
                  if (lock.current) return;
                  lock.current = true;
                  revision.current++;
                  setBusy(true);
                  try {
                    characterSaves.flush();
                    await enqueueWrite(() => request("logout"));
                    authVersion.current++;
                    sessionMember.current = null;
                    setPage("lobby");
                    setData(null);
                    setError("");
                  } catch (e) {
                    setError(e.message);
                  } finally {
                    lock.current = false;
                    setBusy(false);
                  }
                }}
              >
                <LogOut size={17} />
              </button>
            </div>
            <small className="storage">edit by MrAirWolf</small>
          </div>
        </aside>
        <main className="main">
          {!data.raidOnly && (
            <p className="motion-help">
              抽卡沒動畫？請到網站「設定 → 抽卡動畫」選「完整動畫」。魚缸沒動畫？在 Windows 11 的「設定 → 協助工具 → 視覺效果」開啟「動畫效果」。魚缸若已暫停，按「播放魚群」。
            </p>
          )}
          <div key={`${data.me.id}/${page}`} className="view-transition">
            <RecordDraftContext.Provider value={editorDrafts}>
              <PageBoundary resetModule={pages[page]?.resetModule}>
              <Suspense fallback={<div className="loading">正在開啟頁面…</div>}>
                {needsPanel ? <div className="loading" role="status">
                  {error ? <>{error} <Button onClick={()=>{setError("");refreshShell.current?.();}}>重試</Button></> : "正在取得分頁資料…"}
                </div> : page === "lobby" ? (
                  <Lobby
                    data={data}
                    request={request}
                    onUnauthorized={onUnauthorized}
                    onActivityChange={onActivityChange}
                    mutate={mutate}
                    isSaving={isSaving}
                  />
                ) : page === "settings" ? (
                  <SettingsPanel
                    me={data.me}
                    limited={data.raidOnly}
                    mutate={mutate}
                    busy={busy}
                    isSaving={isSaving}
                    onTheme={() => setThemeOpen(true)}
                    onDiscord={() => setDiscordOpen(true)}
                    onTour={() => setTourOpen(true)}
                  />
                ) : page === "competitions" ? (
                  <Competitions me={data.me} request={request} onUnauthorized={onUnauthorized} />
                ) : page === "plaza" ? (
                  <Plaza me={data.me} onActivityChange={onActivityChange} />
                ) : page === "casino" ? (
                  <Casino
                    me={data.me}
                    request={request}
                    onUnauthorized={onUnauthorized}
                  />
                ) : page === "racecourse" ? (
                  <Racecourse />
                ) : page === "characters" ? (
                  <Characters
                    {...shared}
                    pendingChanges={characterSaves.pending}
                    failedChanges={characterSaves.failed}
                    retry={characterSaves.retry}
                    change={characterSaves.change}
                    memberCharacterSaved={memberCharacterSaved}
                  />
                ) : page === "raffle" ? (
                  <Raffle me={data.me} users={data.users} ask={ask} />
                ) : page === "dividends" ? (
                  <Dividends {...shared} />
                ) : page === "raids" ? (
                  <Raids {...shared} pendingSeats={pendingWrites.filter(w => w.seat).map(w => w.seat)} />
                ) : page === "admin" && data.me.admin ? (
                  <Admin {...shared} />
                ) : null}
              </Suspense>
              </PageBoundary>
            </RecordDraftContext.Provider>
          </div>
        </main>
        {themeOpen && (
          <ThemeSettings
            userId={data.me.id}
            onClose={() => setThemeOpen(false)}
          />
        )}
        {(discordOpen || (!data.raidOnly && discordNeeded)) && (
          <DiscordSetup {...shared} onClose={() => setDiscordOpen(false)} />
        )}
        {!data.raidOnly && !discordOpen && !discordNeeded && (tourOpen || tourNeeded) && (
          <GuidedTour
            setPage={setPage}
            busy={busy}
            onFinish={async () => {
              setTourOpen(false);
              await mutate("onboarding.tourComplete", {}, "可隨時重新開啟導覽");
            }}
          />
        )}
        {confirmation && (
          <Modal title="確認操作" onClose={() => answer(false)}>
            <p>{confirmation.message}</p>
            <div className="form-actions">
              <Button onClick={() => answer(false)}>{confirmation.labels?.no || "取消"}</Button>
              <Button primary onClick={() => answer(true)}>
                {confirmation.labels?.yes || "確認"}
              </Button>
            </div>
          </Modal>
        )}
      </div>
      </SeasonProvider>
    </FormErrorContext.Provider>
  );
}
