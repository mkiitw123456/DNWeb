const clamp = value => Math.min(1, Math.max(0, value));
export const inks = ["#8bc7ff", "#f3cd83", "#ff878e", "#7ff5dd"];

// Centered in a 230 x 212 reel. Negative time pulls light into the old card.
export function starImpact(ctx, age, rank, color) {
  const duration = 0.64 + rank * 0.34;
  if (age < -0.85 || age >= duration) return;
  const charging = age < 0;
  const t = charging ? 1 + age / 0.85 : age / duration;
  const intensity = charging ? t * t : (1 - t) ** 2;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const halo = ctx.createRadialGradient(0,0,0,0,0,145);
  halo.addColorStop(0,"#fff");
  halo.addColorStop(0.32,color+"aa");
  halo.addColorStop(1,color+"00");
  ctx.fillStyle = halo;
  ctx.globalAlpha = intensity * (charging ? 0.25 : 0.78);
  ctx.fillRect(-145,-145,290,290);
  if (!charging) {
    const radius = 15 + 152 * (1 - (1-t)**4);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = intensity;
    ctx.beginPath();
    ctx.arc(0,0,radius,0,Math.PI*2);
    ctx.stroke();
    ctx.scale(1,0.045 + t*0.04);
    ctx.fillRect(-145,-145,290,290);
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
  }
  for (let i=0; i<16+rank*12; i++) {
    const phase = clamp((t - (i%5)*0.035)/0.86);
    const angle = i*2.39996 + (charging ? phase*1.3 : phase*0.13);
    const distance = (90 + i*37%92) * (charging ? 1-phase**2 : 1-(1-phase)**3);
    ctx.save();
    ctx.translate(Math.cos(angle)*distance, Math.sin(angle)*distance);
    ctx.rotate(angle);
    ctx.globalAlpha = Math.sin(Math.PI * phase)**0.65;
    ctx.fillStyle = i%4 ? color : "#fff5d7";
    const length = charging ? 1+12*phase : 2+(1-phase)**3*(16+rank*9);
    ctx.beginPath();
    ctx.moveTo(-length,0);
    ctx.lineTo(0, -1.1);
    ctx.lineTo(3,0);
    ctx.lineTo(0,1.1);
    ctx.fill();
    if (!charging && i%3===0) {
      ctx.rotate(phase*4);
      ctx.fillRect(-1,-4,2,8);
      ctx.fillRect(-4,-1,8,2);
    }
    ctx.restore();
  }
  ctx.restore();
}
