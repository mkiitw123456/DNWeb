import "./winter.css";
import { useSeasonTheme } from "./SeasonTheme.jsx";
import { frameGate, rendered } from "./frameRate.js";
import { dailyCheckInStars } from "../shared/check-in.js";
import { constellations } from "../shared/constellation-catalog.js";
import { ScenerySelect, useLobbyScenery } from "./LobbyScenery.jsx";
import Observatory from "./Observatory.jsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Fish, Stars, Pause, Play, Waves, RotateCcw, Orbit, BookOpen, Sparkles } from "lucide-react";
import FishGuide, {FishPortrait} from "./FishGuide.jsx";
import ConstellationGuide from "./ConstellationGuide.jsx";
import StarDrawReveal from "./StarDrawReveal.jsx";
import StarTenReveal from "./StarTenReveal.jsx";
import { fishById, fishTiers } from "../shared/fish-catalog.js";
import { Button } from "./ui.jsx";
import { paintPearlLight, evolutionFocus, feedDuration, reconcileSchool, makeSeabed, renderSeabed, makeFrame, paintTank, tankCamera, tankHeight, tankWidth, zoomTank } from "./aquariumScene.js";
import { observeAquariumCanvas } from "./aquariumCanvas.js";
import "./aquarium.css";
import "./aquariumSeason.css";

function useSceneMotion(key, respectReducedMotion = false) {
  const media = "(prefers-reduced-motion: reduce)";
  function read() {
    try {
      const choice = localStorage.getItem(key);
      if (choice === "play" || choice === "pause") return choice === "play";
    } catch { /* Use the default for this visit. */ }
    return !respectReducedMotion || !window.matchMedia(media).matches;
  }
  const [playing, setPlaying] = useState(read);
  useEffect(() => {
    const preference = window.matchMedia(media);
    const sync = () => setPlaying(read());
    const storage = event => { if (event.key === key || event.key === null) sync(); };
    window.addEventListener("storage", storage);
    if (respectReducedMotion) preference.addEventListener("change", sync);
    return () => {
      window.removeEventListener("storage", storage);
      preference.removeEventListener("change", sync);
    };
  }, [key, respectReducedMotion]);
  function toggle() {
    setPlaying(!playing);
    try { localStorage.setItem(key, playing ? "pause" : "play"); }
    catch { /* Keep the choice for this visit. */ }
  }
  return { playing, toggle };
}

function tankBackdrop({id, primary, secondary, deep}) {
  if (id === "none") return undefined;
  return {"--tank-key": primary, "--tank-fill": secondary, "--tank-deep": deep};
}

// A repeatable seed and a mix of all four tiers keep comparisons independent
// of the guild's live catch and distribute the fish across the opening view.
const previewSchool = [
  "mint", "pennant", "honey", "orchid", "cobalt", "tux", "aurora", "cherry", "rice", "tiger",
  "coral-clown", "pea-puffer", "sand-cory", "glass-glider", "maple", "plume", "mint", "honey", "cherry", "frost-marlin",
];

export function ThemeTankPreview() {
  const season = useSeasonTheme();
  return <div className="scenery-aquarium tank-preview">
    <div className="aquarium-stage" data-tank-season={season.id} style={tankBackdrop(season)}>
      <AquariumScene preview season={season} total={previewSchool.length} capacity={previewSchool.length}
        day="preview-28" playing species={previewSchool} />
    </div>
  </div>;
}

