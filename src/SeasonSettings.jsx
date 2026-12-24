import { lazy, Suspense, useState } from "react";
import { Check, Save, Undo2 } from "lucide-react";
import {
  normalizeSeasonSettings,
  resolveSeason,
  seasonDefaults,
  seasonOptions,
  seasonThemes,
  themeIndex,
} from "../shared/season-themes.js";
import { SeasonMark, SeasonTrim, seasonStyle, useSeasonTheme } from "./SeasonTheme.jsx";
import "./seasonSettings.css";

const Preview = lazy(() => import("./SeasonPreview.jsx"));

function Choice({ label, field, profile, update, disabled }) {
  return (
    <label>
      {label}
      <select value={profile[field]} disabled={disabled} onChange={(e) => update(field, e.target.value)}>
        {Object.entries(seasonOptions[field]).map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function SeasonSettings({ settings, mutate, isSaving }) {
  const current = normalizeSeasonSettings(settings);
  const [draft, edit] = useState(null);
  const { active, profiles } = draft || current;
  const theme = resolveSeason({ active, profiles });
  const profile = { ...seasonDefaults, ...profiles[active] };
  const saving = isSaving("season.save");
  const disabledHere = useSeasonTheme().id === "none" && current.active !== "none";
  const next = normalizeSeasonSettings({ active, profiles });
  const changed = JSON.stringify(current) !== JSON.stringify(next);
  const update = (key, value) =>
    edit({ active, profiles: { ...profiles, [active]: { ...profile, [key]: value } } });
  const controls = { profile, update };
  const still = profile.motion === "off";
  async function save() {
    if (await mutate("season.save", { settings: next }, "公會佈景已更新")) edit(null);
  }
  return (
    <section className="seasons-admin" style={seasonStyle(theme)}>
      <div className="seasons-top">
        <div>
          <h2>季節與節慶</h2>
          <p>
            目前套用「{themeIndex.get(current.active).label}」。選擇主題可先預覽，儲存後才會套用全站。
          </p>
        </div>
        <div>
          <button type="button" disabled={saving || !changed} onClick={() => edit(null)}>
            <Undo2 size={15} />
            還原
          </button>
          <button className="primary" type="button" disabled={saving || !changed} onClick={save}>
            <Save size={15} />
            {saving ? "儲存中…" : "儲存並套用"}
          </button>
        </div>
      </div>
      {disabledHere && (
        <p className="seasons-hint">
          這台瀏覽器已關閉公會佈景。預覽仍會顯示效果，可在「設定」重新開啟。
        </p>
      )}
      <div className="seasons-editor">
        <fieldset className="seasons-form" disabled={saving}>
          <label>
            公會主題
            <select value={active} onChange={(e) => edit({ active: e.target.value, profiles })}>
              {["四季", "節慶", "一般"].map((group) => (
                <optgroup key={group} label={group}>
                  {seasonThemes
                    .filter((t) => t.group === group)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                        {t.id !== "none" && " · " + t.title}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          {active !== "none" ? (
            <>
              <div role="group" aria-label="主題動畫強度" className="seasons-segments">
                {Object.entries(seasonOptions.motion).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={value === profile.motion}
                    onClick={() => update("motion", value)}
                  >
                    {value === profile.motion && <Check size={13} />}
                    {label}
                  </button>
                ))}
              </div>
              <label className="seasons-toggle">
                <input
                  type="checkbox"
                  checked={profile.particles && !still}
                  disabled={still}
                  onChange={(e) => update("particles", e.target.checked)}
                />
                粒子特效
              </label>
              <Choice
                field="ambient"
                label="粒子樣式"
                disabled={still || !profile.particles}
                {...controls}
              />
              <Choice field="hub" label="轉盤中心圖案" {...controls} />
              <label className="seasons-toggle">
                <input
                  type="checkbox"
                  checked={profile.animateCenter && !still}
                  disabled={still}
                  onChange={(e) => update("animateCenter", e.target.checked)}
                />
                中心圖案動畫
              </label>
              <Choice
                field="centerMotion"
                label="中心動作"
                disabled={still || !profile.animateCenter}
                {...controls}
              />
              <p>各主題分開記住設定。選「靜態」仍可正常抽獎，魚群也會繼續游動。</p>
            </>
          ) : (
            <p>保留原本魚缸與抽獎功能，關閉全站節慶裝飾。</p>
          )}
        </fieldset>
        <div className="seasons-demo">
          <div className="seasons-demo-heading">
            <SeasonMark kind={theme.weather} size={22} />
            <strong>{theme.title}</strong>
            <small>模擬預覽　不會實際開獎</small>
          </div>
          <SeasonTrim theme={theme} />
          <Suspense fallback={<p>正在載入預覽…</p>}>
            <Preview theme={theme} />
          </Suspense>
        </div>
      </div>
    </section>
  );
}
