import {useEffect,useRef,useState} from "react";
import {apiRequest} from "./api.js";
import {Button,Heading,Field} from "./ui.jsx";
import "./temporary-parties.css";
import {CharacterPicker} from "./Raids.jsx";

export default function TemporaryParties({data,ask}) {
  const storageKey="ddstar.temporaryPartyDraft."+data.me.id;
  const [teams,setTeams]=useState([]),[picker,setPicker]=useState(null);
  const [draft,updateDraft]=useState(()=>{
    try {
      const saved=JSON.parse(localStorage.getItem(storageKey));
      if (saved?.id && Array.isArray(saved.slots) && saved.slots.length===8) return saved;
    } catch {}
    return null;
  });
  function setDraft(next) {
    updateDraft(next);
    try {
      if(next) localStorage.setItem(storageKey,JSON.stringify(next));
      else localStorage.removeItem(storageKey);
    } catch {setError("瀏覽器無法保存草稿，關閉頁面前請先完成建立。");}
  }
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[guildOwners,setOwners]=useState(new Set());
  useEffect(()=>{
    let live=true;
    apiRequest("temporaryParty.state").then(r=>live && setTeams(r.teams)).catch(e=>live && setError(e.message));
    apiRequest("raid.guildMembers.state").then(r=>live && setOwners(new Set(r.owners))).catch(()=>{});
    return ()=>{live=false;};
  },[]);
  async function submit(type,p) {
    setBusy(true);setError("");
    try {
      const r=await apiRequest(type,p);
      setTeams(r.teams);
      if(type==="temporaryParty.create") setDraft(null);
    } catch(e){setError(e.message);}
    finally {setBusy(false);}
  }
  const editor=useRef(null);
  const roster=[...(data.roster || []),...(data.raidGuests || []).map(g=>({...g,guest:true,ownerId:g.id}))];
  function openEditor() {
    if (!draft) {
      setError("");
      setDraft({id:crypto.randomUUID(),roleName:"",dungeonId:data.dungeons[0]?.id || "",slots:Array(8).fill(null)});
    }
    requestAnimationFrame(()=>editor.current?.querySelector("input")?.focus());
  }
  function jobIcon(professionId) {
    const job=data.professions?.find(p=>p.id===professionId);
    return job?.icon ? <img className="raid-job-icon" width="24" height="24" style={{verticalAlign:"middle"}} src={job.icon} alt={job.name} title={job.name}/> : null;
  }
  return <div className="temporary-parties">
    <Heading onAdd={openEditor} addLabel={draft?"繼續編排":"建立小隊"} title="臨時組隊" description="排好坦和隊員後，團員可到專屬 Discord 文字頻道約時間。" />
    {error && <p role="alert" className="error">{error}</p>}
    {draft && <section ref={editor} className="raid-card temporary-editor">
      <Field label="Discord 身分組名稱" maxLength={100} placeholder="例如：海龍拓荒一車" value={draft.roleName || ""} disabled={busy} onChange={e=>setDraft({...draft,roleName:e.target.value})}/>
      <Field label="副本"><select value={draft.dungeonId} disabled={busy} onChange={e=>setDraft({...draft,dungeonId:e.target.value})}>
        {data.dungeons.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
      </select></Field>
      <ol className="raid-slots">{draft.slots.map((id,i)=><li key={i}>
        <Button disabled={busy} onClick={()=>setPicker(i)}>{i===0?"帶隊坦":"隊員 "+i} · {jobIcon(roster.find(c=>c.id===id)?.professionId)} {roster.find(c=>c.id===id)?.name || "選擇角色"}</Button>
        {id && <Button disabled={busy} onClick={()=>setDraft({...draft,slots:draft.slots.map((v,j)=>j===i?null:v)})}>移除</Button>}
      </li>)}</ol>
      <div className="form-actions"><Button disabled={busy} onClick={async()=>{if(await ask("確定捨棄這份組隊草稿？")) setDraft(null);}}>捨棄草稿</Button>
        <Button primary disabled={busy || !draft.roleName?.trim() || !draft.dungeonId || !draft.slots[0] || !draft.slots.slice(1).some(Boolean)}
          onClick={()=>submit("temporaryParty.create",{id:draft.id,roleName:draft.roleName.trim(),dungeonId:draft.dungeonId,characters:draft.slots.filter(Boolean)})}>{busy?"建立中…":"建立小隊與頻道"}</Button></div>
    </section>}
    <div className="raid-cards">{teams.map(t=><article className="raid-card" key={t.id}><h2>{t.title}</h2><p>身分組 · {t.roleName}</p>
      <ul>{t.members.map((name,i)=><li key={i}>{i===0?"帶隊坦":"隊員"} · {jobIcon(t.professions?.[i] || roster.find(c=>c.id===t.characterIds?.[i])?.professionId)} {name}{t.guests?.[i] && <small> · 臨時人員（無 Discord 身分組）</small>}</li>)}</ul>
      {t.url && <a href={t.url} target="_blank" rel="noreferrer">開啟 Discord 頻道</a>}
      {t.status==="deleting" && <p role="status">{t.error || "正在刪除小隊"}</p>}
      <Button disabled={busy} onClick={async()=>{if(await ask("刪除「"+(t.roleName || t.title)+"」？小隊專屬的 Discord 身分組、頻道與頻道內訊息都會一併刪除。",{yes:"刪除",no:"取消"})) await submit("temporaryParty.delete",{id:t.id});}}>{t.status==="deleting"?"重試刪除":"刪除小隊"}</Button>
      {t.status!=="ready" && t.status!=="deleting" && <><p role="status">{t.error || "正在建立小隊"}</p><Button disabled={busy} onClick={()=>submit("temporaryParty.retry",{id:t.id})}>重試建立</Button></>}
    </article>)}</div>
    {draft && picker!==null && <CharacterPicker unscheduled data={{...data,roster}} guildOwners={guildOwners} available={roster}
      availability={()=>({remaining:1})} slots={draft.slots} index={picker} onClose={()=>setPicker(null)}
      onPick={id=>{setDraft({...draft,slots:draft.slots.map((v,i)=>i===picker?id:v)});setPicker(null);}}/>}
  </div>;
}