function AquariumScene({ season, preview = false, total, capacity, day, playing, species, owners, meal, finishMeal }) {
  const canvas = useRef(null);
  const school = useRef(null);
  const tooltip = useRef(null);
  const fishOwners = useRef(owners);
  const elapsed = useRef(0);
  const feed = useRef(null);
  useEffect(() => {
    if (!meal || meal.day !== day) {
      feed.current = null;
    } else if (meal.pending) {
      feed.current = { pending: true, start: elapsed.current, result: meal };
    } else {
      const start = feed.current?.start ?? elapsed.current;
      const changed = meal.before.some((id,i)=>id !== meal.species[i]);
      const evolutionDelay = changed ? Math.max(0, elapsed.current - start - 2.3) : 0;
      feed.current = { ...feed.current, start, evolutionDelay, pending: false, result: meal, finish: finishMeal };
    }
    repaint.current?.();
  },[meal,day,finishMeal]);
  const repaint = useRef(null);
  const enabled = useRef(playing);
  const resetView = useRef(null);
  const theme = useRef(season);
  useEffect(() => {
    theme.current = season;
    repaint.current?.();
  }, [season]);

  useEffect(() => {
    fishOwners.current = owners;
    enabled.current = playing;
    school.current = reconcileSchool(school.current, total, day, capacity, elapsed.current, playing, species);
    repaint.current?.();
  }, [total, capacity, day, playing, species, owners]);

  useEffect(() => {
    const node = canvas.current;
    const stage = node.parentElement;
    const display = node.getContext("2d");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let geometry, geometryTheme;
    let bed, buffer, present;
    let camera = tankCamera(), drag = null;
    let lamp;
    function readLamp() {
      return parseInt(getComputedStyle(node).getPropertyValue("--accent").trim().slice(1), 16) || 0;
    }
    lamp = readLamp();
    let onScreen = true, frame = 0, previous = null;
    let pointer = null;
    const tip = tooltip.current;
    function updateTooltip() {
      const image = buffer?.image;
      if (!pointer || !buffer?.fishIds) { tip.hidden = true; return; }
      const x = Math.floor(pointer.u * image.width), y = Math.floor(pointer.v * image.height);
      const id = buffer.fishIds[y * image.width + x];
      if (!id) { tip.hidden = true; return; }
      const name = fishOwners.current?.[id - 1];
      const label = name ? `抽到的人：${name}` : "尚無抽取者紀錄";
      if (tip.textContent !== label) tip.textContent = label;
      tip.hidden = false;
      const half = tip.offsetWidth / 2;
      tip.style.left = Math.max(half, Math.min(stage.clientWidth-half,node.offsetLeft+pointer.u*node.clientWidth))+"px";
      tip.style.top = Math.max(tip.offsetHeight+2,node.offsetTop+pointer.v*node.clientHeight-8)+"px";
    }
    function leave() {
      pointer = null;
      if (buffer) buffer.fishIds = null;
      tip.hidden = true;
    }
    function paint() {
      const {id, primary, secondary} = theme.current;
      if (!geometryTheme || geometryTheme.id !== id || geometryTheme.primary !== primary || geometryTheme.secondary !== secondary) {
        geometry = makeSeabed(theme.current);
        geometryTheme = theme.current;
        bed.camera = null;
      }
      if (bed.camera !== camera) renderSeabed(bed, geometry, camera, lamp);
      const { fish, arrivals } = school.current;
      if (pointer && !buffer.fishIds) buffer.fishIds = new Uint8Array(buffer.pixels.length);
      if (feed.current && !feed.current.pending && elapsed.current-feed.current.start >= feedDuration + (feed.current.evolutionDelay || 0)) {
        const {finish} = feed.current;
        feed.current = null;
        finish(null);
      }
      paintTank(bed, buffer, fish, elapsed.current, arrivals, feed.current, theme.current);
      present(buffer.image);
      if (!preview) rendered("魚缸");
      const activeFeed = feed.current;
      if (activeFeed?.plans) paintPearlLight(display, camera, activeFeed, elapsed.current-activeFeed.start-(activeFeed.evolutionDelay || 0));
      const focus = activeFeed && !reducedMotion.matches &&
        evolutionFocus(camera, activeFeed, elapsed.current-activeFeed.start-(activeFeed.evolutionDelay || 0));
      node.style.transform = focus ? `translate(${focus.x*100}%,${focus.y*100}%) scale(${focus.scale})` : "";
      if (focus) tip.hidden = true;
      else if (pointer) updateTooltip();
    }
    const due=frameGate();
    function draw(now) {
      frame = 0;
      if (due(now,previous===null || (!enabled.current && !feed.current))) {
        if ((enabled.current || feed.current) && previous !== null) {
          const step = Math.min(.1, (now - previous) / 1000);
          elapsed.current += step;
        }
        previous = now;
        paint();
      }
      if (enabled.current || feed.current) frame = requestAnimationFrame(draw);
    }
    function setView(next) {
      if (next === camera) return;
      camera = next;
      if (bed && !frame && onScreen && !document.hidden) frame = requestAnimationFrame(draw);
    }
    function orbit(yaw, pitch) {
      setView(tankCamera(yaw, pitch, camera.width, camera.height, camera));
    }
    resetView.current = () => setView(tankCamera(undefined, undefined, camera.width, camera.height));
    function wheel(event) {
      if (event.ctrlKey || event.metaKey) return;
      const mode = event.deltaMode;
      if (!event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const bounds = node.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      event.preventDefault();
      const unit = mode === WheelEvent.DOM_DELTA_LINE ? 16 : mode === WheelEvent.DOM_DELTA_PAGE ? bounds.height : 1;
      setView(zoomTank(camera, Math.exp(-0.0017 * unit * event.deltaY),
        (event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height));
    }
    function startDrag(event) {
      if (!event.isPrimary || event.button !== 0 || drag) return;
      const bounds = node.getBoundingClientRect();
      drag = {id: event.pointerId, x: event.clientX, y: event.clientY, width: bounds.width, height: bounds.height};
      leave();
      node.setPointerCapture(event.pointerId);
      node.classList.add("is-dragging");
    }
    function moveDrag(event) {
      if (!drag && event.pointerType !== "touch" && buffer) {
        pointer = {u:event.offsetX / node.clientWidth, v:event.offsetY / node.clientHeight};
        if (!buffer.fishIds) paint();
        else updateTooltip();
        return;
      }
      if (event.pointerId !== drag?.id) return;
      const dx = (event.clientX - drag.x) / drag.width;
      const dy = (event.clientY - drag.y) / drag.height;
      drag.x = event.clientX;
      drag.y = event.clientY;
      orbit(camera.yaw - dx * 2 * Math.PI, camera.pitch + dy * 2);
    }
    function endDrag(event) {
      if (event.pointerId !== drag?.id) return;
      drag = null;
      node.classList.remove("is-dragging");
      if (node.hasPointerCapture(event.pointerId)) node.releasePointerCapture(event.pointerId);
    }
    function keyDown(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const steps = {ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1]};
      if (event.key === "Home") resetView.current();
      else if (event.key === "+" || event.key === "=") setView(zoomTank(camera, 1.2));
      else if (event.key === "-") setView(zoomTank(camera, 1 / 1.2));
      else if (steps[event.key]) {
        const [x, y] = steps[event.key];
        orbit(camera.yaw + x, camera.pitch + y);
      } else return;
      event.preventDefault();
    }
    function resume() {
      cancelAnimationFrame(frame);
      frame = 0;
      previous = null;
      if (bed && onScreen && !document.hidden) {
        paint();
        if (enabled.current || feed.current) frame = requestAnimationFrame(draw);
      }
    }
    const stopResizing = observeAquariumCanvas(node, tankWidth / tankHeight, 768, (width, height, resolve) => {
      bed = makeFrame(width, height);
      buffer = makeFrame(width, height);
      present = resolve;
      camera = tankCamera(camera.yaw, camera.pitch, width, height, camera);
      resume();
    });
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      resume();
    });
    observer.observe(node);
    const themeObserver = new MutationObserver(() => {
      const next = readLamp();
      if (next === lamp) return;
      lamp = next;
      if (bed) bed.camera = null;
      resume();
    });
    themeObserver.observe(document.documentElement, {attributes:true, attributeFilter:["style","class"]});
    const controls = preview ? {} : {pointerleave: leave, pointerdown: startDrag, pointermove: moveDrag, pointerup: endDrag, pointercancel: endDrag, lostpointercapture: endDrag, keydown: keyDown};
    for (const [name, handler] of Object.entries(controls)) node.addEventListener(name, handler);
    if (!preview) stage.addEventListener("wheel", wheel, { passive: false });
    document.addEventListener("visibilitychange", resume);
    repaint.current = resume;
    return () => {
      cancelAnimationFrame(frame);
      stopResizing();
      observer.disconnect();
      themeObserver.disconnect();
      for (const [name, handler] of Object.entries(controls)) node.removeEventListener(name, handler);
      stage.removeEventListener("wheel", wheel);
      resetView.current = null;
      document.removeEventListener("visibilitychange", resume);
      repaint.current = null;
    };
  }, [preview]);
  if (preview) return <canvas ref={canvas} width={tankWidth} height={tankHeight} role="img"
    aria-label={`${season.label}水族箱預覽`} />;
  return <>
    <canvas ref={canvas} width={tankWidth} height={tankHeight} tabIndex={0} role="img"
      aria-label="立體水族箱，拖曳或使用方向鍵旋轉，滾輪或加減鍵縮放，Home 鍵重設視角和倍率" />
    <span ref={tooltip} role="tooltip" className="aquarium-catch-tooltip" hidden />
    <span className="aquarium-orbit-hint" aria-hidden="true"><Orbit size={13} />拖曳旋轉 · 滾輪縮放</span>
    <button type="button" className="aquarium-reset-view" aria-label="重設水族箱視角" title="重設視角" onClick={() => resetView.current?.()}><RotateCcw size={15} /></button>
  </>;
}

