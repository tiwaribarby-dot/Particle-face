/**
 * script.js — Demo integration layer for the James-GPT Avatar
 *
 * Responsibilities:
 *  - Initialize the avatar on the page canvas
 *  - Wire all UI controls (expression buttons, viseme buttons, sliders, gaze pad)
 *  - Run the 60fps animation loop feeding audio data to the avatar
 *  - Demonstrate the viseme event adapter format
 *  - Provide demo sentence lip-sync playback
 *  - FPS counter
 */

import AvatarModule, { VISEMES, VISEME_SHAPES } from './avatar.js';

/* ══════════════════════════════════════════════════════════════
   INIT
══════════════════════════════════════════════════════════════ */

const canvas = document.getElementById('avatar-canvas');
const avatar = AvatarModule.init(canvas, { quality: 'medium' });

// Route viseme / expression callbacks to the log
avatar.onVisemeChange     = v  => { updateVisemeDisplay(v); log('viseme', v); };
avatar.onExpressionChange = ex => log('expression', ex, 'success');

/* ══════════════════════════════════════════════════════════════
   AUDIO DATA (driven by UI sliders)
══════════════════════════════════════════════════════════════ */

const audioData = {
  micEnergy:    0,
  remoteEnergy: 0,
  mouthLevel:   0,
  smileLevel:   0,
};

/* ══════════════════════════════════════════════════════════════
   ANIMATION LOOP — feeds avatar.update() every frame
══════════════════════════════════════════════════════════════ */

let lastTime  = performance.now();
let frameCount = 0;
let fpsAccum   = 0;
let fpsSample  = 60;

function loop(now) {
  const dt = now - lastTime;
  lastTime = now;

  avatar.update(dt, audioData);

  // FPS sampling
  frameCount++;
  fpsAccum += dt;
  if (fpsAccum >= 1000) {
    fpsSample  = Math.round(frameCount * 1000 / fpsAccum);
    frameCount = 0;
    fpsAccum   = 0;
    document.getElementById('fps-tag').textContent = `${fpsSample} fps`;
  }

  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

/* ══════════════════════════════════════════════════════════════
   RESIZE HANDLER
══════════════════════════════════════════════════════════════ */

const resizeObserver = new ResizeObserver(entries => {
  for (const entry of entries) {
    const { width, height } = entry.contentRect;
    avatar.resize(width, height);
  }
});
resizeObserver.observe(canvas.parentElement);

/* ══════════════════════════════════════════════════════════════
   EXPRESSION BUTTONS
══════════════════════════════════════════════════════════════ */

document.querySelectorAll('.expr-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const expr = btn.dataset.expr;
    avatar.setExpression(expr);
    document.querySelectorAll('.expr-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    setStatusTag(`Expression: ${expr}`);
    log('set_expression', expr, 'success');
  });
});

/* ══════════════════════════════════════════════════════════════
   VISEME BUTTONS
══════════════════════════════════════════════════════════════ */

document.querySelectorAll('.vis-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const viseme = btn.dataset.vis;

    /**
     * This is the standard viseme event format our adapter expects.
     * Your TTS pipeline fires events in this exact shape.
     */
    const event = {
      viseme:    viseme,
      startTime: null,     // null = immediate
      duration:  350,      // hold for 350ms then fade to sil
      intensity: 1.0,
    };

    avatar.onVisemeEvent(event);
    log('viseme_event', `${viseme} (immediate)`, 'success');
  });
});

/* ══════════════════════════════════════════════════════════════
   DEMO SENTENCE — "Hello, I am James"
   Shows how a real TTS pipeline would schedule viseme events
   with precise startTime offsets from performance.now()
══════════════════════════════════════════════════════════════ */

/**
 * Viseme sequence for "Hello, I am James":
 * H  → SS
 * eh → E
 * l  → DD
 * oh → O
 * (pause)
 * ai → aa → I
 * (pause)
 * ae → aa → E
 * m  → PP
 * (pause)
 * dʒ → CH
 * ei → E → I
 * m  → PP
 * z  → SS
 */
const DEMO_SEQUENCE = [
  { viseme: 'SS', offset:   0, duration: 80  },
  { viseme: 'E',  offset:  80, duration: 100 },
  { viseme: 'DD', offset: 180, duration: 90  },
  { viseme: 'O',  offset: 270, duration: 130 },
  { viseme: 'sil',offset: 400, duration: 120 },
  { viseme: 'aa', offset: 520, duration: 100 },
  { viseme: 'I',  offset: 620, duration: 100 },
  { viseme: 'sil',offset: 720, duration: 100 },
  { viseme: 'aa', offset: 820, duration: 100 },
  { viseme: 'E',  offset: 920, duration:  80 },
  { viseme: 'PP', offset:1000, duration: 100 },
  { viseme: 'sil',offset:1100, duration: 120 },
  { viseme: 'CH', offset:1220, duration:  90 },
  { viseme: 'E',  offset:1310, duration:  80 },
  { viseme: 'I',  offset:1390, duration:  80 },
  { viseme: 'PP', offset:1470, duration:  80 },
  { viseme: 'SS', offset:1550, duration: 130 },
  { viseme: 'sil',offset:1680, duration: 300 },
];

document.getElementById('play-sentence').addEventListener('click', () => {
  const now = performance.now();

  DEMO_SEQUENCE.forEach(({ viseme, offset, duration }) => {
    avatar.onVisemeEvent({
      viseme,
      startTime: now + offset,
      duration,
      intensity: 1.0,
    });
  });

  // Also simulate audio during sentence
  simulateAudio(0, 1.8, 0.18, 0.02);

  log('demo_sentence', '"Hello, I am James" scheduled', 'success');
  setStatusTag('Speaking…');
});

