const key = "ddstar-sound-v1";
const files = {
  choose: "/audio/adventure-select.ogg",
  reveal: "/audio/adventure-reveal.ogg",
  penalty: "/audio/adventure-setback.ogg",
};
const buffers = new Map();
let loadingSamples = false;
let settings = { enabled: true, volume: 0.22 },
  context,
  last = -Infinity,
  lastKind;
const sounds = {
  click: { notes: [620], length: 0.045 },
  success: { notes: [523, 659, 784] },
  error: { notes: [260, 196] },
  tick: { notes: [880] },
  cardPass: { notes: [480], length: 0.038, wave: "triangle" },
  reelStop: { notes: [294], length: .055, wave: "triangle", gainScale: .075 },
  reelCharge: { notes: [196, 247, 330], beat: .075, length: .14, wave: "triangle", gainScale: .14 },
  reelFlip: { notes: [659, 880], beat: .055, length: .075, gainScale: .10 },
  reelBlue: { notes: [587], length: .13, gainScale: .12 },
  reelGold: { notes: [659, 988], beat: .065, length: .17, gainScale: .14 },
  reelRed: { notes: [740, 988, 1245], beat: .07, length: .18, gainScale: .14 },
  reelAncient: { notes: [659, 831, 988, 1319], beat: .09, length: .26, gainScale: .16 },
  coin: { notes: [1047, 1319, 1568, 2093] },
  choose: { notes: [392, 494], beat: 0.045, length: 0.07, wave: "triangle" },
  chooseExtra: { notes: [554, 831], beat: 0.055, length: 0.09 },
  reveal: { notes: [330, 494, 740, 988], beat: 0.055, length: 0.19 },
  steady: { notes: [392, 494, 587], beat: 0.08 },
  jackpot: {
    notes: [523, 659, 784, 1047],
    beat: 0.085,
    length: 0.23,
    wave: "triangle",
  },
  smallGain: { notes: [494, 440], beat: 0.12, length: 0.14 },
  unchanged: { notes: [392, 392], beat: 0.135, length: 0.09 },
  penalty: {
    notes: [330, 262, 196],
    beat: 0.115,
    length: 0.18,
    wave: "triangle",
  },
};
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (
    saved &&
    typeof saved.enabled === "boolean" &&
    Number.isFinite(saved.volume)
  )
    settings = {
      enabled: saved.enabled,
      volume: Math.max(0, Math.min(1, saved.volume)),
    };
} catch {
  /* Storage may be disabled. */
}
export const soundSettings = () => ({ ...settings });
export function configureSound(next) {
  settings = { ...settings, ...next };
  try {
    localStorage.setItem(key, JSON.stringify(settings));
  } catch {
    /* Keep session preference. */
  }
}
export function unlockSound() {
  try {
    if (!settings.enabled || !settings.volume) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    context ||= new Audio();
    if (!loadingSamples) {
      loadingSamples = true;
      for (const [kind, url] of Object.entries(files)) {
        fetch(url)
          .then(async (response) => {
            if (response.ok)
              buffers.set(
                kind,
                await context.decodeAudioData(await response.arrayBuffer()),
              );
          })
          .catch(() => {}); // The synthesized cue also works offline.
      }
    }
    if (context.state === "suspended") context.resume().catch(() => {});
  } catch {
    /* Audio is optional. */
  }
}
export function playSound(kind = "click", signal) {
  if (
    signal?.aborted ||
    !settings.enabled ||
    settings.volume <= 0 ||
    !context ||
    context.state !== "running" ||
    document.hidden
  )
    return;
  const now = context.currentTime;
  if (kind === lastKind && now - last < 0.07) return;
  lastKind = kind;
  last = now;
  const sample = buffers.get(kind);
  if (sample) {
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = sample;
    gain.gain.value = settings.volume * (kind === "penalty" ? 0.25 : 0.55);
    source.connect(gain);
    gain.connect(context.destination);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start();
    return;
  }
  const {
    notes,
    length = 0.16,
    beat = 0.09,
    wave = "sine",
    gainScale = .18,
  } = sounds[kind] || sounds.click;
  notes.forEach((frequency, i) => {
    const oscillator = context.createOscillator(),
      gain = context.createGain();
    const start = now + i * beat;
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(settings.volume * gainScale, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + length + 0.01);
    const cancel = () => { oscillator.disconnect(); oscillator.stop(); };
    signal?.addEventListener("abort", cancel, { once: true });
    oscillator.onended = () => {
      signal?.removeEventListener("abort", cancel);
      oscillator.disconnect();
      gain.disconnect();
    };
  });
}

// Short filtered noise envelopes for the wheel mechanism. No sample downloads.
const wheelBuffers = new Map();
export function wheelSound(kind, delay = 0, speed = 0) {
  if (!settings.enabled || !settings.volume || context?.state !== "running" || document.hidden) return;
  if (kind === "stop") {
    // One bell strike with a faint, faster-decaying metallic overtone.
    const at = context.currentTime;
    for (const [frequency, level, decay] of [[1240, .36, .95], [3290, .065, .32]]) {
      const bell = context.createOscillator();
      const envelope = context.createGain();
      bell.frequency.value = frequency;
      envelope.gain.setValueAtTime(0, at);
      envelope.gain.linearRampToValueAtTime(settings.volume * level, at + .004);
      envelope.gain.exponentialRampToValueAtTime(.00001, at + decay);
      bell.connect(envelope).connect(context.destination);
      bell.start(at);
      bell.stop(at + decay);
    }
    return;
  }
  const tick = kind === "tick";
  const duration = tick ? .04 : .58;
  if (!wheelBuffers.has(kind)) {
    const buffer = context.createBuffer(1, Math.ceil(duration * context.sampleRate), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / context.sampleRate;
      const noise = Math.random() * 2 - 1;
      // A hard contact followed by a short wooden body resonance.
      data[i] = tick
        ? .38 * noise * Math.exp(-1400*t)
          + .56 * Math.sin(2*Math.PI*840*t) * Math.exp(-205*t)
          + .35 * Math.sin(2*Math.PI*1820*t) * Math.exp(-440*t)
        : noise;
    }
    wheelBuffers.set(kind, buffer);
  }
  const source = context.createBufferSource();
  source.buffer = wheelBuffers.get(kind);
  const gain = context.createGain();
  const at = context.currentTime + Math.max(0, delay);
  if (tick) {
    gain.gain.value = settings.volume * .9 / Math.sqrt(Math.max(1, speed / 9));
    source.connect(gain);
  } else {
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.3;
    filter.frequency.setValueAtTime(260, at);
    filter.frequency.exponentialRampToValueAtTime(3200, at + duration);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(settings.volume * .5, at + .35);
    gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
    source.connect(filter).connect(gain);
  }
  gain.connect(context.destination);
  source.start(at);
  return source;
}

export function wheelLatency() {
  if (!context) return 0;
  return Math.min(.2, (context.baseLatency || 0) + (context.outputLatency || 0));
}
