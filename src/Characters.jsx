import { weekdays } from "../shared/play-times.js";
import { useEffect, useState } from "react";
import { BookOpen, CalendarDays, Trash2 } from "lucide-react";
import { Heading, Button, Field, Modal, FormActions, Empty } from "./ui.jsx";
import ProfessionIcon from "./ProfessionIcon.jsx";
import GearPicker from "./GearPicker.jsx";
import PlayTimesEditor from "./PlayTimesEditor.jsx";
import CharacterCard from "./CharacterCard.jsx";
import useRecordEditor from "./useRecordEditor.js";
const densityKey = "ddstar.character-card-density";
const densityLabels = {standard:"標準", compact:"緊湊", dense:"密集"};

function readDensity() {
  try {
    const saved = localStorage.getItem(densityKey);
    if (Object.hasOwn(densityLabels, saved)) return saved;
  } catch { /* Storage may be disabled. */ }
  return "standard";
}

export default function Characters({
  data,
  request,
  mutate,
  busy,
  ask,
  isSaving,
  memberCharacterSaved,
  pendingChanges,
  failedChanges,
  retry,
  change,
}) {
  const { editing, setEditing, openEditor, saveEditor } = useRecordEditor("character.save");
  const [density,setDensity] = useState(readDensity);
  function changeDensity(event) {
    const value = event.target.value;
    setDensity(value);
    try { localStorage.setItem(densityKey,value); } catch { /* Still apply for this visit. */ }
  }
  const [guideOpen, setGuideOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [memberView, setMemberView] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const member = data.me.admin && data.users.find(u => u.id === selected && u.id !== data.me.id);
  const ownerId = member?.id;
  const own = !ownerId;
  const visible = ownerId && memberView?.ownerId === ownerId ? memberView : null;
  useEffect(() => {
    if (!ownerId) return;
    let live = true;
    setMemberView(null);
    // A queued save can finish while the selected member is being loaded.
    let loading = true;
    const concurrent = new Map();
    memberCharacterSaved.current = patch => {
      if (loading) concurrent.set(patch.id, {...concurrent.get(patch.id), ...patch});
      setMemberView(view => view?.ownerId === ownerId && view.characters
        ? {...view, characters:view.characters.map(c => c.id === patch.id ? {...c,...patch} : c)}
        : view);
    };
    request("memberCharacters.state",{ownerId}).then(result => {
      if (live) {
        loading = false;
        setMemberView({...result,ownerId,characters:result.characters.map(c => ({...c,...concurrent.get(c.id)}))});
      }
    }).catch(error => {
      if (live) setMemberView({error:error.message,ownerId});
    });
    return () => { live = false; memberCharacterSaved.current = null; };
  }, [ownerId, request, attempt, memberCharacterSaved]);
  const characters = own ? data.characters.filter(c => c.ownerId === data.me.id) : visible?.characters || [];
  const name = member?.nickname || member?.username;
  const showGuide = own && guideOpen;
  const add = () =>
    openEditor({
      name: "",
      gear: {},
      ownerId: ownerId || data.me.id,
      professionId: "",
    });
  return (
    <div className="characters-page">
      <Heading
        title="角色資訊"
        description={own ? "管理自己的角色裝備與副本進度" : `正在管理 ${name} 的角色，可直接調整公會安排與角色參數`}
        onAdd={own || member?.active ? add : undefined}
        addLabel="新增角色"
      />
      {data.me.admin && <>
        <Field label="搜尋成員" placeholder="輸入部分暱稱或帳號" value={query}
          onChange={e => setQuery(e.target.value)} />
        <Field label="查看成員">
        <select value={ownerId || ""} onChange={e=>{openEditor(null); setSelected(e.target.value); setMemberView(null);}}>
          <option value="">我的角色</option>
          {data.users.filter(u=>u.id!==data.me.id && (u.id===ownerId || [u.nickname,u.username].some(v=>v?.toLowerCase().includes(query.trim().toLowerCase())))).map(u=><option key={u.id} value={u.id}>
            {u.nickname ? `${u.nickname}（${u.username}）` : u.username}
          </option>)}
        </select>
      </Field></>}
      <div className="personal-toolbar">
        <div className="compact-reset">
          <span>
            <CalendarDays size={14} />
            每週六 09:00 副本重置
          </span>
          <small>台灣時間</small>
        </div>
        {(own || visible?.characters) && <PlayTimesEditor key={ownerId || data.me.id} isSaving={isSaving}
          memberId={ownerId || data.me.id} days={own ? data.me.playTimes : visible.playTimes}
          mutate={async (type, payload, message) => {
            const result = await mutate(type, ownerId ? {...payload,ownerId} : payload, message);
            if (result && ownerId) setMemberView(view => view?.ownerId === ownerId ? {...view,playTimes:payload.days} : view);
            return result;
          }} />}
        {own && <Button onClick={() => setGuideOpen(true)}>
          <BookOpen size={16} />
          使用指南
        </Button>}
      </div>
      {showGuide && (
        <section className="onboarding" aria-label="新手使用指南">
          <div className="onboarding-heading">
            <span className="eyebrow">開始你的冒險</span>
            <h2>從第一個角色開始</h2>
            <p>
              建立角色後，就能在這裡記錄裝備階級與每週副本進度。這裡只會顯示你自己的角色。
            </p>
          </div>
          <ol className="onboarding-steps">
            <li>
              <strong>建立角色</strong>
              <p>
                點「新增角色」，輸入角色名稱，選擇職業。卡片會顯示對應的職業圖示。
              </p>
            </li>
            <li>
              <strong>選擇裝備階級</strong>
              <p>
                分別選擇裝備、武器、飾品的階級。之後點角色卡上的裝備圖示，就能調整並自動儲存。
              </p>
            </li>
            <li>
              <strong>更新副本進度</strong>
              <p>
                在卡片填寫已完成場次與數量項目，離開輸入框即可儲存。副本場次會在每週六早上
                9 點自動重置。
              </p>
            </li>
          </ol>
          <div className="onboarding-actions">
            <Button primary onClick={add}>
              {characters.length ? "新增角色" : "建立第一個角色"}
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                setGuideOpen(false);
                void mutate("onboarding.complete", {}, "可隨時從使用指南重新查看");
              }}
            >
              我知道了
            </Button>
          </div>
        </section>
      )}
      {!own && visible?.characters && <details>
        <summary>每週可玩時間（台灣時間）</summary>
        {weekdays.map((label,i)=>{
          const ranges=visible.playTimes?.[i];
          return <p key={label}>{label} · {ranges == null ? "未設定" : ranges.length ? ranges.map(([a,b])=>a+"–"+(b==="00:00" ? "24:00" : b)).join("、") : "整天無法遊玩"}</p>;
        })}
      </details>}
      {!own && !visible && <p role="status">讀取成員角色中…</p>}
      {visible?.error && <p role="alert">{visible.error} <Button onClick={()=>setAttempt(n=>n+1)}>重試</Button></p>}
      {(own || visible?.characters) && <div className="roster-summary">
        <span>{own ? "我的角色" : name+" 的角色"} · {characters.length} 個角色</span>
        <label className="character-density">卡片間距
          <select value={density} onChange={changeDensity}>
            {Object.entries(densityLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>}
      {characters.length ? (
        <div className="personal-character-grid" data-density={density}>
          {characters.map((c) => (
            <CharacterCard
              key={c.id}
              character={c}
              professions={data.professions || []}
              dungeons={data.dungeons}
              quantityTypes={data.quantityTypes}
              canEdit={own || data.me.admin}
              busy={busy}
              pending={pendingChanges[c.id]}
              failed={failedChanges[c.id]}
              retry={retry}
              change={change}
              onEdit={() =>
                openEditor({
                  id: c.id,
                  name: c.name,
                  ownerId: c.ownerId,
                  professionId: c.professionId,
                  gear: {},
                })
              }
            />
          ))}
        </div>
      ) : !showGuide && (own || visible?.characters) ? (
        <Empty
          title="尚未建立角色"
          description={own ? "點選右上方「新增角色」，開始記錄你的角色資訊。" : "這位成員尚未建立角色。"}
        />
      ) : null}
      {editing && (
        <Modal
          title={editing.id ? "編輯角色" : "新增角色"}
          onClose={() => openEditor(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveEditor(async (...args) => {
                const result = await mutate(...args);
                if (!own && result && !result.characterPatch) setAttempt(n => n + 1);
                return result;
              });
            }}
          >
            <Field
              label="角色名稱"
              required
              maxLength={80}
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
            <Field label="職業">
              <select
                value={editing.professionId || ""}
                onChange={(e) =>
                  setEditing({ ...editing, professionId: e.target.value })
                }
              >
                <option value="">未設定職業</option>
                {(data.professions || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <div
              className="profession-picker"
              role="group"
              aria-label="職業圖示選擇"
            >
              {data.professions.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  aria-label={p.name}
                  aria-pressed={editing.professionId === p.id}
                  onClick={() => setEditing({ ...editing, professionId: p.id })}
                >
                  <ProfessionIcon profession={p} />
                </button>
              ))}
            </div>
            {!data.professions?.length && (
              <p className="hint">
                請管理員先到「管理後台 → 職業清單」建立職業。
              </p>
            )}
            <fieldset>
              <legend>裝備階級</legend>
              <GearPicker
                gear={{
                  ...characters.find((c) => c.id === editing.id)?.gear,
                  ...failedChanges[editing.id]?.gear,
                  ...pendingChanges[editing.id]?.gear,
                  ...editing.gear,
                }}
                disabled={busy}
                onChange={(slot, grade) =>
                  setEditing((current) => ({
                    ...current,
                    gear: { ...current.gear, [slot]: grade },
                  }))
                }
              />
            </fieldset>
            {editing.id && (
              <Button
                type="button"
                disabled={
                  busy || isSaving("character.delete", { id: editing.id })
                }
                onClick={async () => {
                  if (
                    (await ask(`確定刪除${own ? "自己" : name}的角色「${editing.name}」？`)) &&
                    (await mutate(
                      "character.delete",
                      { id: editing.id },
                      "角色已刪除",
                    ))
                  ) {
                    if (!own) setAttempt(n => n + 1);
                    setEditing((current) =>
                      current?.id === editing.id ? null : current,
                    );
                  }
                }}
              >
                <Trash2 size={16} />
                刪除角色
              </Button>
            )}
            <FormActions
              busy={busy || isSaving("character.save", editing)}
              onClose={() => openEditor(null)}
            />
          </form>
        </Modal>
      )}
    </div>
  );
}
