import SeasonSettings from "./SeasonSettings.jsx";
import Traffic from "./Traffic.jsx";
import Engagement from "./Engagement.jsx";
import StarBalances from "./StarBalances.jsx";
import AccountReviews from "./AccountReviews.jsx";
import OverlayLicenses from "./OverlayLicenses.jsx";
import { useFeedback } from "./FeedbackHost.jsx";
import ActivityAdmin from "./ActivityAdmin.jsx";
import { matchesContent } from "./activity-calendar.js";
import useRecordEditor from "./useRecordEditor.js";
import { useState, useEffect, useCallback, useRef } from "react";
import useActivityConfigEditor from "./useActivityConfigEditor.js";
import { Plus, SquarePen, Trash2 } from "lucide-react";
import Professions from "./Professions.jsx";
import DiscordSettings from "./DiscordSettings.jsx";
import QuantityTypes from "./QuantityTypes.jsx";
import "./guild-games.css";
import {
  Heading,
  Button,
  Field,
  NumberField,
  Modal,
  FormActions,
} from "./ui.jsx";
export default function Admin({
  data,
  mutate,
  busy,
  isSaving,
  ask,
  request,
  onUnauthorized,
  onActivityChange,
}) {
  const [activity, setActivity] = useState(data.activity || null),
    [activityError, setActivityError] = useState("");
  useFeedback(activityError);
  const [deleting, setDeleting] = useState(null),
    [deleteName, setDeleteName] = useState("");
  const activityRevision = useRef(0);
  const refreshActivity = useCallback(async () => {
    const sequence = ++activityRevision.current;
    const v = await request("activity.state");
    if (sequence === activityRevision.current) {
      setActivity(v);
      onActivityChange(v);
    }
    return v;
  }, [request, onActivityChange]);
  const configEditor = useActivityConfigEditor(activity?.adminConfig, request, (adminConfig) => {
    activityRevision.current++;
    setActivity((view) => ({ ...view, adminConfig }));
    // The next lobby visit fetches playable activities under the new rule version.
    onActivityChange(null);
  }, onUnauthorized);
  const [tab, setTab] = useState("users"),
    [memberSearch, setMemberSearch] = useState(""),
    [url, setUrl] = useState("");
  const [resetting, setResetting] = useState(null);
  async function resetRuns(id) {
    if (resetting) return;
    setResetting(id);
    try {
      const {name,count,stamp} = await request("dungeon.resetPreview.state",{id});
      if (await ask("確定將「" + name + "」所有角色的本週已用場次歸零？目前有 " +
        count + " 個角色已使用場次。原有排班仍會保留並占用場次，其他副本不受影響。")) {
        await mutate("dungeon.resetRuns",{id,stamp},name + " 全員場次已歸零");
      }
    } catch (e) {
      if (e.status === 401) onUnauthorized();
      else setActivityError(e.message);
    } finally {
      setResetting(null);
    }
  }
  const [queue,setQueue] = useState(null);
  const pending = queue?.source === data.users ? queue.pending : data.users.filter(u => u.review === "pending");
  useEffect(() => {
    let live = true, loading = false;
    async function refresh() {
      if (document.hidden || loading) return;
      loading = true;
      try {
        const {pending} = await request("accountReviews.state");
        if (live) setQueue({source:data.users,pending});
      } catch (e) {
        if (live && e.status === 401) onUnauthorized();
        else if (live) setQueue(previous => ({source:data.users,pending:previous?.source === data.users
          ? previous.pending : data.users.filter(u => u.review === "pending"), error:e.message}));
      } finally { loading = false; }
    }
    refresh();
    const timer = setInterval(refresh,30000);
    document.addEventListener("visibilitychange",refresh);
    window.addEventListener("focus",refresh);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange",refresh);
      window.removeEventListener("focus",refresh);
    };
  },[data.users,request,onUnauthorized]);
  const editorType = tab === "users" ? "user.save" : "dungeon.save";
  const { editing, setEditing, openEditor, saveEditor } = useRecordEditor(editorType);
  useEffect(() => {
    if (!activity?.adminConfig && (tab === "activities" || tab === "quiz"))
      refreshActivity().catch((e) => {
        setActivityError(e.message);
        if (e.status === 401) onUnauthorized();
      });
  }, [tab, activity, refreshActivity, onUnauthorized]);
  const visibleMembers =
    tab === "users" && memberSearch.trim()
      ? data.users.filter((u) =>
          [u.username, u.nickname, u.discordId].some((value) =>
            matchesContent(value, memberSearch),
          ),
        )
      : data.users;
  return (
    <>
      <Heading title="管理後台" description="管理公會成員、副本與職業圖示" />
      <div className="tabs">
        {[
          ["users", "成員帳號"],
          ["reviews", `人工審核（${pending.length}）`],
          ["stars", "星星管理"],
          ["activities", "活動管理"],
          ["season", "季節與節慶"],
          ["quiz", "快問快答"],
          ["dungeons", "副本設定"],
          ["professions", "職業清單"],
          ["quantities", "數量項目"],
          ["discord", "Discord 通知"],
          ["engagement", "活躍度"],
          ["traffic", "流量分析"],
          ["licenses", "軟體授權碼"],
        ].map(([id, name]) => (
          <button
            className={tab === id ? "active" : ""}
            aria-pressed={tab === id}
            key={id}
            onClick={() => {
              setTab(id);
              openEditor(null);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {tab === "season" ? <SeasonSettings settings={data.season} mutate={mutate} isSaving={isSaving}/> : tab === "traffic" ? <Traffic request={request}/> : tab === "engagement" ? <Engagement request={request} onUnauthorized={onUnauthorized}/> : tab === "stars" ? <StarBalances users={data.users} request={request} onSelfChange={refreshActivity} selfId={data.me.id}/> : tab === "reviews" ? <AccountReviews pending={pending} error={queue?.source === data.users && queue.error} request={request} mutate={mutate} ask={ask}/> : tab === "licenses" ? <OverlayLicenses /> : tab === "activities" || tab === "quiz" ? (
        configEditor.draft ? (
          <ActivityAdmin
            key={tab}
            mode={tab}
            request={request}
            editor={configEditor}
            users={data.users}
            refresh={refreshActivity}
            onUnauthorized={onUnauthorized}
          />
        ) : (
          <p>{activityError || "正在讀取活動設定…"}</p>
        )
      ) : tab === "users" ? (
        <section className="admin-panel">
          <div className="section-title">
            <h2>成員帳號</h2>
            <Button
              primary
              onClick={() =>
                openEditor({
                  username: "",
                  password: "",
                  discordId: "",
                  active: true,
                })
              }
            >
              <Plus size={17} />
              建立帳號
            </Button>
          </div>
          <Field
            label="搜尋成員"
            type="search"
            value={memberSearch}
            placeholder="帳號、暱稱或 Discord ID"
            onChange={(e) => setMemberSearch(e.target.value)}
          />
          <div className="admin-rows">
            {visibleMembers.map((u) => (
              <div className="admin-row" key={u.id}>
                <span className="avatar">{u.username[0]}</span>
                <div>
                  <strong>{u.username}</strong>
                  {u.nickname && u.nickname !== u.username && (
                    <small>{u.nickname}</small>
                  )}
                  <small>
                    {u.discordId
                      ? `Discord · ${u.discordId}`
                      : "尚未設定 Discord ID"}
                  </small>
                </div>
                <span className="muted">
                  {u.review === "pending" ? "待審核" : u.review === "rejected" ? "未通過" : u.admin ? "管理員" : u.active ? "使用中" : "已停用"}
                </span>
                <Button
                  disabled={["pending","rejected"].includes(u.review) || (u.admin && !data.canDelegate)}
                  aria-label={`編輯帳號 ${u.username}`}
                  onClick={() => openEditor({ ...u, password: "" })}
                >
                  <SquarePen size={16} />
                  編輯
                </Button>
                {u.id !== data.me.id &&
                  u.id !== data.adminOwnerId &&
                  (!u.admin || data.canDelegate) && (
                    <Button
                      disabled={isSaving("user.delete", { id: u.id })}
                      aria-label={`刪除帳號 ${u.username}`}
                      onClick={() => {
                        setDeleting(u);
                        setDeleteName("");
                      }}
                    >
                      <Trash2 size={15} />
                      刪除
                    </Button>
                  )}
                {data.canDelegate && u.id !== data.me.id && u.active && u.review === "approved" && (
                  <Button
                    disabled={isSaving("user.role", { id: u.id })}
                    onClick={async () => {
                      if (
                        await ask(
                          `確定${u.admin ? "撤銷" : "授予"} ${u.username} 的管理員權限？`,
                        )
                      )
                        mutate(
                          "user.role",
                          { id: u.id, admin: !u.admin },
                          "管理員權限已更新",
                        );
                    }}
                  >
                    {u.admin ? "撤銷管理員" : "設為管理員"}
                  </Button>
                )}
              </div>
            ))}
            {!visibleMembers.length && (
              <p role="status" className="muted">
                找不到符合的成員。
              </p>
            )}
          </div>
          <p className="hint">
            停用保留資料；刪除則永久移除帳號、角色、活動積分與紀錄。其他成員的歷史分帳保留金額並匿名處理。
          </p>
          {data.pendingUserDeletions > 0 && (
            <p className="error">
              有 {data.pendingUserDeletions} 筆背景清理尚未完成。
              <Button
                onClick={async () => {
                  try {
                    await request("maintenance.retryDeletions", {});
                    await mutate("state", {}, "資料清理完成");
                  } catch (e) {
                    setActivityError(e.message);
                  }
                }}
              >
                重試清理
              </Button>
              {activityError}
            </p>
          )}
        </section>
      ) : tab === "dungeons" ? (
        <section className="admin-panel">
          <div className="section-title">
            <h2>副本清單</h2>
            <Button primary onClick={() => openEditor({ name: "", max: 7 })}>
              <Plus size={17} />
              新增副本
            </Button>
          </div>
          <p className="hint">
            每週六早上 09:00 重置。調低上限時，超過上限的已完成次數會同步調整。
          </p>
          {data.dungeons.map((d) => (
            <div className="admin-row dungeon-settings-row" key={d.id}>
              <strong>{d.name}</strong>
              <span className="muted">每週 {d.max} 場</span>
              <Button disabled={!!resetting || isSaving("dungeon.save", {id:d.id})}
                aria-label={"全員場次歸零 " + d.name} onClick={() => resetRuns(d.id)}>
                {resetting === d.id ? "核對中…" : "全員場次歸零"}
              </Button>
              <Button
                aria-label={`編輯副本 ${d.name}`}
                onClick={() => openEditor({ ...d })}
              >
                <SquarePen size={16} />
              </Button>
              <Button
                aria-label={`刪除副本 ${d.name}`}
                disabled={isSaving("dungeon.delete", { id: d.id })}
                onClick={async () => {
                  if (await ask("刪除副本及所有角色對應的次數？"))
                    mutate("dungeon.delete", { id: d.id }, "副本已刪除");
                }}
              >
                <Trash2 size={16} />
              </Button>
            </div>
          ))}
        </section>
      ) : tab === "discord" ? (
        <DiscordSettings data={data} mutate={mutate} isSaving={isSaving} />
      ) : tab === "quantities" ? (
        <QuantityTypes data={data} mutate={mutate} isSaving={isSaving} ask={ask} />
      ) : tab === "professions" ? (
        <Professions data={data} mutate={mutate} isSaving={isSaving} ask={ask} />
      ) : (
        <section className="admin-panel narrow">
          <h2>Discord 售出通知</h2>
          <p className="muted">
            {data.discordClaimsEnabled
              ? "已啟用 Discord 按鈕領取"
              : data.webhookConfigured
                ? "已設定通知網址"
                : "尚未設定通知網址"}
          </p>
          <p>
            物品賣出時，自動通知參與者可領取的金額。填寫成員的 Discord ID
            後，通知會標記該成員。
            {data.discordClaimsEnabled &&
              " 成員可直接按通知下方的「確認領取」，系統會依 Discord ID 登記本人的領取狀態。"}
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (await mutate("webhook.save", { url }, "Discord 設定已儲存"))
                setUrl((current) => current === url ? "" : current);
            }}
          >
            <Field
              label="Webhook URL"
              type="password"
              placeholder="https://discord.com/api/webhooks/…"
              autoComplete="off"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <p className="hint">
              網址僅儲存在伺服器，不會回傳到瀏覽器。留白儲存會移除後台設定，改使用部署環境變數（若有）。
            </p>
            <Button primary disabled={isSaving("webhook.save", {url})}>
              儲存通知設定
            </Button>
          </form>
        </section>
      )}
      {editing && (
        <Modal
          title={
            tab === "users"
              ? editing.id
                ? "編輯帳號"
                : "建立帳號"
              : editing.id
                ? "編輯副本"
                : "新增副本"
          }
          onClose={() => openEditor(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveEditor(mutate);
            }}
          >
            {tab === "activities" || tab === "quiz" ? (
              configEditor.draft ? (
                <ActivityAdmin
                  key={tab}
                  mode={tab}
                  request={request}
                  editor={configEditor}
                  users={data.users}
                  refresh={refreshActivity}
                  onUnauthorized={onUnauthorized}
                />
              ) : (
                <p>{activityError || "正在讀取活動設定…"}</p>
              )
            ) : tab === "users" ? (
              <>
                <Field
                  label="帳號"
                  required
                  maxLength={30}
                  value={editing.username}
                  onChange={(e) =>
                    setEditing({ ...editing, username: e.target.value })
                  }
                />
                <Field
                  label="暱稱（選填）"
                  value={editing.nickname ?? ""}
                  maxLength={30}
                  placeholder="留白會顯示帳號"
                  onChange={(e) => setEditing({ ...editing, nickname: e.target.value })}
                />
                <Field
                  label={editing.id ? "新密碼（留白保留原密碼）" : "密碼"}
                  type="password"
                  required={!editing.id}
                  maxLength={128}
                  autoComplete="new-password"
                  value={editing.password}
                  onChange={(e) =>
                    setEditing({ ...editing, password: e.target.value })
                  }
                />
                <Field
                  label="Discord ID（選填）"
                  inputMode="numeric"
                  pattern="[0-9]{17,20}"
                  value={editing.discordId}
                  onChange={(e) =>
                    setEditing({ ...editing, discordId: e.target.value })
                  }
                />
                {!editing.admin && (
                  <label className="switch-row">
                    啟用帳號
                    <input
                      type="checkbox"
                      role="switch"
                      checked={editing.active}
                      onChange={(e) =>
                        setEditing({ ...editing, active: e.target.checked })
                      }
                    />
                  </label>
                )}
              </>
            ) : (
              <>
                <Field
                  label="副本名稱"
                  required
                  maxLength={80}
                  value={editing.name}
                  onChange={(e) =>
                    setEditing({ ...editing, name: e.target.value })
                  }
                />
                <NumberField
                  label="每週場次上限"
                  max={999}
                  value={editing.max}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      max: e.target.value === "" ? "" : Number(e.target.value),
                    })
                  }
                />
              </>
            )}
            <FormActions busy={isSaving(editorType, editing)} onClose={() => openEditor(null)} />
          </form>
        </Modal>
      )}
      {deleting && (
        <Modal
          title="永久刪除帳號"
          onClose={() => {
            if (!isSaving("user.delete", { id: deleting.id })) setDeleting(null);
          }}
        >
          <p>
            將永久刪除 {deleting.username}{" "}
            的帳號、角色及活動積分與紀錄。此操作無法還原。
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await mutate(
                  "user.delete",
                  { id: deleting.id, username: deleteName },
                  "帳號與相關資料已刪除",
                )
              )
                setDeleting(null);
            }}
          >
            <Field
              label="輸入完整帳號名稱以確認"
              value={deleteName}
              onChange={(e) => setDeleteName(e.target.value)}
              autoComplete="off"
              required
            />
            <Button primary disabled={isSaving("user.delete", { id: deleting.id }) || deleteName !== deleting.username}>
              永久刪除
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
