import { useWinter } from "./Winter.jsx";
import { SnowCorners, Wreath } from "./RaffleWinter.jsx";
import { wheelSound, wheelLatency } from "./sounds.js";
import { useLayoutEffect, useEffect, useState, useRef } from "react";
import { Trash2, Plus, Trophy, Users, Sparkles, Gift, ScrollText } from "lucide-react";
import { Modal, Button } from "./ui.jsx";
import { performRequest } from "./api.js";
import {
  timings,
  phases,
  travel,
  crossingTime,
  outcome,
  drawInput,
} from "../shared/raffle.js";
import "./raffle.css";

const colors = [
  "#7474ef",
  "#29c0c6",
  "#5089ef",
  "#c985e8",
  "#4cbfa1",
  "#9381ed",
  "#f090a6",
  "#59b0fe",
  "#f3b853",
  "#ef7979",
  "#b8d561",
  "#8ddbc4",
];
const tau = 2 * Math.PI;
function Wheel({ winter, players, wheel, winner, endedAt }) {
  const canvas = useRef(null);
  useLayoutEffect(() => {
    const c = canvas.current.getContext("2d");
    c.setTransform(2, 0, 0, 2, 600, 600);
    const removed = players.findIndex((m) => m.id === winner?.id);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame, timer;
    function draw(progress) {
      const arc = tau / players.length;
      const nextArc = tau / Math.max(1, players.length - 1);
      c.clearRect(-300, -300, 600, 600);
      for (const [i, m] of players.entries()) {
        if (i === removed && progress === 1) continue;
        const target =
          i === removed
            ? (i - 0.5) * nextArc
            : (i > removed ? i - 1 : i) * nextArc;
        const width =
          arc * (1 - progress) + (i === removed ? 0 : nextArc * progress);
        const color = colors[(m.colorIndex ?? i) % colors.length];
        c.save();
        c.rotate(i * arc * (1 - progress) + target * progress);
        if (i === removed) c.globalAlpha = 1 - progress;
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(0, 0, 298, -Math.PI / 2 - width / 2, -Math.PI / 2 + width / 2);
        c.closePath();
        const gradient = c.createRadialGradient(0, 0, 15, 0, 0, 305);
        gradient.addColorStop(0, "#0d122c");
        gradient.addColorStop(0.7, color + "76");
        gradient.addColorStop(1, "#101632");
        c.fillStyle = gradient;
        c.fill();
        c.strokeStyle = "#f4d08bba";
        c.lineWidth = 1.1;
        c.stroke();
        c.clip();
        for (let k = 0; k < 90; k++) {
          c.fillStyle = k % 8 ? "#c2e8ff45" : "#fff9";
          c.fillRect(
            Math.sin(k * 55 + i) * 158,
            -((k * 83 + i * 317) % 310),
            k % 8 ? 1 : 2,
            1.5,
          );
        }
        c.fillStyle = "#fff8e7";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.shadowBlur = 5;
        c.shadowColor = "#050511";
        c.font =
          "bold " +
          Math.min(29, Math.max(13, Math.floor(154 * arc))) +
          "px Microsoft JhengHei, sans-serif";
        c.translate(0, -202);
        c.rotate(-Math.PI / 2);
        const nextIndex = i > removed ? i - 1 : i;
        const flip =
          progress > 0.5
            ? nextIndex > (players.length - 1) / 2
            : i > players.length / 2;
        if (flip) c.rotate(Math.PI);
        const label = players.length > 48 ? String(i + 1) : m.name;
        c.fillText(label, 0, 0, 146);
        c.restore();
      }
    }
    draw(0);
    if (removed < 0) return;
    const start = endedAt + 850;
    function collapse() {
      const t = reduced
        ? 1
        : Math.min(1, Math.max(0, (Date.now() - start) / 650));
      draw(t * t * (3 - 2 * t));
      if (t < 1) frame = requestAnimationFrame(collapse);
    }
    timer = setTimeout(collapse, Math.max(0, start - Date.now()));
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [players, winner, endedAt]);
  return (
    <div className="rf-orbit">
      {winter && <div className="rf-comets" aria-hidden="true" />}
      <div className="rf-disc">
        <canvas
          ref={(node) => {
            canvas.current = node;
            wheel.current = node;
          }}
          width="1200"
          height="1200"
        />
        {Array.from({ length: 32 }, (_, i) => (
          <i
            key={i}
            style={{
              "--angle": i * 11.25 + "deg",
              animationDelay: -i * 0.12 + "s",
            }}
          />
        ))}
        <div className="rf-axis">{winter ? <Wreath /> : "✵"}</div>
        <div className="rf-tip" />
      </div>
    </div>
  );
}
async function digest(input) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export default function Raffle({ me, users = [], ask }) {
  const winter = useWinter();
  const [event, setEvent] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState(""),
    [name, setName] = useState(""),
    [value, setValue] = useState("");
  const [sponsorId,setSponsorId] = useState("");
  const [search,setSearch] = useState("");
  const [starting,setStarting] = useState(false);
  const sponsors = me.admin ? users.filter(u=>u.active && u.discordId &&
    [u.nickname,u.username].some(n=>n?.toLowerCase().includes(search.trim().toLowerCase())))
    .sort((a,b)=>(a.nickname || a.username).localeCompare(b.nickname || b.username,"zh-TW")) : [];
  const [verified, verify] = useState(false);
  const current = useRef(null),
    wheel = useRef(null),
    bar = useRef(null),
    request = useRef(0);
  const pending = useRef(false), polling = useRef(false);
  async function load(action = "state", params = {}) {
    if (pending.current || (action === "state" && polling.current)) return;
    if (action === "state") polling.current = true;
    if (action !== "state") pending.current = true;
    const seq = ++request.current;
    const before = Date.now();
    if (action !== "state") setBusy(true);
    if (action === "spin") setStarting(true);
    try {
      const previous = current.current;
      // Never acknowledge a spinning round before this tab has received its result.
      const canCheckVersion = !previous?.spin || previous.winner;
      const data = await performRequest("raffle." + action, {
        id: current.current?.id,
        revision: action === "state" && canCheckVersion ? previous?.revision : undefined,
        ...params,
      });
      if (seq !== request.current || data.unchanged) return;
      const offset = data.now - (before + Date.now()) / 2;
      delete data.now;
      if (JSON.stringify(current.current) !== JSON.stringify(data)) {
        current.current = data;
        setEvent({ ...data, offset });
      }
      if (action !== "state") {
        setError("");
        setPanel("");
        setName("");
        setSponsorId("");
        setSearch("");
        setValue("");
      }
    } catch (e) {
      if (seq === request.current) setError(e.message);
    } finally {
      if (action === "state") polling.current = false;
      if (action !== "state") {
        if (action === "spin") setStarting(false);
        pending.current = false;
        setBusy(false);
      }
    }
  }
  useEffect(() => {
    if (!current.current && !busy) load();
    const timer = setInterval(
      () => {
        if (
          !document.hidden &&
          !busy &&
          (!current.current?.spin ||
            current.current.winner ||
            Date.now() + (event?.offset ?? 0) >= current.current.spin.end)
        )
          load();
      },
      event?.active ? (event.prizes.length && !event.spin ? 800 : 2000) : 15000,
    );
    return () => clearInterval(timer);
  }, [event?.active, event?.prizes?.length, !!event?.spin, event?.offset, busy]);
  const spin = event?.spin;
  const stage = useRef(null);
  const previous = useRef(null);
  const flights = useRef(new Set());
  useLayoutEffect(() => {
    const activeFlights = flights.current;
    return () => {
      for (const animation of activeFlights) animation.cancel();
      activeFlights.clear();
    };
  }, [event?.id, event?.active]);
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = event;
    if (
      !event?.active ||
      !last?.active ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const entries =
      last.id === event.id
        ? event.entries.filter(e => !last.entries.some(old => old.id === e.id))
        : event.prizes.length
          ? event.entries
          : [];
    const list = stage.current.querySelector(".rf-members > div");
    entries.forEach((entry, index) => {
      const row = Array.from(list.children).find(
        (el) => el.dataset.member === entry.id,
      );
      const target =
        stage.current.querySelectorAll(".rf-time > div")[entry.phase];
      if (!row || !target) return;
      const dot = row.querySelector("i");
      const ball = document.createElement("span");
      ball.className = "rf-flight";
      ball.style.color = getComputedStyle(dot).backgroundColor;
      const label = document.createElement("b");
      label.textContent =
        event.players.find((m) => m.id === entry.id).name +
        " +" +
        (entry.value / 100).toFixed(2) +
        "s";
      ball.append(label);
      document.body.append(ball);
      const a = dot.getBoundingClientRect(),
        bounds = list.getBoundingClientRect();
      const x = a.left + a.width / 2,
        y = Math.min(
          bounds.bottom - 6,
          Math.max(bounds.top + 6, a.top + a.height / 2),
        );
      const end = target.getBoundingClientRect();
      const dx = end.left + end.width / 2 - x,
        dy = end.top + end.height / 2 - y;
      ball.style.left = x + "px";
      ball.style.top = y + "px";
      const anim = ball.animate(
        [
          { transform: "scale(.25)", opacity: 0 },
          { transform: "scale(1.2)", opacity: 1, offset: 0.15 },
          {
            transform:
              "translate(" + (dx * 0.48 - 65) + "px," + dy * 0.38 + "px)",
            opacity: 1,
            offset: 0.53,
          },
          {
            transform: "translate(" + dx + "px," + dy + "px) scale(.65)",
            opacity: 1,
          },
        ],
        {
          duration: 1130,
          delay: index * Math.min(175, 1500 / entries.length),
          fill: "both",
          easing: "cubic-bezier(.32,0,.22,1)",
        },
      );
      flights.current.add(anim);
      anim.oncancel = () => ball.remove();
      anim.onfinish = () => {
        flights.current.delete(anim);
        ball.remove();
        target.animate(
          [
            {
              boxShadow: "inset 0 0 35px 7px " + ball.style.color,
              filter: "brightness(1.8)",
            },
            { boxShadow: "inset 0 0 0 transparent", filter: "brightness(1)" },
          ],
          { duration: 680 },
        );
      };
    });
  }, [event]);
  const startAngle = event?.startAngle ?? 0;
  useLayoutEffect(() => {
    if (!spin) {
      if (wheel.current)
        wheel.current.style.transform = "rotate(" + startAngle + "turn)";
      if (bar.current) bar.current.style.width = "0";
      return;
    }
    if (!wheel.current) return;
    let frame, timer;
    const times = timings(event.entries);
    const sectors = event.players.length;
    const duration = (spin.end - spin.start) / 1000;
    const clock = () => (Date.now() + event.offset - spin.start) / 1000;
    const position = t => (startAngle + travel(t, times) * spin.speed) * sectors;
    const finalTick = Math.floor(position(duration) + .5);
    let previousTime = clock();
    let nextTick = Math.floor(position(previousTime) + .5) + 1;
    const queued = new Set();
    const pointer = wheel.current.parentNode.querySelector(".rf-tip");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const trails = !reduced && wheel.current.closest(".rf-orbit").querySelector(".rf-comets");
    let lastHit = -Infinity;
    function animate() {
      const now = clock();
      const t = Math.max(0, now);
      const latency = wheelLatency();
      if (previousTime < 0 && now >= 0 && now < .15) wheelSound("start");
      // Never play a backlog of clicks when resuming a hidden tab.
      if (now - previousTime > .25) nextTick = Math.floor(position(t) + .5) + 1;
      while (nextTick <= finalTick) {
        const distance = ((nextTick - .5) / sectors - startAngle) / spin.speed;
        const hit = crossingTime(distance, times);
        if (hit > now + latency + .09) break;
        const rate = sectors * spin.speed * Math.min(1,hit/times[0],(duration-hit)/times[2]);
        const sound = wheelSound("tick",hit-now-latency,rate);
        if (sound) {
          queued.add(sound);
          sound.onended = () => queued.delete(sound);
        }
        nextTick++;
      }
      if (Math.floor(position(t)+.5) !== Math.floor(position(previousTime)+.5)) lastHit=t;
      if (!reduced) {
        const recoil=Math.max(0,1-(t-lastHit)/.06);
        pointer.style.transform="rotate("+(-6*recoil*recoil)+"deg)";
      }
      if (previousTime < duration && now >= duration && now-duration < .25) wheelSound("stop");
      previousTime = now;
      const progress = Math.min(1, (t * 1000) / (spin.end - spin.start));
      const turns = startAngle + travel(t, times) * spin.speed;
      wheel.current.style.transform = "rotate(" + turns + "turn)";
      if (trails) trails.style.transform = "rotate(" + turns * .35 + "turn)";
      bar.current.style.width = progress * 100 + "%";
      if (progress < 1) frame = requestAnimationFrame(animate);
      else if (!event.winner) timer = setTimeout(() => load(), 180);
    }
    animate();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      for (const sound of queued) sound.stop();
      pointer.style.transform = "";
    };
  }, [event]);
  useEffect(() => {
    verify(false);
    if (!event?.secret) return;
    Promise.all([digest(event.secret), digest(drawInput(event))]).then(
      ([commit, hash]) => {
        verify(
          commit === event.commitment &&
            outcome(event, hash).winner.id === event.winner.id,
        );
      },
    );
  }, [event]);
  const times = timings(event?.entries || []);
  const players = event?.players || [];
  const mine = event?.entries?.find((e) => e.id === me.id);
  const active = event?.active;
  const winner = event?.winner;
  const drawn = [...(event?.history || [])];
  if (winner) drawn.push({prize:event.prizes[0], name:winner.name, sponsor:event.sponsors?.[0]});
  const canSettle = active && drawn.length > 0 && event.prizes.length === (winner ? 1 : 0);
  const locked = !!event?.deliveryStatus;
  const eligible = players.some((m) => m.id === me.id);
  const submit = (action) => (e) => {
    e.preventDefault();
    load(action, action === "add" ? { name, sponsorId } : { value: Number(value) });
  };
  return (
    <div className={winter ? "raffle rf-christmas" : "raffle"} ref={stage}>
      <header>
        <h1>抽獎專區{winter && <span className="rf-holiday"><Gift size={15}/>聖誕限定</span>}</h1>
        {active && (
          <>
            <span>{event.week} 起 · 語音超過 20 小時</span>
            <Button onClick={() => setPanel("proof")}>
              <ScrollText size={16} />
              抽獎紀錄
            </Button>
            {me.admin && canSettle && (
              <Button primary disabled={busy || event.deliveryStatus==="sending"}
                onClick={()=>setPanel("settle")}>
                {event.deliveryStatus==="sending" ? "傳送中…" : locked ? "重試結算" : "結算"}
              </Button>
            )}
            {me.admin && !locked && (
              <Button
                disabled={busy || (spin && !winner)}
                onClick={async () => {
                  if (await ask("確定結束活動？這會關閉活動，不會發送 Discord 領獎公告。")) load("close");
                }}
              >
                結束活動（不通知）
              </Button>
            )}
          </>
        )}
      </header>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!event ? (
        <p>讀取中…</p>
      ) : !active ? (
        <div className="rf-empty">
          {winter ? <><SnowCorners /><Wreath /></> : <Gift size={50} />}
          <h2>{event.announcement ? "抽獎已結算" : "尚未有活動"}</h2>
          {event.announcement && <a href={event.announcement} target="_blank" rel="noreferrer">查看 Discord 領獎公告 ↗</a>}
          {me.admin && (
            <Button primary onClick={() => setPanel("open")}>
              開啟活動
            </Button>
          )}
        </div>
      ) : (
        <>
          <div
            className="rf-time"
            ref={(node) => {
              if (node) bar.current = node.lastElementChild;
            }}
          >
            {times.map((s, i) => (
              <div key={i} style={{ flex: s }}>
                {phases[i]} <b>{s.toFixed(2)} s</b>
                <span className="rf-contributions">
                  {event.entries
                    .filter((e) => e.phase === i)
                    .map((e) => {
                      const player = players.find((m) => m.id === e.id);
                      return (
                        <em
                          key={e.id}
                          style={{
                            background:
                              colors[
                                (player.colorIndex ?? players.indexOf(player)) %
                                  colors.length
                              ],
                          }}
                          title={
                            player.name +
                            " +" +
                            (e.value / 100).toFixed(2) +
                            " 秒"
                          }
                        />
                      );
                    })}
                </span>
              </div>
            ))}
            <i />
          </div>
          <div className="rf-layout">
            <section
              className={
                "rf-stage" +
                (starting ? " starting" : "") +
                (spin && !winner ? " running" : "") +
                (winner ? " won" : "")
              }
            >
              {winter && <SnowCorners />}
              <div className="rf-title">
                {winner
                  ? "恭喜 " + winner.name
                  : event.prizes[0] || "等待新增獎項"}
              </div>
              {winter && winner && (
                <div className="rf-snowfall" aria-hidden="true">
                  {Array.from({length: 24}, (_, i) => (
                    <span key={i} style={{
                      left: (i % 2 ? 82 : 2) + (i * 7 % 16) + "%",
                      animationDelay: (i * 113 % 1250) + "ms",
                      animationDuration: (1800 + i * 131 % 900) + "ms"
                    }}>{i % 3 ? "✦" : "❄"}</span>
                  ))}
                </div>
              )}
              {winner && (
                <div className="rf-sparks" aria-hidden="true">
                  {Array.from({ length: 48 }, (_, i) => (
                    <i
                      key={i}
                      style={{
                        "--a": i * 137.5 + "deg",
                        "--r": 130 + ((i * 31) % 210) + "px",
                        animationDelay: (i % 5) * 0.06 + "s",
                      }}
                    />
                  ))}
                </div>
              )}
              {players.length > 0 && (
                <Wheel
                  winter={winter}
                  players={players}
                  winner={winner}
                  endedAt={spin ? spin.end - event.offset : 0}
                  wheel={wheel}
                />
              )}
              <div className="rf-controls">
                {winner ? (
                  <>
                    <strong>
                      {event.prizes[0]} · {winner.name}
                    </strong>
                    {me.admin && !locked && (
                      <Button
                        primary
                        disabled={busy}
                        onClick={() => load("next")}
                      >
                        {event.prizes.length > 1 ? "下一獎" : "完成本輪"}
                      </Button>
                    )}
                  </>
                ) : spin ? (
                  <strong>開獎中…</strong>
                ) : (
                  <>
                    {mine ? (
                      <span>
                        已送出 {mine.value} · {phases[mine.phase]} +
                        {(mine.value / 100).toFixed(2)} 秒
                      </span>
                    ) : eligible ? (
                      <form onSubmit={submit("enter")}>
                        <input
                          aria-label="幸運數字"
                          type="number"
                          min="0"
                          max="99"
                          required
                          placeholder="0–99"
                          value={value}
                          onChange={(e) => setValue(e.target.value)}
                        />
                        <Button
                          disabled={busy || !event.prizes.length}
                          type="submit"
                        >
                          送出數字
                        </Button>
                      </form>
                    ) : (
                      <span>本輪觀戰中</span>
                    )}
                    {me.admin && (
                      <Button
                        primary
                        disabled={
                          busy || !event.prizes.length || !players.length
                        }
                        onClick={() => load("spin", { prize: event.prizes[0] })}
                      >
                        <Sparkles size={17} />
                        {starting ? "轉盤啟動中…" : "開始抽獎"}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </section>
            <aside>
              <section>
                <h2>
                  {winter ? <Gift size={20} /> : <Trophy size={20} />}
                  獎項列表
                  {me.admin && (
                    <Button
                      aria-label="新增獎項"
                      disabled={busy || !!spin || locked}
                      onClick={() => setPanel("add")}
                    >
                      <Plus size={18} />
                    </Button>
                  )}
                </h2>
                <div className="rf-prizes">
                  {event.history.map((h, i) => (
                    <div key={i}>
                      <span>{h.prize}<span className="rf-donor">{h.sponsor?.name || "公會"} 贊助</span></span>
                      <small>✓ {h.name}</small>
                    </div>
                  ))}
                  {event.prizes.map((p, i) => (
                    <div className="rf-prize" key={"p" + i}>
                    <button
                      type="button"
                      className={!i ? "current" : ""}
                      aria-pressed={i === 0}
                      disabled={!me.admin || busy || !i || !!(spin && !winner)}
                      onClick={() => load("select", { index: i, prize: p })}
                    >
                      <Gift size={17} />
                      <span>{p}<span className="rf-donor">{event.sponsors?.[i]?.name || "公會"} 贊助</span></span>
                      <small>
                        {i
                          ? me.admin && (!spin || winner)
                            ? "選擇"
                            : "待抽"
                          : winner
                            ? "✓ " + winner.name
                            : "本輪"}
                      </small>
                    </button>
                    {me.admin && (!spin || (winner && i > 0)) && (
                      <button className="rf-remove" type="button" title="移除獎項"
                        aria-label={"移除獎項 " + p} disabled={busy}
                        onClick={() => load("remove", { index:i, prize:p })}>
                        <Trash2 size={16} />
                      </button>
                    )}
                    </div>
                  ))}
                  {!event.prizes.length && !event.history.length && (
                    <p>尚未新增獎項</p>
                  )}
                </div>
              </section>
              <section className="rf-members">
                <h2>
                  <Users size={20} />
                  符合資格的成員 <small>{players.length} 人</small>
                </h2>
                <div>
                  {!players.length && (
                    <p role="status" className="muted">
                      目前沒有符合資格的成員。Bot 每日同步後，名單會自動更新。
                    </p>
                  )}
                  {players.map((m, i) => {
                    const input = event.entries.find((e) => e.id === m.id);
                    return (
                      <div
                        className={winner?.id === m.id ? "current" : ""}
                        data-member={m.id}
                        key={m.id}
                      >
                        <i
                          style={{
                            background:
                              colors[(m.colorIndex ?? i) % colors.length],
                          }}
                        />
                        {players.length > 48 ? i + 1 + " · " : ""}
                        {m.name}
                        {m.id === me.id ? "（我）" : ""}
                        {input && (
                          <small className="rf-number" role="status">
                            <b>{input.value}</b> · {phases[input.phase]} +
                            {(input.value / 100).toFixed(2)}s
                          </small>
                        )}
                        <small>
                          {Math.floor(m.minutes / 60)} 小時 {m.minutes % 60} 分
                        </small>
                      </div>
                    );
                  })}
                </div>
              </section>
            </aside>
          </div>
        </>
      )}
      {panel && (
        <Modal
          title={
            { settle:"結算並通知領獎", open: "選擇統計週期", add: "新增獎項", proof: "抽獎紀錄" }[panel]
          }
          onClose={() => {
            setPanel("");
            setError("");
          }}
        >
          {error && <p role="alert">{error}</p>}
          {panel === "settle" ? (
            <div className="rf-settle">
              <p>確認後會結束活動，在 Discord「🍵｜特別公告」標記贊助者和得獎者，請雙方私訊約時間領獎。</p>
              <div className="rf-pairs">
                {drawn.map((row,i)=><div key={i}>
                  <strong>{row.prize}</strong>
                  <span>{row.sponsor?.name || "公會管理員"} → {row.name}</span>
                </div>)}
              </div>
              <div className="form-actions">
                <Button disabled={busy} onClick={()=>setPanel("")}>取消</Button>
                <Button primary disabled={busy || !canSettle || event.deliveryStatus==="sending"}
                  onClick={()=>load("settle")}>{busy ? "傳送中…" : "確認結算並發送"}</Button>
              </div>
            </div>
          ) : panel === "open" ? (
            <>
              <p>
                每週六 09:00（台灣時間）起算。可以先開活動、設定獎項。
                每週五 21:00 截止計時，Bot 同步後自動加入超過 20 小時的已綁定會員。
                選上週只計入上週時數。
              </p>
              <div className="form-actions">
                <Button
                  disabled={busy}
                  onClick={() => load("open", { previous: true })}
                >
                  上週
                </Button>
                <Button primary disabled={busy} onClick={() => load("open")}>
                  本週
                </Button>
              </div>
            </>
          ) : panel === "add" ? (
            <form className="rf-add" onSubmit={submit("add")}>
              <input
                value={name}
                autoFocus
                placeholder="獎項名稱"
                required
                maxLength={48}
                onChange={(e) => setName(e.target.value)}
              />
              <label>贊助者
                <input type="search" placeholder="搜尋暱稱或帳號" value={search}
                  onChange={e=>{setSearch(e.target.value);setSponsorId("");}} />
                <select aria-label="選擇贊助者" value={sponsorId} required
                  onChange={e=>setSponsorId(e.target.value)}>
                  <option value="">{sponsors.length ? "選擇已綁定 Discord 的成員" : "查無符合的成員"}</option>
                  {sponsors.map(u=><option key={u.id} value={u.id}>
                    {u.nickname || u.username}{u.nickname ? "（"+u.username+"）" : ""}
                  </option>)}
                </select>
              </label>
              <Button primary disabled={busy || !sponsorId}>
                新增
              </Button>
            </form>
          ) : (
            active && (
              <div className="rf-proof">
                <p>
                  每人只需送一次數字，每輪保留原數字，重新隨機分配到加速、等速或減速階段，增加「數字 ÷ 100」秒。未送數字仍可中獎，得獎後退出下一輪。
                </p>
                {event.history.map((h, i) => (
                  <p key={i}>
                    {h.prize} · {h.sponsor?.name || "公會"} → {h.name}
                  </p>
                ))}
                <p>
                  語音資料更新於{" "}
                  {event.synced ? new Date(event.synced).toLocaleString("zh-TW", {
                    timeZone: "Asia/Taipei",
                  }) : "等待首次同步"}
                </p>
                {event.entries.map((e) => (
                  <p key={e.id}>
                    {players.find((m) => m.id === e.id)?.name} · {e.value} →{" "}
                    {phases[e.phase]} +{(e.value / 100).toFixed(2)} 秒
                  </p>
                ))}
                <p>開獎前公布的 SHA-256</p>
                <code>{event.commitment}</code>
                {winner && (
                  <>
                    <p>公開種子</p>
                    <code>{event.secret}</code>
                    <p>
                      {verified ? "✓ 種子和轉盤落點驗證一致" : "驗證中…"} ·{" "}
                      {winner.name}
                    </p>
                  </>
                )}
              </div>
            )
          )}
        </Modal>
      )}
    </div>
  );
}
