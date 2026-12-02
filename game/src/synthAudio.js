// synthAudio.js — WARDEN CORE: CLOCKWORK OVERLORD
// 100% offline WebAudio synthesis. No audio files, no network, no samples.
// The AudioContext is created lazily on the first sound call (which always
// follows a user gesture: click / key), so the page stays silent before
// that and never violates autoplay policy.
// API: window.PrismAudio = { shoot, hit, graze, parry, dash, waveStart,
//   bossSpawn, gameOver }
// Every method is safe to call before init and safe to call repeatedly;
// sounds are short, quiet (master gain 0.25), and never overlap noisily.

let audioContext = null;
let masterGainNode = null;
let lastShootTime = 0;

function ensureAudioContext() {
  if (audioContext) {
    if (audioContext.state === 'suspended') audioContext.resume();
    return audioContext;
  }
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  audioContext = new AudioContextClass();
  masterGainNode = audioContext.createGain();
  masterGainNode.gain.value = 0.25;
  masterGainNode.connect(audioContext.destination);
  return audioContext;
}

function playOscillatorTone(options) {
  const ctx = ensureAudioContext();
  if (!ctx || !masterGainNode) return;
  const {
    frequency = 440,
    endFrequency = null,
    duration = 0.12,
    type = 'square',
    volume = 0.5,
    delay = 0,
  } = options;
  const startTime = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, startTime);
  if (endFrequency !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), startTime + duration);
  }
  gain.gain.setValueAtTime(0, startTime);
  gain.gain.linearRampToValueAtTime(volume, startTime + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
  osc.connect(gain);
  gain.connect(masterGainNode);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.05);
}

function playFilteredNoiseBurst(options) {
  const ctx = ensureAudioContext();
  if (!ctx || !masterGainNode) return;
  const { duration = 0.15, volume = 0.4, filterFrequency = 1200, delay = 0 } = options;
  const startTime = ctx.currentTime + delay;
  const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFrequency;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, startTime);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(masterGainNode);
  source.start(startTime);
}

function playShootSound() {
  // Rate-limit: a held trigger must not stack into a buzz.
  const now = performance.now();
  if (now - lastShootTime < 45) return;
  lastShootTime = now;
  playOscillatorTone({ frequency: 880, endFrequency: 320, duration: 0.07, type: 'square', volume: 0.22 });
}

function playHitSound() {
  playFilteredNoiseBurst({ duration: 0.1, volume: 0.4, filterFrequency: 900 });
  playOscillatorTone({ frequency: 180, endFrequency: 60, duration: 0.12, type: 'triangle', volume: 0.5 });
}

function playGrazeSound() {
  // Bright rising shimmer: the reward tick of the Graze Ring.
  playOscillatorTone({ frequency: 1320, endFrequency: 1980, duration: 0.09, type: 'sine', volume: 0.3 });
  playOscillatorTone({ frequency: 1980, endFrequency: 2640, duration: 0.09, type: 'sine', volume: 0.18, delay: 0.05 });
}

function playParrySound() {
  // Metallic clang: high ping + low thud.
  playOscillatorTone({ frequency: 2400, endFrequency: 1800, duration: 0.14, type: 'triangle', volume: 0.4 });
  playOscillatorTone({ frequency: 220, endFrequency: 110, duration: 0.16, type: 'sine', volume: 0.5, delay: 0.01 });
  playFilteredNoiseBurst({ duration: 0.08, volume: 0.25, filterFrequency: 4000 });
}

function playDashSound() {
  playFilteredNoiseBurst({ duration: 0.16, volume: 0.3, filterFrequency: 2400 });
  playOscillatorTone({ frequency: 300, endFrequency: 900, duration: 0.14, type: 'sine', volume: 0.2 });
}

function playWaveStartSound() {
  // Three-note brass-ish fanfare, ascending.
  const notes = [392, 523, 659];
  notes.forEach((frequency, i) => {
    playOscillatorTone({ frequency, duration: 0.16, type: 'square', volume: 0.28, delay: i * 0.09 });
  });
}

function playBossSpawnSound() {
  // Low alarm: two dissonant saws falling, then a deep boom.
  playOscillatorTone({ frequency: 110, endFrequency: 55, duration: 0.7, type: 'sawtooth', volume: 0.35 });
  playOscillatorTone({ frequency: 116, endFrequency: 58, duration: 0.7, type: 'sawtooth', volume: 0.35 });
  playOscillatorTone({ frequency: 55, endFrequency: 30, duration: 0.5, type: 'sine', volume: 0.6, delay: 0.15 });
  playFilteredNoiseBurst({ duration: 0.4, volume: 0.2, filterFrequency: 300, delay: 0.1 });
}

function playGameOverSound() {
  // Slow descending lament, four notes down.
  const notes = [392, 330, 262, 196];
  notes.forEach((frequency, i) => {
    playOscillatorTone({ frequency, duration: 0.4, type: 'triangle', volume: 0.35, delay: i * 0.22 });
  });
  playOscillatorTone({ frequency: 98, endFrequency: 49, duration: 1.0, type: 'sine', volume: 0.4, delay: 0.9 });
}

window.PrismAudio = {
  shoot: playShootSound,
  hit: playHitSound,
  graze: playGrazeSound,
  parry: playParrySound,
  dash: playDashSound,
  waveStart: playWaveStartSound,
  bossSpawn: playBossSpawnSound,
  gameOver: playGameOverSound,
};
