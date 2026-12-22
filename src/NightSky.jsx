import { frameGate, rendered } from "./frameRate.js";
import { useEffect, useRef } from "react";

// The stars form three trails above the ridge, filled in check-in order.
const stars = [
  [20,37],[36,27],[51,31],[60,18],[76,14],[84,22],[103,18],[114,10],
  [130,34],[141,26],[157,30],[166,18],[181,21],[194,12],[206,16],[218,8],
  [236,28],[249,19],[259,24],[270,13],[284,17],[292,27],[307,23],[313,11],
];

export default function NightSky({ count, playing, constellations = null }) {
  const canvas = useRef(null);
  const clock = useRef({ seconds: 0, nextMeteor: 5 + Math.random() * 5, meteor: null });
  useEffect(() => {
    const node = canvas.current;
    const ctx = node.getContext("2d");
    if (!ctx) return;
    const width = 320, height = 96;
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, "#121a38"); sky.addColorStop(.65, "#474368"); sky.addColorStop(1, "#ce886f");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    function block(x, y, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    }
    for (let i = 0; i < 74; i++)
      block((i * 83) % width, (i * 29) % 61, 1, 1, "#79809d");
    ctx.globalAlpha = constellations ? 0.28 : 1;
    stars.slice(0, count).forEach(([x,y], i) => {
      if (i % 8) {
        ctx.strokeStyle = "#777b9e";
        ctx.beginPath(); ctx.moveTo(...stars[i-1]); ctx.lineTo(x,y); ctx.stroke();
      }
      block(x-2,y,5,1,"#ffdc94"); block(x,y-2,1,5,"#ffdc94"); block(x,y,1,1,"#fff6cf");
    });
    ctx.globalAlpha = 1;

    // Personal constellation grid: 8 columns x 3 rows, lit entries keep their tier color.
    const litPoints = [];
    if (constellations?.length) {
      const columns = Math.ceil(constellations.length / 3);
      constellations.forEach((entry, i) => {
        if (!Array.isArray(entry.starMap)) return;
        const ox = (i % columns) * (320 / columns) + 4;
        const oy = Math.floor(i / columns) * 19 + 5;
        const points = entry.starMap.map(([x, y]) => [ox + x * 32, oy + y * 13]);
        ctx.globalAlpha = entry.lit ? 0.95 : 0.16;
        ctx.strokeStyle = entry.lit ? entry.color : "#9aa0bd";
        ctx.lineWidth = 1;
        ctx.beginPath();
        points.forEach(([x, y], j) => j ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.stroke();
        points.forEach(([x, y]) => {
          block(Math.round(x), Math.round(y), 1, 1, entry.lit ? "#fff4cf" : "#a8adc7");
          if (entry.lit) litPoints.push([Math.round(x), Math.round(y)]);
        });
      });
      ctx.globalAlpha = 1;
    }

    for (let x = 0; x < width; x += 2) {
      const ridge = Math.round(65 + 8*Math.sin(x/21) - 5*Math.cos(x/12));
      block(x,ridge,2,height-ridge,"#413d5d");
      const hill = Math.round(79 + 8*Math.cos(x/48) + 2*Math.sin(x/14));
      block(x,hill,2,height-hill,"#242940");
    }
    // Lamplit timber cabin and fire pit on the ridge.
    block(73,62,32,18,"#704737");
    for(let y=64;y<79;y+=3) block(72,y,34,1,"#946548");
    for(let i=0;i<10;i++) block(69+i*2,63-i,40-i*4,2,"#364256");
    block(78,67,6,12,"#443530");block(91,67,9,6,"#ffd998");
    block(95,67,1,6,"#725342");block(91,70,9,1,"#725342");
    block(115,80,11,2,"#625654");
    // Keep the terrain, dome and trail lines in a static layer.
    const backdrop = document.createElement("canvas");
    backdrop.width = width;
    backdrop.height = height;
    backdrop.getContext("2d").drawImage(node, 0, 0);
    const time = clock.current;
    function paint() {
      ctx.drawImage(backdrop, 0, 0);
      const flame=Math.round(2*Math.sin(time.seconds*7));
      block(118,76-flame,5,5+flame,"#fa9352");block(120,78-flame,2,3+flame,"#ffda80");
      for (let i = 0; i < 74; i++) {
        const pulse = (1 + Math.sin(time.seconds * (0.85 + (i % 4) / 5) + i * 2.4)) / 2;
        ctx.globalAlpha = pulse * 0.85;
        block((i * 83) % width, (i * 29) % 61, 1, 1, "#f5ebdf");
      }
      for (let i = 0; i < Math.min(count, stars.length); i++) {
        const [x,y] = stars[i];
        ctx.globalAlpha = (1 + Math.sin(time.seconds * 1.2 + i * 2)) * 0.32;
        block(x-3,y,7,1,"#ffe8a6"); block(x,y-3,1,7,"#ffe8a6");
      }
      litPoints.forEach(([x, y], i) => {
        ctx.globalAlpha = (1 + Math.sin(time.seconds * 1.4 + i)) * 0.4;
        block(x-1,y,3,1,"#fff8da"); block(x,y-1,1,3,"#fff8da");
      });
      if (time.seconds >= time.nextMeteor) {
        time.meteor = { start: time.seconds, x: 75 + Math.random() * 235, y: 3 + Math.random() * 10 };
        time.nextMeteor = time.seconds + 14 + Math.random() * 16;
      }
      if (time.meteor) {
        const { start, x, y } = time.meteor;
        const progress = (time.seconds - start) / 1.1;
        if (progress < 1) {
          for (let tail = 8; tail >= 0; tail--) {
            const offset = progress * 58 - tail * 2;
            if (offset < 0) continue;
            ctx.globalAlpha = Math.min(1, progress * 8, (1-progress) * 5) * (1 - tail / 10);
            block(Math.round(x-offset), Math.round(y+offset*0.48), 2, 1, tail ? "#b7c9ef" : "#fff8da");
          }
        } else time.meteor = null;
      }
      ctx.globalAlpha = 1;
    }
    paint();
    if (!playing) return;
    let visible = false, timer = null, last = 0;
    const due=frameGate();
    function loop(now){
      if(due(now)){
        time.seconds+=Math.min(.15,(now-last)/1000)
        last=now
        paint()
        rendered("觀星台")
      }
      timer=requestAnimationFrame(loop)
    }
    function updatePlayback() {
      cancelAnimationFrame(timer);
      if (!visible || document.hidden) return;
      last = performance.now();
      due(last,true);
      timer=requestAnimationFrame(loop);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      updatePlayback();
    });
    observer.observe(node);
    document.addEventListener("visibilitychange", updatePlayback);
    return () => {
      cancelAnimationFrame(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", updatePlayback);
    };
  }, [count, playing, constellations]);
  return <canvas ref={canvas} width="320" height="96" aria-hidden="true" />;
}
