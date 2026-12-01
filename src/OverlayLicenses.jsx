import { useEffect, useRef, useState } from "react";
import { apiRequest } from "./api.js";

function LicenseRow({ license }) {
  const [note, setNote] = useState(license.note);
  const [confirmed, setConfirmed] = useState(license.note);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const writing = useRef(false);
  async function save(e) {
    e.preventDefault();
    if (writing.current) return;
    writing.current = true;
    setSaving(true);
    setError("");
    const submitted = note;
    try {
      const result = await apiRequest("license.note", { code: license.code, note: submitted });
      const updated = result.licenses.find(row => row.code === license.code);
      setConfirmed(updated.note);
      setNote(current => current === submitted ? updated.note : current);
    } catch (e) {
      setError(e.message);
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }
  return <form onSubmit={save}>
    <p><code>{license.code}</code>　{license.activatedAt ? "已啟用" : "未啟用"}</p>
    <input aria-label="使用者備註" maxLength={200} value={note} onChange={e => setNote(e.target.value)} />
    <button disabled={saving || (!error && note === confirmed)}>
      {saving ? "同步中…" : error ? "重試儲存備註" : "儲存備註"}
    </button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

export default function OverlayLicenses() {
  const [rows, setRows] = useState(null), [note, setNote] = useState("");
  const [creating, setCreating] = useState(false), [error, setError] = useState("");
  const issuing = useRef(false);
  useEffect(() => {
    let active = true;
    apiRequest("license.list", {}).then(r => active && setRows(r.licenses))
      .catch(e => active && setError(e.message));
    return () => { active = false; };
  }, []);
  async function create(e) {
    e.preventDefault();
    if (issuing.current) return;
    issuing.current = true;
    setCreating(true);
    setError("");
    const submitted = note;
    try {
      const result = await apiRequest("license.create", { note: submitted });
      setRows(result.licenses);
      setNote(current => current === submitted ? "" : current);
    } catch (e) {
      setError(e.message);
    } finally {
      issuing.current = false;
      setCreating(false);
    }
  }
  return <section className="admin-panel"><h2>BOSS Overlay 授權碼</h2>
    <form onSubmit={create}>
      <label>使用者備註 <input maxLength={200} value={note} onChange={e => setNote(e.target.value)} /></label>
      <button disabled={creating || !rows}>{creating ? "建立中…" : "建立授權碼"}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {rows === null ? !error && <p>讀取中…</p> : !rows.length && <p>尚未建立授權碼</p>}
    {rows?.map(row => <LicenseRow key={row.code} license={row} />)}
  </section>;
}
