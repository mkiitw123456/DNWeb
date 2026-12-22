import { useState, useRef, useEffect } from "react";
import {
  Send,
  UsersRound,
  ShoppingBag,
  Warehouse,
  Shirt,
  Sprout,
  HeartHandshake,
  House,
  Sun,
  Trees,
  Maximize2,
  FlipHorizontal2,
  X,
} from "lucide-react";
import {
  catalog,
  itemFor,
  rooms,
  kinds,
  size,
  expandItem,
  wearable,
  validSpot,
  editable,
  crops,
  fieldCap,
} from "../shared/estate.js";
import { prop, avatar } from "./estateArt.js";
import useEstate from "./useEstate.js";
import "./plaza.css";

function Art({ item, wear = {}, crop }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current.getContext("2d");
    c.clearRect(0, 0, 40, 48);
    if (!item || wearable(item))
      avatar(c, item ? { ...wear, [item.kind]: item.id } : wear);
    else prop(c, item.id, 20, 36, false, crop);
  }, [item, wear, crop]);
  return <canvas width="40" height="48" aria-hidden="true" ref={ref} />;
}
const tabs = [
  ["shop", ShoppingBag, "商店"],
  ["bag", Warehouse, "倉庫"],
  ["wear", Shirt, "衣櫃"],
  ["fund", HeartHandshake, "募捐"],
  ["farm", Sprout, "農場"],
];
const areas = [
  ["court", Sun],
  ["hall", House],
  ["garden", Trees],
];
const remaining = (ms) => {
  const minutes = Math.ceil(ms / 60000);
  return Math.floor(minutes / 60) + " 時 " + (minutes % 60) + " 分";
};
const star = (n) => <strong className="estate-star">✦ {n}</strong>;
function RoomChat({ send, status }) {
  const [msg, set] = useState(""),
    [cool, wait] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!msg.trim() || cool || !send({ type: "say", text: msg.trim() }))
          return;
        set("");
        wait(true);
        setTimeout(() => wait(false), 1100);
      }}
    >
      <input
        value={msg}
        maxLength={48}
        onChange={(e) => set(e.target.value)}
        aria-label="房間訊息"
        placeholder="和這個房間的夥伴聊聊…"
      />
      <button
        className="primary"
        disabled={!msg.trim() || cool || status !== "已連線"}
      >
        <Send size={16} /> 送出
      </button>
    </form>
  );
}
export default function Plaza({ me, onActivityChange }) {
  const scene = useRef({});
  const { host, names, status, data, notice, setNotice, busy, run, send } =
    useEstate(me, onActivityChange, scene);
  const [tab, setTab] = useState("shop"),
    [ghosts, setGhosts] = useState(true),
    [kind, setKind] = useState("furniture"),
    [offer, setOffer] = useState(null),
    [donate, setDonate] = useState(false),
    [amount, setAmount] = useState(""),
    [selected, choose] = useState(null),
    [moving, setMoving] = useState(false),
    [target, setTarget] = useState(null),
    [flip, setFlip] = useState(false),
    [time, tick] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  const room = names.find((n) => n.id === me.id)?.room || "hall";
  const here = names.filter((n) => n.room === room);
  const { house, inventory, total, offset = 0 } = data || {};
  const now = Math.max(time + offset, data?.now || 0),
    level = house?.levels[room] || 0,
    { w, h } = size(level);
  const obj = house?.items.find((x) => x.id === selected),
    picking = moving && obj;
  const wear = inventory?.wear || {},
    trial = wearable(offer) ? { ...wear, [offer.kind]: offer.id } : null;
  const fields = house?.items.filter((x) => x.sku === "plot") || [];
  function clear() {
    setOffer(null);
    choose(null);
    setMoving(false);
    setTarget(null);
    setFlip(false);
    setDonate(false);
    setAmount("");
  }
  function show(t) {
    clear();
    setNotice("");
    setTab(t);
  }
  function enter(r) {
    if (r !== room) send({ type: "enter", room: r });
    show(r === "garden" ? "farm" : "shop");
  }
  function inspect(p) {
    clear();
    setNotice("");
    choose(p.id);
    setFlip(!!p.flip);
  }
  function move(p) {
    if (p.sku === "plot" && room !== "garden")
      send({ type: "enter", room: "garden" });
    inspect(p);
    setMoving(true);
  }
  function select(value) {
    if (Array.isArray(value)) {
      setTarget(value);
      return;
    }
    inspect(value);
  }
  scene.current = {
    ghosts,
    house,
    room,
    picking,
    target,
    flip,
    trial,
    offset,
    select,
  };
  const donated = house?.funds[offer?.id] || 0,
    need = offer?.price - donated;
  function open(item, fund = false) {
    if (item.id === "plot" && house.funds.plot) fund = true;
    clear();
    setNotice("");
    setOffer({
      ...item,
      version: wearable(item) ? inventory.version : house.version,
      area: room,
    });
    setDonate(fund);
    setAmount(
      String(Math.min(total, item.price - (house.funds[item.id] || 0))),
    );
  }
  async function buy() {
    const result = await run({
      action: donate ? "donate" : "buy",
      room: offer.area,
      sku: offer.id,
      version: offer.version,
      quotedPrice: offer.price,
      amount: Number(amount),
    });
    if (!result) return;
    clear();
    if (!donate && !wearable(offer) && offer.kind !== "expand") {
      move(result.house.items.at(-1));
      setNotice(result.note);
    }
  }
  async function edit(action, extra = {}) {
    const result = await run({
      action,
      room,
      id: obj.id,
      version: house.version,
      ...extra,
    });
    if (result) {
      clear();
      if (action === "plant" || action === "harvest") setTab("farm");
    }
  }
  const button = (p) => (
    <button
      key={p.id}
      className="estate-product"
      onClick={() =>
        open(p, tab === "fund" || (p.kind === "expand" && !!house.funds[p.id]))
      }
    >
      {p.kind === "expand" ? (
        <Maximize2 size={26} />
      ) : (
        <Art item={p} wear={wear} />
      )}
      <span>{p.name}</span>
      {inventory.owned.includes(p.id) ? (
        <small>{wear[p.kind] === p.id ? "穿戴中" : "已擁有"}</small>
      ) : (
        star(p.price)
      )}
      {house.funds[p.id] > 0 && <small>已募 {house.funds[p.id]} 星</small>}
    </button>
  );
  const expand = expandItem(house || { levels: {} }, room);
  const canBuy =
    offer &&
    (donate
      ? Number.isInteger(+amount) &&
        +amount > 0 &&
        +amount <= need &&
        +amount <= total
      : offer.price <= total);
  const atLimit = offer?.id === "plot" && fields.length >= fieldCap(house);
  const locked = busy || status !== "已連線";
  const inUse = offer && wear[offer.kind] === offer.id;
  const grow = obj?.crop;
  return (
    <section className="town">
      <header>
        <h1>公會宅邸</h1>
        <span role="status">
          <UsersRound size={16} />
          {status === "已連線" ? names.length + " 人在家" : status}
        </span>
      </header>
      <div className="estate-layout">
        <div className="estate-left">
          <div className="estate-tabs rooms">
            {areas.map(([r, Icon]) => (
              <button
                key={r}
                aria-pressed={room === r}
                disabled={locked}
                onClick={() => enter(r)}
              >
                <Icon size={16} />
                {rooms[r]}{" "}
                <small>{names.filter((n) => n.room === r).length}</small>
              </button>
            ))}
          </div>
          <div
            className={"town-map" + (picking ? " editing" : "")}
            ref={host}
            aria-label="點地面移動，點擺設管理"
          />
          <div className="estate-meta">
            <small>
              {picking
                ? "點選綠色格子預覽，再按確認擺放"
                : "點地面走動 · 點家具管理"}
            </small>
            <button aria-pressed={ghosts} onClick={() => setGhosts((v) => !v)}>
              {ghosts ? "隱藏離線角色" : "顯示離線角色"}
            </button>
            <button
              disabled={!data || !expand.price || locked}
              onClick={() => open(expand, !!house.funds[expand.id])}
            >
              <Maximize2 size={14} />
              Lv.{level + 1} · {w / 32} × {h / 24} 格 ·{" "}
              {expand.price ? "擴建" : "已滿級"}
            </button>
          </div>
          <RoomChat send={send} status={status} />
          <div className="town-names">
            {here.map((n) => (
              <span key={n.id}>{n.name}</span>
            ))}
          </div>
          {house?.harvest && (
            <p className="estate-log">
              <Sprout size={15} /> {house.harvest.name} · {house.harvest.title}{" "}
              · {house.harvest.note}
            </p>
          )}
        </div>
        <aside className="estate-panel">
          <div className="estate-tabs">
            {tabs.map(([id, Icon, title]) => (
              <button
                key={id}
                aria-pressed={id === tab && !obj && !offer}
                onClick={() => {
                  if (id === "farm" && room !== "garden")
                    send({ type: "enter", room: "garden" });
                  show(id);
                }}
              >
                <Icon size={17} />
                {title}
              </button>
            ))}
          </div>
          {!data ? (
            <p>正在準備宅邸…</p>
          ) : (
            <>
              <div className="estate-meta">
                <b>
                  {offer?.name ||
                    itemFor(obj?.sku)?.name ||
                    {
                      shop: "星光商店",
                      bag: "擺設倉庫",
                      wear: "我的衣櫃",
                      fund: "公會募捐",
                      farm: "後院農場",
                    }[tab]}
                </b>
                {star(total)}
                {(offer || obj) && (
                  <button aria-label="返回" onClick={clear}>
                    <X size={17} />
                  </button>
                )}
              </div>
              {notice && (
                <p className="estate-note" role="status">
                  {notice}
                </p>
              )}
              <div className="estate-body">
                {offer ? (
                  <div className="estate-detail">
                    <div className="estate-display">
                      {offer.kind === "expand" ? (
                        <Maximize2 size={35} />
                      ) : (
                        <Art item={offer} wear={wear} />
                      )}
                    </div>
                    {offer.kind === "expand" && (
                      <p>
                        {rooms[offer.area]} ·{" "}
                        {size(house.levels[offer.area]).w / 32} ×{" "}
                        {size(house.levels[offer.area]).h / 24} 格 →{" "}
                        {size(house.levels[offer.area] + 1).w / 32} ×{" "}
                        {size(house.levels[offer.area] + 1).h / 24} 格
                      </p>
                    )}
                    {inventory.owned.includes(offer.id) ? (
                      <button
                        className="primary"
                        disabled={locked}
                        onClick={async () => {
                          if (
                            await run({
                              action: "equip",
                              room,
                              sku: offer.id,
                              version: inventory.version,
                            })
                          )
                            clear();
                        }}
                      >
                        {inUse ? "卸下" : "穿上"}
                      </button>
                    ) : (
                      <>
                        {!wearable(offer) && (
                          <div className="estate-tabs">
                            <button
                              disabled={
                                (offer.kind === "expand" ||
                                  offer.id === "plot") &&
                                !!donated
                              }
                              aria-pressed={!donate}
                              onClick={() => setDonate(false)}
                            >
                              直接購買
                            </button>
                            <button
                              aria-pressed={donate}
                              onClick={() => setDonate(true)}
                            >
                              一起募捐
                            </button>
                          </div>
                        )}
                        {donate ? (
                          <>
                            <p>
                              已募 {donated} / {offer.price} 星 · 還差 {need} 星
                            </p>
                            <progress value={donated} max={offer.price} />
                            <label>
                              我要捐出
                              <input
                                type="number"
                                min="1"
                                max={Math.min(total, need)}
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                              />
                            </label>
                            <small>
                              捐出後無法取回。湊滿後
                              {offer.kind === "expand"
                                ? "立即擴建。"
                                : "放入公共倉庫，所有人都能擺放與移動。"}
                            </small>
                          </>
                        ) : (
                          <p>
                            {wearable(offer)
                              ? "先試穿，買下後自動穿上。"
                              : offer.kind === "expand"
                                ? "所有成員共享擴建後的空間。"
                                : "自己購買的擺設由你或管理員移動。"}
                          </p>
                        )}
                        {atLimit && <small>農地已達上限，請先擴建後院。</small>}
                        {offer.version !==
                        (wearable(offer)
                          ? inventory.version
                          : house.version) ? (
                          <button onClick={clear}>進度已更新，返回確認</button>
                        ) : (
                          <button
                            className="primary"
                            disabled={locked || !canBuy || atLimit}
                            onClick={buy}
                          >
                            {donate
                              ? "確認捐出 " + amount + " 星"
                              : canBuy
                                ? "確認購買 · " + offer.price + " 星"
                                : "星星不足"}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                ) : obj ? (
                  <div className="estate-detail">
                    <div className="estate-display">
                      <Art item={itemFor(obj.sku)} crop={grow} />
                    </div>
                    {picking ? (
                      <>
                        <p>點選地面決定擺放位置，紅色區域不能放置。</p>
                        <button onClick={() => setFlip(!flip)}>
                          <FlipHorizontal2 size={15} />
                          左右翻轉
                        </button>
                        <button
                          className="primary"
                          disabled={
                            locked ||
                            !target ||
                            !validSpot(house, room, obj.id, ...target)
                          }
                          onClick={() =>
                            edit("place", { x: target[0], y: target[1], flip })
                          }
                        >
                          確認擺放
                        </button>
                      </>
                    ) : (
                      <>
                        <small>
                          {obj.owner
                            ? obj.owner === me.id
                              ? "我的擺設"
                              : "其他成員的擺設"
                            : "公共擺設"}{" "}
                          · {rooms[obj.room] || "已收納"}
                        </small>
                        {obj.sku === "plot" &&
                          obj.room === "garden" &&
                          room === "garden" &&
                          (grow ? (
                            <>
                              <p>
                                {grow.name} 種的
                                {crops.find((c) => c.id === grow.id).name} ·
                                每人 {grow.reward} 星
                              </p>
                              <progress
                                max={grow.end - grow.start}
                                value={Math.max(0, now - grow.start)}
                              />
                              <button
                                className="primary"
                                disabled={locked || now < grow.end}
                                onClick={() => edit("harvest")}
                              >
                                {now < grow.end
                                  ? "還有 " + remaining(grow.end - now)
                                  : "收成並發給所有成員"}
                              </button>
                            </>
                          ) : (
                            <>
                              <small>
                                選一種免費播種，成熟後任何人都可以收成。
                              </small>
                              {crops.map((c) => (
                                <button
                                  key={c.id}
                                  disabled={locked}
                                  onClick={() => edit("plant", { crop: c.id })}
                                >
                                  <Sprout size={17} color={c.color} />
                                  {c.name} · {c.hours}h · 每人 {c.reward} 星
                                </button>
                              ))}
                            </>
                          ))}
                        {!grow && editable(obj, me) && (
                          <>
                            <button disabled={locked} onClick={() => move(obj)}>
                              {obj.room ? "移動擺設" : "開始擺放"}
                            </button>
                            {obj.room && (
                              <button
                                disabled={locked}
                                onClick={() => edit("pack")}
                              >
                                收回倉庫
                              </button>
                            )}
                          </>
                        )}
                      </>
                    )}
                    <button onClick={clear}>返回</button>
                  </div>
                ) : tab === "shop" ? (
                  <>
                    <div className="estate-cats">
                      {Object.entries(kinds).map(([k, n]) => (
                        <button
                          key={k}
                          aria-pressed={kind === k}
                          onClick={() => setKind(k)}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                    <div className="estate-grid">
                      {catalog.filter((i) => i.kind === kind).map(button)}
                    </div>
                  </>
                ) : tab === "wear" ? (
                  <>
                    <div className="estate-display">
                      <Art wear={wear} />
                      <div
                        className="estate-cats"
                        style={{ justifyContent: "center" }}
                      >
                        {["male", "female"].map((body) => (
                          <button
                            key={body}
                            aria-pressed={(wear.body || "male") === body}
                            disabled={locked}
                            onClick={() =>
                              run({
                                action: "body",
                                room,
                                body,
                                version: inventory.version,
                              })
                            }
                          >
                            {body === "male" ? "男角色" : "女角色"}
                          </button>
                        ))}
                      </div>
                    </div>
                    {!inventory.owned.length && (
                      <p>還沒有新衣服，到商店試穿看看吧。</p>
                    )}
                    <div className="estate-grid">
                      {catalog
                        .filter((i) => inventory.owned.includes(i.id))
                        .map(button)}
                    </div>
                  </>
                ) : tab === "fund" ? (
                  <>
                    <p>在商店選擇「一起募捐」，就可以和大家一起添購擺設。</p>
                    {Object.keys(house.funds).length === 0 && (
                      <small>尚無進行中的募捐</small>
                    )}
                    {Object.entries(house.funds).map(([sku, n]) => {
                      const area = sku.startsWith("expand-")
                        ? sku.slice(7)
                        : room;
                      const i = itemFor(sku) || expandItem(house, area);
                      return (
                        <button
                          className="estate-project"
                          key={sku}
                          onClick={() => {
                            open(i, true);
                            setOffer((o) => ({ ...o, area }));
                          }}
                        >
                          {i.name} · {n} / {i.price} 星
                          <progress max={i.price} value={n} />
                        </button>
                      );
                    })}
                  </>
                ) : (
                  <>
                    {tab === "farm" && (
                      <>
                        <p>
                          農地 {fields.length} / {fieldCap(house)} ·
                          收成時全員獲得星星，包含離線成員。
                        </p>
                        <button
                          disabled={fields.length >= fieldCap(house)}
                          onClick={() => open(itemFor("plot"))}
                        >
                          添購農地 · 120 星
                        </button>
                      </>
                    )}
                    {tab === "farm" && (
                      <div className="crop-guide">
                        {crops.map((c) => (
                          <div key={c.id}>
                            <Sprout size={14} color={c.color} /> {c.name}{" "}
                            <small>{c.hours} 小時</small>
                            {star(c.reward)}
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="estate-grid">
                      {(tab === "farm"
                        ? fields
                        : house.items.filter((i) => editable(i, me))
                      ).map((i) => (
                        <button
                          className="estate-product"
                          key={i.id}
                          onClick={() => inspect(i)}
                        >
                          <Art item={itemFor(i.sku)} crop={i.crop} />
                          {itemFor(i.sku).name}
                          <small>
                            {i.crop
                              ? now >= i.crop.end
                                ? "可收成"
                                : remaining(i.crop.end - now)
                              : rooms[i.room] || "待擺放"}{" "}
                            · {i.owner ? "私人" : "公共"}
                          </small>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
