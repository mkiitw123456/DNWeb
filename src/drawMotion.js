import { playSound } from "./sounds.js";
const key = "ddstar.draw-motion";
export function drawMotion() {
  try { return localStorage.getItem(key) === "system" ? "system" : "full"; }
  catch { return "full"; }
}
export function saveDrawMotion(mode) {
  localStorage.setItem(key,mode);
}

// Count only visible playback time. A background tab must not use up the reveal.
export function drawClock() {
  const start = performance.now();
  let paused = 0, hiddenAt = document.hidden ? start : null;
  // A missed browser frame must not strand a pending reveal. Only one
  // callback (native or timer) may advance the current presentation.
  let frame = null, timer, pending, disposed = false, fallback = false;
  function cancel() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    clearTimeout(timer);
  }
  function schedule(callback) {
    if (disposed) return;
    pending = callback;
    if (document.hidden || frame !== null) return;
    const run = stalled => {
      if (disposed || frame !== id) return;
      cancel();
      if (document.hidden) return;
      fallback = stalled;
      pending = null;
      callback(performance.now());
    };
    const id = requestAnimationFrame(() => run(false));
    frame = id;
    timer = setTimeout(() => run(true), fallback ? 34 : 300);
  }
  function visibility() {
    if (document.hidden) { hiddenAt ??= performance.now(); cancel(); }
    else if (hiddenAt !== null) {
      paused += performance.now() - hiddenAt;
      hiddenAt = null;
      if (pending) schedule(pending);
    }
  }
  document.addEventListener("visibilitychange",visibility);
  return {
    elapsed: now => Math.max(0,(hiddenAt ?? now) - start - paused),
    schedule,
    dispose() {
      disposed = true;
      cancel();
      pending = null;
      document.removeEventListener("visibilitychange",visibility);
    },
  };
}

export function drawCue(kind, signal) {
  try { playSound(kind, signal); }
  catch (error) { console.warn("Draw sound unavailable", error.name); }
}
