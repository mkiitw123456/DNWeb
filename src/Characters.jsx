import { useState } from "react";
import { BookOpen, CalendarDays, Trash2 } from "lucide-react";
import { Heading, Button, Field, Modal, FormActions, Empty } from "./ui.jsx";
import ProfessionIcon from "./ProfessionIcon.jsx";
import GearPicker from "./GearPicker.jsx";
import CharacterCard from "./CharacterCard.jsx";
import useRecordEditor from "./useRecordEditor.js";
export default function Characters({
  data,
  mutate,
  busy,
  ask,
  isSaving,
  pendingChanges,
  failedChanges,
  retry,
  change,
}) {
  const { editing, setEditing, openEditor, saveEditor } = useRecordEditor("character.save");
  const [guideOpen, setGuideOpen] = useState(false);
  const characters = data.characters.filter((c) => c.ownerId === data.me.id);
  const showGuide = guideOpen;
  const add = () =>
    openEditor({
      name: "",
      gear: {},
      ownerId: data.me.id,
      professionId: "",
    });
  return (
    <div className="characters-page">
      <Heading
        title="角色資訊"
        description="管理自己的角色裝備與副本進度"
        onAdd={add}
        addLabel="新增角色"
      />
      <div className="personal-toolbar">
        <label className="raid-opt-in">
          <input type="checkbox" role="switch" checked={data.me.raidOptIn === true}
            disabled={isSaving("profile.raidOptIn", {})}
            onChange={e => mutate("profile.raidOptIn", { enabled: e.target.checked }, "公會安排偏好已儲存")} />
          <span>公會安排<small>開啟後，管理員可將你有剩餘場次的角色排入出團。</small></span>
        </label>
        <div className="compact-reset">
          <span>
            <CalendarDays size={14} />
            每週六 09:00 副本重置
          </span>
          <small>台灣時間</small>
        </div>
        <Button onClick={() => setGuideOpen(true)}>
          <BookOpen size={16} />
          使用指南
        </Button>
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
              onClick={async () => {
                if (
                  await mutate(
                    "onboarding.complete",
                    {},
                    "可隨時從使用指南重新查看",
                  )
                )
                  setGuideOpen(false);
              }}
            >
              我知道了
            </Button>
          </div>
        </section>
      )}
      <div className="roster-summary">
        我的角色 · {characters.length} 個角色
      </div>
      {characters.length ? (
        <div className="personal-character-grid">
          {characters.map((c) => (
            <CharacterCard
              key={c.id}
              character={c}
              professions={data.professions || []}
              dungeons={data.dungeons}
              quantityTypes={data.quantityTypes}
              canEdit={true}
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
      ) : !showGuide ? (
        <Empty
          title="尚未建立角色"
          description="點選右上方「新增角色」，開始記錄你的角色資訊。"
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
              await saveEditor(mutate);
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
                    (await ask("確定刪除此角色？")) &&
                    (await mutate(
                      "character.delete",
                      { id: editing.id },
                      "角色已刪除",
                    ))
                  )
                    setEditing((current) =>
                      current?.id === editing.id ? null : current,
                    );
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