/**
 * Temporarily ramp up audioData to simulate speech, then ramp down
 * @param {number} mic - micEnergy during playback
 * @param {number} remote - remoteEnergy during playback
 * @param {number} mouth - mouthLevel during playback
 * @param {number} smile - smileLevel during playback
 */
function simulateAudio(mic, remote, mouth, smile) {
  const steps = 100;
  const duration = 1900;
  let step = 0;

  const advance = () => {
    if (step >= steps) {
      audioData.micEnergy    = 0;
      audioData.remoteEnergy = 0;
      audioData.mouthLevel   = 0;
      audioData.smileLevel   = 0;
      setStatusTag('Idle');
      return;
    }
    const t = step / steps;
    const env = t < 0.1 ? t / 0.1 : t > 0.85 ? (1 - t) / 0.15 : 1.0;
    audioData.micEnergy    = mic    * env + (Math.random() * 0.03);
    audioData.remoteEnergy = remote * env + (Math.random() * 0.04);
    audioData.mouthLevel   = mouth  * env * (0.7 + Math.random() * 0.3);
    audioData.smileLevel   = smile  * env;
    step++;
    setTimeout(advance, duration / steps);
  };

  advance();
}

/* ══════════════════════════════════════════════════════════════
   AUDIO SLIDERS
══════════════════════════════════════════════════════════════ */

function bindSlider(sliderId, valId, key, scale) {
  const slider = document.getElementById(sliderId);
  const valEl  = document.getElementById(valId);

  slider.addEventListener('input', () => {
    const v = slider.value / 100 * scale;
    audioData[key] = v;
    valEl.textContent = v.toFixed(2);
  });
}

bindSlider('mic-energy',    'mic-val',    'micEnergy',    1.0);
bindSlider('remote-energy', 'remote-val', 'remoteEnergy', 1.0);
bindSlider('mouth-level',   'mouth-val',  'mouthLevel',   0.24);
bindSlider('smile-level',   'smile-val',  'smileLevel',   0.05);

/* ══════════════════════════════════════════════════════════════
   GAZE PAD
══════════════════════════════════════════════════════════════ */

const gazePad = document.getElementById('gaze-pad');
const gazeDot = document.getElementById('gaze-dot');
let gazeActive = false;

function setGazeFromPointer(e) {
  const rect = gazePad.getBoundingClientRect();
  const nx   = clamp((e.clientX - rect.left) / rect.width,  0, 1);
  const ny   = clamp((e.clientY - rect.top)  / rect.height, 0, 1);

  // Position the crosshair dot
  gazeDot.style.left = `${nx * 100}%`;
  gazeDot.style.top  = `${ny * 100}%`;

  avatar.setGazeScreen(nx, ny);
}

gazePad.addEventListener('mousedown', e => { gazeActive = true; setGazeFromPointer(e); });
window.addEventListener('mousemove',  e => { if (gazeActive) setGazeFromPointer(e); });
window.addEventListener('mouseup',    ()  => { gazeActive = false; });

gazePad.addEventListener('touchstart', e => { setGazeFromPointer(e.touches[0]); }, { passive: true });
gazePad.addEventListener('touchmove',  e => { e.preventDefault(); setGazeFromPointer(e.touches[0]); }, { passive: false });

/* ══════════════════════════════════════════════════════════════
   BLINK CONTROLS
══════════════════════════════════════════════════════════════ */

const blinkSlider = document.getElementById('blink-rate');
const blinkVal    = document.getElementById('blink-val');

blinkSlider.addEventListener('input', () => {
  const v = blinkSlider.value / 10;
  blinkVal.textContent = v.toFixed(1);
  avatar.setBlink({ interval: v });
  log('set_blink', `interval=${v}s`);
});

document.getElementById('force-blink').addEventListener('click', () => {
  avatar.forceBlink();
  log('force_blink', 'triggered', 'success');
});

/* ══════════════════════════════════════════════════════════════
   QUALITY BUTTONS
══════════════════════════════════════════════════════════════ */

document.querySelectorAll('.qual-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const q = btn.dataset.q;
    avatar.setQuality(q);
    document.querySelectorAll('.qual-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    log('set_quality', q);
  });
});

/* ══════════════════════════════════════════════════════════════
   STATUS / FPS / LOG HELPERS
══════════════════════════════════════════════════════════════ */

const statusTag = document.getElementById('status-tag');

function setStatusTag(text) {
  statusTag.textContent = `● ${text}`;
}

function updateVisemeDisplay(v) {
  document.getElementById('current-viseme').textContent = v;
}

const logEl = document.getElementById('event-log');

function log(event, value, type = '') {
  const ts   = (performance.now() / 1000).toFixed(2);
  const line = document.createElement('span');
  line.className = `log-entry ${type}`;
  line.innerHTML = `<span class="ts">${ts}s</span> <span class="ev">${event}</span> <span class="val">${value}</span>`;
  logEl.appendChild(line);
  logEl.appendChild(document.createTextNode('\n'));
  logEl.scrollTop = logEl.scrollHeight;

  // Keep max 80 entries
  while (logEl.children.length > 80) {
    logEl.removeChild(logEl.firstChild);
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

/* ══════════════════════════════════════════════════════════════
   INITIAL STATE
══════════════════════════════════════════════════════════════ */

avatar.setExpression('neutral');
setStatusTag('Idle');
log('init', 'Avatar ready', 'success');
log('info', 'Three.js particle face renderer active');

// Brief boot animation: quickly cycle a smile then return to neutral
setTimeout(() => {
  avatar.setExpression('joy');
  setTimeout(() => {
    avatar.setExpression('neutral');
    log('boot_anim', 'complete', 'success');
  }, 800);
}, 600);