export default function Aquarium({ aquarium, constellation, stars, onCheckIn, onFeed, onDraw, onExchange, busy, memberId, onTankVisible }) {
  const [scene, chooseScene] = useLobbyScenery(memberId);
  if (!aquarium) return null;
  return <SceneryCard key={scene} {...{ aquarium, constellation, stars, onCheckIn, onFeed, onDraw, onExchange, busy, memberId, scene, chooseScene,onTankVisible }} />;
}

function SceneryCard({ aquarium, constellation, stars, onCheckIn, onFeed, onDraw, onExchange, busy, memberId, scene, chooseScene,onTankVisible }) {
  const season = useSeasonTheme();
  const winter = season.id === "christmas";
  const sceneNode=useRef(null);
  useEffect(()=>{
    if (scene !== "aquarium" || !onTankVisible) return;
    const observer=new IntersectionObserver(([entry])=>onTankVisible(entry.isIntersecting));
    observer.observe(sceneNode.current);
    return ()=>{observer.disconnect();onTankVisible(false);};
  },[scene,onTankVisible]);
  const [meal,setMeal] = useState(null);
  const [mealNotice,setMealNotice] = useState("");
  const [feeding,setFeeding] = useState(false);
  const feedLock = useRef(false);
  async function serve() {
    if (feedLock.current || meal) return;
    feedLock.current = true;
    setFeeding(true);
    setMealNotice("");
    const before = aquarium.species ?? [];
    setMeal({ day: aquarium.day, pending: true, before, species: before, totalCheckIns: aquarium.totalCheckIns });
    try {
      const result = await onFeed();
      setMeal(current => current?.pending && current.day === result?.day ? result : null);
    } catch (err) {
      setMeal(null);
      setMealNotice(err.message || "餵食未完成，請再試一次。");
    } finally {
      feedLock.current = false;
      setFeeding(false);
    }
  }
  const [guideOpen, setGuideOpen] = useState(false);
  const [starGuideOpen, setStarGuideOpen] = useState(false);

  const drawLock = useRef(false);
  const roundNumber = useRef(0);
  const [drawBusy, setDrawBusy] = useState(false);
  const [reveal, setReveal] = useState(null);
  const { day, fishCount, capacity, checkedInToday, totalCheckIns } = aquarium;
  const endMeal = useRef(null);
  endMeal.current = () => {
    if (meal?.day === day && !meal.pending && !meal.remote) {
      const evolved = meal.species.filter((id,i)=>id !== meal.before[i]).map(id=>fishById.get(id)?.name);
      setMealNotice(evolved.length ? `發現了${evolved.join("、")}，已收入你的圖鑑。` : "魚群吃飽了。");
    }
    setMeal(null);
  };
  const finishMeal = useCallback(()=>endMeal.current(),[]);
  useEffect(()=>{setMeal(null);setMealNotice("");},[day]);
  const lastTank=useRef(aquarium);
  useEffect(()=>{
    const previous=lastTank.current;
    lastTank.current=aquarium;
    if(scene!=="aquarium" || document.hidden || previous.day!==aquarium.day || meal || feedLock.current ||
        aquarium.feeds <= (previous.feeds ?? 0)) return;
    // When several events arrive together, only animate known transformations.
    const before=previous.totalCheckIns===aquarium.totalCheckIns ? previous.species : aquarium.species;
    setMeal({...aquarium,before,remote:true});
  },[aquarium,meal,scene]);
  const full = fishCount >= capacity;
  const tank = scene === "aquarium", sky = scene === "sky";
  const motionName = tank ? "魚群" : "星空";
  const { playing, toggle } = useSceneMotion(`ddstar-${scene}-motion`, !tank);
  // A dialog covers the canvas without moving it outside the viewport.
  // Suspend just the background renderer, keeping playback preferences intact.
  const animateScene = playing && !reveal && !starGuideOpen && !guideOpen;
  const Icon = tank ? Fish : Stars;
  const catchOfDay = fishById.get(aquarium.todayFish);
  const drawing = busy || drawBusy || !!reveal;
  const canPay = constellation &&
    stars >= constellation.cost;
  const population = tank
    ? `缸內 ${fishCount} 尾魚，上限 ${capacity} 尾`
    : `已點亮 ${constellation?.litCount ?? 0} 座星座，共 ${constellation?.total ?? constellations.length} 座`;
  const draw = async (payload = {}, repeat = false) => {
    if (drawLock.current || busy || (repeat ? !reveal?.result : drawing) || !onDraw || (payload.paid ? !canPay : !constellation?.freeAvailable)) return;
    const count = payload.count || 1;
    if (payload.paid && stars < count * constellation.cost) return;
    drawLock.current = true;
    const round = ++roundNumber.current;
    setDrawBusy(true);
    setReveal({ round, count, result: null });
    try {
      const result = await onDraw(payload);
      setReveal(result ? { round, count, result } : null);
    } finally {
      drawLock.current = false;
      setDrawBusy(false);
    }
  };
  const repeatCost = (constellation?.cost ?? 3) * (reveal?.count ?? 1);
  const repeatProps = {
    repeatCost,
    canRepeat: !!onDraw && !busy && !drawBusy && !!constellation && stars >= repeatCost,
    onRepeat: () => draw({paid:true, count:reveal.count}, true),
  };
  return (
    <section className={`guild-aquarium scenery-${scene}`} aria-labelledby="aquarium-title">
      <div className="aquarium-copy">
        <div className="scenery-heading">
          <div className="aquarium-season">{tank ? <Waves size={15} /> : <Icon size={15} />}公會簽到 · 每日上午 9 點更新</div>
          <ScenerySelect value={scene} onChange={chooseScene} />
        </div>
        <h2 id="aquarium-title">{tank ? "潮汐水族箱" : "山頂觀星台"}</h2>
        {tank && <p>{full ? "魚缸滿座了，新抽到的魚會接替一尾夥伴。" : "每天簽到抽一尾魚，加入公會魚缸與你的圖鑑。"}</p>}
        {sky && <p>每日簽到送一次免費觀星；用星星加抽，收集碎片點亮星座圖鑑。</p>}
        <div className="aquarium-actions">
          <Button primary={!checkedInToday} disabled={drawing || checkedInToday} onClick={() => onCheckIn(scene)}>
            {checkedInToday ? <Check size={15} /> : <Icon size={15} />}
            {aquarium.checking ? "簽到同步中…" : checkedInToday ? "今日已簽到" : `今日簽到 · +${dailyCheckInStars} 星`}
          </Button>
          <Button type="button" onClick={toggle}>
            {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
            {playing ? "暫停" : "播放"}{motionName}
          </Button>
          {tank && <Button type="button" onClick={serve} disabled={busy || feeding || !!meal || !fishCount || stars < 3}
            title="消耗 3 顆星星餵魚">{meal || feeding ? "餵食中…" : "餵魚 · 3 星"}</Button>}
          {tank && <Button type="button" onClick={()=>setGuideOpen(true)}><BookOpen size={14} />魚種圖鑑</Button>}
          {sky && <>
            <Button primary disabled={drawing || !constellation?.freeAvailable} onClick={() => draw()}>
              <Stars size={14} />{constellation?.freeAvailable ? "免費觀星" : "今日已免費觀星"}
            </Button>
            <Button disabled={drawing || !canPay} onClick={() => draw({ paid: true })}>
              <Sparkles size={14} />抽取星卡消耗{constellation?.cost ?? 3}星
            </Button>
            <Button disabled={drawing || !constellation || stars < constellation.cost * 10} onClick={() => draw({ paid: true, count: 10 })}>
              <Stars size={14}/>十連抽 · {(constellation?.cost ?? 3) * 10} 星
            </Button>
            <Button type="button" disabled={drawing} onClick={()=>setStarGuideOpen(true)}><BookOpen size={14} />星座圖鑑</Button>
          </>}
          <span aria-live="polite">今日 {totalCheckIns} 人次</span>
        </div>
        {tank && mealNotice && <p role="status">{mealNotice}</p>}
        {tank && catchOfDay && <button type="button" className="daily-fish" onClick={()=>setGuideOpen(true)}
          style={{"--fish-ink":fishTiers[catchOfDay.tier].color}}>
          <FishPortrait species={catchOfDay} /><span><small>今日漁獲 · {fishTiers[catchOfDay.tier].name}</small><strong>{catchOfDay.name}</strong></span>
        </button>}
        {sky && <div className="daily-star" aria-live="polite">
          <Stars size={22} aria-hidden="true" />
          <span><small>今日星象 · 星座收集</small><strong>已點亮 {constellation?.litCount ?? 0} / {constellation?.total ?? constellations.length} 座 · 星塵 {constellation?.dust ?? 0}</strong></span>
        </div>}
      </div>
      <div ref={sceneNode} className="aquarium-stage" data-tank-season={tank ? season.id : undefined} style={tank ? tankBackdrop(season) : undefined}>
        {tank ? <AquariumScene season={season} total={totalCheckIns} capacity={capacity} day={day} playing={animateScene} species={aquarium.species} owners={aquarium.owners} meal={meal} finishMeal={finishMeal} /> : <Observatory winter={winter} count={fishCount} playing={animateScene} constellations={sky ? constellation?.entries : null} />}
        {winter && !tank && <div aria-hidden="true" className="winter-snow" />}
        <span className="aquarium-population" aria-label={population}>
          <Icon size={13} aria-hidden="true" />
          {tank ? fishCount : constellation?.litCount ?? 0}
          <span>/ {tank ? capacity : constellation?.total ?? constellations.length}</span>
        </span>
      </div>
      {guideOpen && <FishGuide aquarium={aquarium} onClose={()=>setGuideOpen(false)} />}
      {starGuideOpen && constellation && (
        <ConstellationGuide
          memberId={memberId}
          constellation={constellation}
          stars={stars}
          busy={drawing}
          onClose={()=>setStarGuideOpen(false)}
          onExchange={onExchange}
        />
      )}
      {reveal?.count === 10 ? <StarTenReveal key={reveal.round} {...repeatProps} result={reveal.result} onDone={() => setReveal(null)} /> : reveal && (
        <StarDrawReveal key={reveal.round} {...repeatProps}
          result={reveal.result}
          onDone={() => setReveal(null)}
        />
      )}
    </section>
  );
}
