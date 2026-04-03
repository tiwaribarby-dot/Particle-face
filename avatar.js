/**
 * avatar.js — Particle Face Renderer & Viseme Engine
 * James-GPT Avatar System v2
 *
 * Public API:
 *  AvatarModule.init(canvas, options) → AvatarEngine
 *  engine.update(dt, audioData)
 *  engine.setExpression(name)
 *  engine.onVisemeEvent(event)
 *  engine.setGazeTarget(x, y, z)
 *  engine.setGazeScreen(nx, ny)
 *  engine.setBlink(config)
 *  engine.forceBlink()
 *  engine.setQuality(level)
 *  engine.resize(w, h)
 *  engine.destroy()
 *
 * Viseme event format:
 *  { viseme: string, startTime?: number (perf.now ms), duration?: number (ms), intensity?: 0-1 }
 *
 * Audio data format (update() argument):
 *  { micEnergy: 0-1, remoteEnergy: 0-1, mouthLevel: 0-0.24, smileLevel: 0-0.05 }
 */

import * as THREE from 'three';

/* ══════════════════════════════════════════════════════════════
   VISEME SHAPES
   Each viseme = [openY, wideX, roundZ, upperLip, lowerLip]
   openY:    jaw drop 0-1
   wideX:    horizontal lip spread 0-1
   roundZ:   lip protrusion 0-1
   upperLip: upper lip movement (-1 down, +1 up)
   lowerLip: lower lip movement (-1 down, +1 up)
══════════════════════════════════════════════════════════════ */
export const VISEME_SHAPES = {
  sil: [0.00, 0.00, 0.00, 0.00, 0.00],
  PP: [0.00, 0.05, 0.00, 0.05, -0.05],
  FF: [0.05, 0.10, 0.00, -0.15, 0.00],
  TH: [0.08, 0.15, 0.00, 0.05, 0.05],
  DD: [0.12, 0.10, 0.00, 0.00, 0.00],
  kk: [0.10, 0.12, 0.00, 0.00, 0.00],
  CH: [0.15, 0.00, 0.25, 0.05, -0.05],
  SS: [0.10, 0.20, 0.05, 0.00, 0.00],
  nn: [0.08, 0.10, 0.00, 0.00, 0.00],
  RR: [0.12, 0.05, 0.15, 0.05, 0.05],
  aa: [0.55, 0.30, 0.00, 0.10, 0.00],
  E: [0.30, 0.45, 0.00, 0.00, 0.00],
  I: [0.20, 0.55, 0.00, 0.05, -0.05],
  O: [0.40, 0.00, 0.40, 0.00, 0.00],
  U: [0.25, 0.00, 0.55, 0.00, 0.00],
};

export const VISEMES = Object.keys(VISEME_SHAPES);

/* ══════════════════════════════════════════════════════════════
   EXPRESSION SHAPES
   Keys: browR, browL, browInner, cheekR, cheekL, jawOpen,
         smileCurve, eyeSquint
   (mouth overrides only applied when no active viseme)
══════════════════════════════════════════════════════════════ */
export const EXPRESSION_SHAPES = {
  neutral: { browR: 0.00, browL: 0.00, browInner: 0.00, cheekR: 0.00, cheekL: 0.00, jawOpen: 0.00, smileCurve: 0.00, eyeSquint: 0.00 },
  joy: { browR: 0.08, browL: 0.08, browInner: 0.10, cheekR: 0.12, cheekL: 0.12, jawOpen: 0.05, smileCurve: 0.28, eyeSquint: 0.18 },
  anger: { browR: -0.15, browL: -0.15, browInner: -0.20, cheekR: -0.05, cheekL: -0.05, jawOpen: 0.08, smileCurve: -0.15, eyeSquint: -0.10 },
  surprise: { browR: 0.22, browL: 0.22, browInner: 0.15, cheekR: 0.00, cheekL: 0.00, jawOpen: 0.35, smileCurve: 0.00, eyeSquint: 0.00 },
  sadness: { browR: -0.08, browL: -0.08, browInner: 0.18, cheekR: -0.04, cheekL: -0.04, jawOpen: 0.04, smileCurve: -0.10, eyeSquint: 0.05 },
  thinking: { browR: 0.05, browL: -0.10, browInner: 0.05, cheekR: 0.00, cheekL: 0.00, jawOpen: 0.00, smileCurve: 0.02, eyeSquint: 0.05 },
  listening: { browR: 0.04, browL: 0.04, browInner: 0.02, cheekR: 0.02, cheekL: 0.02, jawOpen: 0.00, smileCurve: 0.06, eyeSquint: 0.08 },
  error: { browR: -0.12, browL: 0.04, browInner: -0.08, cheekR: -0.02, cheekL: -0.02, jawOpen: 0.06, smileCurve: -0.05, eyeSquint: -0.05 },
};

/* ══════════════════════════════════════════════════════════════
   PARTICLE GROUPS (string tags, stored per-particle for O(1) lookup)
══════════════════════════════════════════════════════════════ */
const G = {
  SKULL: 0,
  FOREHEAD: 1,
  BROW_L: 2,
  BROW_R: 3,
  EYE_L: 4,
  EYE_R: 5,
  IRIS_L: 6,
  IRIS_R: 7,
  PUPIL_L: 8,
  PUPIL_R: 9,
  LID_L: 10,
  LID_R: 11,
  NOSE: 12,
  CHEEK_L: 13,
  CHEEK_R: 14,
  LIP_UPPER: 15,
  LIP_LOWER: 16,
  MOUTH_INT: 17,
  CHIN: 18,
  AURA: 19,
};

/* ══════════════════════════════════════════════════════════════
   QUALITY PRESETS
══════════════════════════════════════════════════════════════ */
const QUALITY = {
  low: { scale: 0.40, pointSize: 3.8 },
  medium: { scale: 0.70, pointSize: 3.2 },
  high: { scale: 1.00, pointSize: 2.6 },
};

/* ══════════════════════════════════════════════════════════════
   UTILS
══════════════════════════════════════════════════════════════ */
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const easeOut = t => 1 - (1 - clamp(t, 0, 1)) ** 3;
const rand = (a, b) => a + Math.random() * (b - a);

/* ══════════════════════════════════════════════════════════════
   PARTICLE SPRITE TEXTURE — soft radial blob
══════════════════════════════════════════════════════════════ */
function makeSprite() {
  const sz = 32, c = document.createElement('canvas');
  c.width = c.height = sz;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(sz / 2, sz / 2, 0, sz / 2, sz / 2, sz / 2);
  g.addColorStop(0.00, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.70, 'rgba(255,255,255,0.25)');
  g.addColorStop(1.00, 'rgba(255,255,255,0.00)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, sz, sz);
  return new THREE.CanvasTexture(c);
}

/* ══════════════════════════════════════════════════════════════
   GEOMETRY FACTORY
   Returns flat arrays + a Uint8Array of group IDs (one per particle)
   for O(1) group lookup in the update loop.
══════════════════════════════════════════════════════════════ */
function buildGeometry(qScale) {
  const pos = [];  // [x,y,z, …]
  const col = [];  // [r,g,b, …]
  const sz = [];  // [s, …]
  const grpId = [];  // [groupEnum, …]  ← O(1) lookup

  function add(gid, x, y, z, r, g, b, s) {
    grpId.push(gid);
    pos.push(x, y, z);
    col.push(r, g, b);
    sz.push(s);
  }

  /* ── Colour palette (warm sandy, matching the James avatar) ── */
  const skin = [0.83, 0.62, 0.42];
  const skinMid = [0.74, 0.54, 0.36];
  const skinDark = [0.58, 0.40, 0.27];
  const white = [0.94, 0.92, 0.87];
  const iris = [0.25, 0.18, 0.12];
  const pupil = [0.07, 0.05, 0.04];
  const brow = [0.32, 0.22, 0.14];
  const lip = [0.70, 0.44, 0.34];
  const lipDk = [0.52, 0.30, 0.22];
  const mouth = [0.18, 0.09, 0.07];
  const aura = [0.84, 0.62, 0.32];

  const N = n => Math.max(2, Math.round(n * qScale));

  /* ── Skull (front hemisphere) ─────────────────────────── */
  for (let i = 0; i < N(340); i++) {
    const phi = Math.acos(1 - 2 * (i + 0.5) / N(340));
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const x = 0.68 * Math.sin(phi) * Math.cos(theta);
    const y = 0.90 * Math.cos(phi);
    const z = 0.62 * Math.sin(phi) * Math.sin(theta);
    if (z < -0.08) continue;   // skip back-facing
    const c = y > 0.40 ? skin : skinMid;
    add(G.SKULL, x + rand(-0.01, 0.01), y + rand(-0.01, 0.01), z + rand(-0.008, 0.008),
      c[0] + rand(-0.03, 0.03), c[1] + rand(-0.02, 0.02), c[2] + rand(-0.02, 0.02), rand(1.8, 2.8));
  }

  /* ── Forehead ─────────────────────────────────────────── */
  for (let i = 0; i < N(95); i++) {
    const x = rand(-0.36, 0.36), y = rand(0.28, 0.54);
    const z = Math.sqrt(Math.max(0, 0.62 ** 2 - x ** 2)) * 0.82 + rand(-0.01, 0.02);
    add(G.FOREHEAD, x, y, z, skin[0] + rand(-0.02, 0.02), skin[1] + rand(-0.02, 0.02), skin[2] + rand(-0.02, 0.02), rand(1.5, 2.5));
  }

  /* ── Eyebrows ─────────────────────────────────────────── */
  const makeBrow = (side, gid) => {
    for (let i = 0; i < N(58); i++) {
      const t = i / N(58);
      const bx = side * (0.11 + t * 0.22);
      const by = 0.22 - t * 0.025 + Math.sin(t * Math.PI) * 0.020;
      const bz = 0.46 - t * 0.038;
      add(gid, bx + rand(-0.008, 0.008), by + rand(-0.006, 0.006), bz + rand(-0.005, 0.005),
        brow[0], brow[1], brow[2], rand(2.3, 3.8));
    }
  };
  makeBrow(-1, G.BROW_L);
  makeBrow(1, G.BROW_R);

  /* ── Eyes ────────────────────────────────────────────── */
  const makeEye = (side, wGid, iGid, pGid, lGid) => {
    const cx = side * 0.225, cy = 0.065, cz = 0.445;
    // Sclera outline
    for (let i = 0; i < N(65); i++) {
      const a = i / N(65) * Math.PI * 2;
      add(wGid, cx + Math.cos(a) * 0.076 + rand(-0.004, 0.004), cy + Math.sin(a) * 0.050 + rand(-0.004, 0.004), cz + rand(-0.005, 0.010),
        white[0], white[1], white[2], rand(1.8, 2.8));
    }
    // Sclera fill
    for (let i = 0; i < N(28); i++) {
      const r2 = rand(0, 0.046), a = rand(0, Math.PI * 2);
      add(wGid, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2 * 0.7, cz, white[0], white[1], white[2], rand(1.4, 2.3));
    }
    // Iris ring
    for (let i = 0; i < N(48); i++) {
      const a = i / N(48) * Math.PI * 2, r2 = rand(0.016, 0.036);
      add(iGid, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2 * 0.9, cz + 0.005,
        iris[0] + rand(-0.05, 0.05), iris[1] + rand(-0.03, 0.03), iris[2] + rand(-0.03, 0.03), rand(1.8, 3.0));
    }
    // Pupil
    for (let i = 0; i < N(20); i++) {
      const r2 = rand(0, 0.015), a = rand(0, Math.PI * 2);
      add(pGid, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2, cz + 0.009,
        pupil[0], pupil[1], pupil[2], rand(2.0, 3.2));
    }
    // Upper eyelid
    for (let i = 0; i < N(42); i++) {
      const t = i / N(42), a = Math.PI + t * Math.PI;
      add(lGid, cx + Math.cos(a) * 0.085, cy + Math.sin(a) * 0.058 + 0.020, cz + 0.012 + rand(0, 0.006),
        skinDark[0], skinDark[1], skinDark[2], rand(2.0, 3.2));
    }
  };
  makeEye(-1, G.EYE_L, G.IRIS_L, G.PUPIL_L, G.LID_L);
  makeEye(1, G.EYE_R, G.IRIS_R, G.PUPIL_R, G.LID_R);

  /* ── Nose ─────────────────────────────────────────────── */
  for (let i = 0; i < N(85); i++) {
    const t = i / N(85);
    add(G.NOSE, rand(-0.026, 0.026), -0.04 + t * 0.25, 0.50 + t * 0.12,
      skinMid[0], skinMid[1], skinMid[2], rand(1.5, 2.5));
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < N(22); i++) {
      const a = rand(0, Math.PI * 2);
      add(G.NOSE, side * 0.083 + Math.cos(a) * 0.038, -0.065 + Math.sin(a) * 0.022, 0.570 + rand(-0.010, 0.010),
        skinDark[0], skinDark[1], skinDark[2], rand(1.8, 2.8));
    }
  }

  /* ── Cheeks ───────────────────────────────────────────── */
  const makeCheek = (side, gid) => {
    for (let i = 0; i < N(58); i++) {
      add(gid, side * (0.22 + rand(-0.10, 0.09)), rand(-0.04, 0.12), 0.44 + rand(-0.03, 0.05),
        skinMid[0] + rand(-0.03, 0.05), skinMid[1] + rand(-0.02, 0.03), skinMid[2] + rand(-0.02, 0.02), rand(1.5, 2.5));
    }
  };
  makeCheek(-1, G.CHEEK_L);
  makeCheek(1, G.CHEEK_R);

  /* ── Upper lip ────────────────────────────────────────── */
  for (let i = 0; i < N(72); i++) {
    const t = i / N(72) * 2 - 1;
    const x = t * 0.175;
    const y = -0.122 + Math.abs(Math.abs(t) - 0.5) * 0.018 - Math.pow(Math.abs(t), 1.5) * 0.012;
    const z = 0.532 + Math.cos(t * Math.PI) * 0.024;
    add(G.LIP_UPPER, x + rand(-0.006, 0.006), y + rand(-0.005, 0.005), z + rand(-0.004, 0.004),
      lip[0] + rand(-0.05, 0.05), lip[1] + rand(-0.03, 0.03), lip[2] + rand(-0.03, 0.03), rand(2.0, 3.5));
  }

  /* ── Lower lip ────────────────────────────────────────── */
  for (let i = 0; i < N(72); i++) {
    const t = i / N(72) * 2 - 1;
    const x = t * 0.188;
    const y = -0.168 - Math.pow(1 - t * t, 0.5) * 0.022;
    const z = 0.522 + Math.cos(t * Math.PI) * 0.030;
    add(G.LIP_LOWER, x + rand(-0.006, 0.006), y + rand(-0.005, 0.005), z + rand(-0.004, 0.004),
      lip[0] + rand(-0.04, 0.04), lip[1] + rand(-0.03, 0.03), lip[2] + rand(-0.02, 0.02), rand(2.0, 3.5));
  }

  /* ── Mouth interior ───────────────────────────────────── */
  for (let i = 0; i < N(32); i++) {
    const t = i / N(32) * 2 - 1;
    add(G.MOUTH_INT, t * 0.118, -0.144 + rand(-0.010, 0.010), 0.496 + rand(-0.010, 0.010),
      mouth[0], mouth[1], mouth[2], rand(2.5, 4.0));
  }

  /* ── Chin ─────────────────────────────────────────────── */
  for (let i = 0; i < N(52); i++) {
    add(G.CHIN, rand(-0.20, 0.20), -0.30 + rand(-0.06, 0.04), 0.40 + rand(-0.05, 0.04),
      skinDark[0] + rand(-0.02, 0.04), skinDark[1] + rand(-0.02, 0.03), skinDark[2] + rand(-0.02, 0.03), rand(1.5, 2.5));
  }

  /* ── Aura (orbiting halo) ─────────────────────────────── */
  for (let i = 0; i < N(65); i++) {
    const phi = rand(0, Math.PI * 2), theta = rand(0.18, Math.PI * 0.82);
    const r2 = rand(0.84, 1.12);
    add(G.AURA,
      r2 * Math.sin(theta) * Math.cos(phi),
      r2 * Math.cos(theta) * 0.94,
      r2 * Math.sin(theta) * Math.sin(phi) - 0.26,
      aura[0] + rand(-0.14, 0.10), aura[1] + rand(-0.10, 0.08), aura[2] + rand(-0.10, 0.05),
      rand(1.0, 2.6));
  }

  return {
    count: grpId.length,
    grpId: new Uint8Array(grpId),    // ← O(1) group lookup
    pos: new Float32Array(pos),    // immutable base positions
    col: new Float32Array(col),    // immutable base colours
    sz: new Float32Array(sz),     // immutable base sizes
  };
}

/* ══════════════════════════════════════════════════════════════
   AVATAR ENGINE CLASS
══════════════════════════════════════════════════════════════ */
export class AvatarEngine {
  constructor() {
    /* Three.js */
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.points = null;
    this.geometry = null;

    /* Geometry data (immutable) */
    this._gd = null;  // { count, grpId, pos, col, sz }

    /* Live typed arrays (written each frame) */
    this._livePos = null;
    this._liveCol = null;
    this._liveSz = null;

    /* Expression */
    this.expressionName = 'neutral';
    this.expressionTarget = 'neutral';
    this.expressionBlend = { ...EXPRESSION_SHAPES.neutral };
    this._exprSrc = { ...EXPRESSION_SHAPES.neutral };
    this.expressionProgress = 1.0;

    /* Viseme */
    this.visemeCurrent = 'sil';
    this.visemeTarget = 'sil';
    this.visemeBlend = [0, 0, 0, 0, 0];   // live interpolated [openY,wideX,roundZ,uLip,lLip]
    this.visemeProgress = 1.0;
    this._visDur = 100;
    this._visInt = 1.0;
    this.visemePriority = 0;
    this.visemeQueue = [];
    this._visemeLastT = 0;
    this._visemeFalloff = 0;

    /* Audio */
    this.audio = { micEnergy: 0, remoteEnergy: 0, mouthLevel: 0, smileLevel: 0 };

    /* Eye / blink */
    this.gazeTarget = new THREE.Vector3(0, 0, 2);
    this.gazeOffL = new THREE.Vector2(0, 0);
    this.gazeOffR = new THREE.Vector2(0, 0);
    this._saccTimer = 0;
    this._saccTarget = new THREE.Vector2(0, 0);
    this.blinkState = 0;   // 0=open 1=closing 2=hold 3=opening
    this.blinkTimer = 0;
    this.blinkInterval = 3.0;
    this.blinkDuration = 0.14;
    this.blinkProgress = 0;

    /* Camera orbit */
    this._theta = 0; this._phi = 0; this._radius = 2.8;
    this._tTheta = 0; this._tPhi = 0; this._tRadius = 2.8;
    this._dragging = false;
    this._dragStart = new THREE.Vector2();

    /* Idle */
    this._breathPhase = 0;
    this._clock = new THREE.Clock();
    this._raf = null;
    this._canvas = null;

    /* Callbacks */
    this.onVisemeChange = null;
    this.onExpressionChange = null;
  }

  /* ── INIT ─────────────────────────────────────────────── */
  init(canvas, opts = {}) {
    this._canvas = canvas;
    const preset = QUALITY[opts.quality || 'medium'] || QUALITY.medium;
    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 600;

    /* Renderer */
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    /* Scene */
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070504);

    /* Camera */
    this.camera = new THREE.PerspectiveCamera(35, w / h, 0.1, 100);
    this.camera.position.set(0, 0, 2.8);

    /* Particles */
    this._buildParticles(preset);

    /* Input */
    this._setupInput(canvas);

    /* Loop */
    this._clock.start();
    this._loop();

    return this;
  }

  /* ── PARTICLE BUILD ───────────────────────────────────── */
  _buildParticles(preset) {
    if (this.points) {
      this.scene.remove(this.points);
      this.points.geometry.dispose();
      this.points.material.dispose();
    }

    this._gd = buildGeometry(preset.scale);
    const { count, pos, col, sz } = this._gd;

    this._livePos = new Float32Array(pos);
    this._liveCol = new Float32Array(col);
    this._liveSz = new Float32Array(sz);

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this._livePos, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this._liveCol, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this._liveSz, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: { uSprite: { value: makeSprite() }, uPS: { value: preset.pointSize * Math.min(window.devicePixelRatio, 2) } },
      vertexShader: `
        attribute float aSize;
        attribute vec3 color;
        varying vec3 vColor;
        uniform float uPS;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = max(0.5, aSize * uPS * (280.0 / -mv.z));
          gl_Position  = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uSprite;
        varying vec3 vColor;
        void main() {
          vec4 t = texture2D(uSprite, gl_PointCoord);
          if (t.a < 0.04) discard;
          gl_FragColor = vec4(vColor * t.rgb, t.a * 0.90);
        }
      `,
      transparent: true,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(this.geometry, mat);
    this.scene.add(this.points);
  }

  /* ── ANIMATION LOOP ───────────────────────────────────── */
  _loop() {
    this._raf = requestAnimationFrame(() => this._loop());
    const dt = this._clock.getDelta() * 1000;
    this._tick(dt);
    this.renderer.render(this.scene, this.camera);
  }

  _tick(dt) {
    const dtS = dt / 1000;
    const tMs = performance.now();

    this._breathPhase += dtS * 0.22;

    this._processVisemeQueue(tMs);
    this._tickViseme(dtS);
    this._tickExpression(dtS);
    this._tickBlink(dtS);
    this._tickGaze(dtS);

    /* Camera smooth orbit */
    this._theta = lerp(this._theta, this._tTheta, 0.08);
    this._phi = lerp(this._phi, this._tPhi, 0.08);
    this._radius = lerp(this._radius, this._tRadius, 0.07);
    this.camera.position.set(
      this._radius * Math.sin(this._theta) * Math.cos(this._phi),
      this._radius * Math.sin(this._phi),
      this._radius * Math.cos(this._theta) * Math.cos(this._phi)
    );
    this.camera.lookAt(0, 0, 0);

    this._updateParticles(tMs, dtS);

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
  }

  /* ── VISEME QUEUE ─────────────────────────────────────── */
  _processVisemeQueue(now) {
    let fired = false;
    for (let i = this.visemeQueue.length - 1; i >= 0; i--) {
      const ev = this.visemeQueue[i];
      if (now >= ev.startTime) {
        const remaining = Math.max(40, ev.duration - (now - ev.startTime));
        this._fireViseme(ev.viseme, remaining, ev.intensity);
        this.visemeQueue.splice(i, 1);
        fired = true;
        break;
      }
    }
    if (!fired) {
      this._visemeFalloff += 16.7;  // approx 1 frame
      if (this._visemeFalloff > 250 && this.visemeTarget !== 'sil') {
        this._fireViseme('sil', 120, 1.0);
      }
    }
  }

  _fireViseme(viseme, duration, intensity) {
    if (!VISEME_SHAPES[viseme]) return;
    this.visemeTarget = viseme;
    this.visemeProgress = 0;
    this._visDur = duration ?? 100;
    this._visInt = intensity ?? 1.0;
    this.visemePriority = viseme !== 'sil' ? 1 : 0;
    this._visemeLastT = performance.now();
    this._visemeFalloff = 0;
    if (this.onVisemeChange) this.onVisemeChange(viseme);
  }

  _tickViseme(dtS) {
    const speed = this._visDur > 0 ? (dtS * 1000) / (this._visDur * 0.45) : 1;
    this.visemeProgress = Math.min(1, this.visemeProgress + speed);
    const t = easeOut(this.visemeProgress);
    const tgt = VISEME_SHAPES[this.visemeTarget] || VISEME_SHAPES.sil;
    for (let i = 0; i < 5; i++) {
      this.visemeBlend[i] = lerp(this.visemeBlend[i], tgt[i] * this._visInt, t * 0.28 + 0.04);
    }
    if (this.visemeProgress >= 1) this.visemeCurrent = this.visemeTarget;
  }

  /* ── EXPRESSION ───────────────────────────────────────── */
  setExpression(name) {
    if (!EXPRESSION_SHAPES[name] || name === this.expressionTarget) return;
    this._exprSrc = { ...this.expressionBlend };
    this.expressionTarget = name;
    this.expressionProgress = 0;
    if (this.onExpressionChange) this.onExpressionChange(name);
  }

  _tickExpression(dtS) {
    if (this.expressionProgress >= 1) return;
    this.expressionProgress = Math.min(1, this.expressionProgress + dtS / 0.30);
    const t = easeOut(this.expressionProgress);
    const tgt = EXPRESSION_SHAPES[this.expressionTarget];
    for (const k of Object.keys(tgt)) {
      this.expressionBlend[k] = lerp(this._exprSrc[k] ?? 0, tgt[k], t);
    }
  }

  /* ── BLINK ────────────────────────────────────────────── */
  _tickBlink(dtS) {
    this.blinkTimer += dtS;
    if (this.blinkState === 0) {
      if (this.blinkTimer >= this.blinkInterval + (Math.random() - 0.5) * this.blinkInterval * 0.4) {
        this.blinkState = 1; this.blinkTimer = 0; this.blinkProgress = 0;
      }
    } else if (this.blinkState === 1) {
      this.blinkProgress = Math.min(1, this.blinkTimer / this.blinkDuration);
      if (this.blinkProgress >= 1) { this.blinkState = 2; this.blinkTimer = 0; }
    } else if (this.blinkState === 2) {
      if (this.blinkTimer >= 0.035) { this.blinkState = 3; this.blinkTimer = 0; }
    } else {
      this.blinkProgress = Math.max(0, 1 - this.blinkTimer / this.blinkDuration);
      if (this.blinkProgress <= 0) {
        this.blinkState = 0; this.blinkTimer = 0;
        this.blinkInterval = 1.2 + Math.random() * 3.5;
      }
    }
  }

  forceBlink() { this.blinkState = 1; this.blinkTimer = 0; this.blinkProgress = 0; }
  setBlink({ interval, duration } = {}) {
    if (interval !== undefined) this.blinkInterval = interval;
    if (duration !== undefined) this.blinkDuration = duration;
  }

  /* ── GAZE ─────────────────────────────────────────────── */
  setGazeTarget(x, y, z) { this.gazeTarget.set(x, y, z); }
  setGazeScreen(nx, ny) { this.gazeTarget.set((nx - 0.5) * 2.0, -(ny - 0.5) * 1.5, 2.0); }

  _tickGaze(dtS) {
    const dx = clamp(this.gazeTarget.x * 0.078, -0.068, 0.068);
    const dy = clamp(this.gazeTarget.y * 0.058, -0.048, 0.048);

    this._saccTimer -= dtS;
    if (this._saccTimer < 0) {
      this._saccTimer = 0.9 + Math.random() * 2.4;
      this._saccTarget.set((Math.random() - 0.5) * 0.013, (Math.random() - 0.5) * 0.009);
    }

    const tx = dx + this._saccTarget.x, ty = dy + this._saccTarget.y;
    this.gazeOffL.x = lerp(this.gazeOffL.x, tx, dtS * 6);
    this.gazeOffL.y = lerp(this.gazeOffL.y, ty, dtS * 6);
    this.gazeOffR.set(this.gazeOffL.x, this.gazeOffL.y);
  }

  /* ── PARTICLE UPDATE — O(n) ───────────────────────────── */
  _updateParticles(tMs, dtS) {
    const { count, grpId, pos: bPos, col: bCol, sz: bSz } = this._gd;
    const lp = this._livePos, lc = this._liveCol, ls = this._liveSz;
    const vis = this.visemeBlend;
    const expr = this.expressionBlend;
    const aud = this.audio;
    const bp = Math.sin(this._breathPhase * Math.PI * 2) * 0.0045;
    const tSec = tMs * 0.001;

    /* Derived values computed once per frame */
    const jawOpen = Math.max(vis[0], (aud.mouthLevel / 0.24) * 0.50) * 0.18;
    const smileAmt = expr.smileCurve + aud.smileLevel * 5.0;
    const pulse = aud.remoteEnergy * 0.008 + aud.micEnergy * 0.004;
    const blink = this.blinkProgress;
    const glR = this.gazeOffR;

    for (let i = 0; i < count; i++) {
      const b3 = i * 3;
      const bx = bPos[b3], by = bPos[b3 + 1], bz = bPos[b3 + 2];
      let x = bx, y = by, z = bz;
      let r = bCol[b3], g = bCol[b3 + 1], b = bCol[b3 + 2];
      let s = bSz[i];

      const gid = grpId[i];

      /* Global breathing */
      y += bp;

      /* ── Skull / forehead / cheeks — audio pulse + shimmer ── */
      if (gid === G.SKULL || gid === G.FOREHEAD || gid === G.CHEEK_L || gid === G.CHEEK_R) {
        const nd = Math.sqrt((bx / 0.70) ** 2 + (by / 0.90) ** 2);
        z += pulse * Math.max(0, 1 - nd * 0.6);
        r = Math.min(1, r + aud.remoteEnergy * 0.055);
        g = Math.min(1, g + aud.remoteEnergy * 0.025);
        const sh = Math.sin(tSec * 1.15 + bx * 8 + by * 5) * 0.010;
        r += sh * 0.30; g += sh * 0.20; b += sh * 0.10;
      }

      /* ── Cheek expression raise ── */
      if (gid === G.CHEEK_L) { y += expr.cheekL * 0.058; r = Math.min(1, r + expr.cheekL * 0.06); }
      if (gid === G.CHEEK_R) { y += expr.cheekR * 0.058; r = Math.min(1, r + expr.cheekR * 0.06); }

      /* ── Eyelids — blink ── */
      if (gid === G.LID_L || gid === G.LID_R) {
        y -= blink * 0.062;
        r = lerp(r, 0.14, blink * 0.80);
        g = lerp(g, 0.09, blink * 0.80);
        b = lerp(b, 0.07, blink * 0.80);
      }

      /* ── Eye whites / iris / pupil — blink hide ── */
      if (gid === G.EYE_L || gid === G.EYE_R || gid === G.IRIS_L || gid === G.IRIS_R || gid === G.PUPIL_L || gid === G.PUPIL_R) {
        y -= expr.eyeSquint * 0.012;
        if (blink > 0.35) s *= Math.max(0, 1 - (blink - 0.35) / 0.65);
      }

      /* ── Iris / pupil — gaze offset ── */
      if (gid === G.IRIS_L || gid === G.PUPIL_L) { x += this.gazeOffL.x; y += this.gazeOffL.y; }
      if (gid === G.IRIS_R || gid === G.PUPIL_R) { x += glR.x; y += glR.y; }

      /* ── Eyebrows ── */
      if (gid === G.BROW_L) {
        y += expr.browL * 0.100;
        x += expr.browL * 0.024;
        if (bx > -0.14) y += expr.browInner * 0.058;
      }
      if (gid === G.BROW_R) {
        y += expr.browR * 0.100;
        x -= expr.browR * 0.024;
        if (bx < 0.14) y += expr.browInner * 0.058;
      }

      /* ── Upper lip ── */
      if (gid === G.LIP_UPPER) {
        const tn = bx / 0.175;
        y += smileAmt * 0.036 * (1 - tn * tn);
        y += vis[3] * 0.038;
        z += vis[2] * 0.038;
        x *= 1 + vis[1] * 0.30;
        y -= jawOpen * 0.28;
      }

      /* ── Lower lip ── */
      if (gid === G.LIP_LOWER) {
        const tn = bx / 0.188;
        y -= smileAmt * 0.015 * (1 - tn * tn * 0.3);
        x *= 1 + smileAmt * 0.12 * Math.abs(tn);
        y += vis[4] * 0.038;
        z += vis[2] * 0.042;
        x *= 1 + vis[1] * 0.26;
        y -= jawOpen;
      }

      /* ── Mouth interior — appears when jaw opens ── */
      if (gid === G.MOUTH_INT) {
        y -= jawOpen * 0.48;
        s *= clamp(jawOpen * 9, 0, 1);
      }

      /* ── Chin follows jaw ── */
      if (gid === G.CHIN) {
        y -= jawOpen * 0.48;
        y += expr.jawOpen * 0.048;
      }

      /* ── Aura orbit ── */
      if (gid === G.AURA) {
        const ang = tSec * 0.28 + bx * 3.1416;
        const aR = Math.sqrt(bx * bx + bz * bz + 0.0001);
        const sc = 1 + aud.remoteEnergy * 0.18 + aud.micEnergy * 0.10;
        x = aR * Math.cos(ang) * sc;
        z = (aR * Math.sin(ang) - 0.26) * sc;
        y = by + Math.sin(tSec * 0.42 + aR * 5) * 0.016;
        s *= 0.55 + aud.remoteEnergy * 0.55;
      }

      lp[b3] = x;
      lp[b3 + 1] = y;
      lp[b3 + 2] = z;
      lc[b3] = clamp(r, 0, 1);
      lc[b3 + 1] = clamp(g, 0, 1);
      lc[b3 + 2] = clamp(b, 0, 1);
      ls[i] = Math.max(0, s);
    }
  }

  /* ── PUBLIC API ───────────────────────────────────────── */

  /**
   * Feed real-time audio data every frame.
   * @param {number} dt
   * @param {{ micEnergy, remoteEnergy, mouthLevel, smileLevel }} d
   */
  update(dt, d) {
    if (!d) return;
    this.audio.micEnergy = clamp(d.micEnergy ?? 0, 0, 1);
    this.audio.remoteEnergy = clamp(d.remoteEnergy ?? 0, 0, 1);
    this.audio.mouthLevel = clamp(d.mouthLevel ?? 0, 0, 0.24);
    this.audio.smileLevel = clamp(d.smileLevel ?? 0, 0, 0.05);
  }

  /**
   * Feed a viseme event from TTS pipeline.
   * Handles immediate, future, and past-due events.
   * @param {{ viseme, startTime?, duration?, intensity? }} ev
   */
  onVisemeEvent(ev) {
    const { viseme, startTime, duration = 100, intensity = 1.0 } = ev;
    if (!VISEME_SHAPES[viseme]) { console.warn('[Avatar] Unknown viseme:', viseme); return; }
    const now = performance.now();
    if (!startTime || startTime <= now) {
      const rem = startTime ? Math.max(40, duration - (now - startTime)) : duration;
      this._fireViseme(viseme, rem, intensity);
    } else {
      this.visemeQueue.push({ viseme, startTime, duration, intensity });
      this.visemeQueue.sort((a, b) => a.startTime - b.startTime);
    }
  }

  setQuality(level) {
    const preset = QUALITY[level] || QUALITY.medium;
    this._buildParticles(preset);
  }

  resize(w, h) {
    if (!this.renderer) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  destroy() {
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this.geometry) this.geometry.dispose();
    if (this.points) this.points.material.dispose();
    if (this.renderer) this.renderer.dispose();
  }

  /* ── INPUT ────────────────────────────────────────────── */
  _setupInput(canvas) {
    let pinchD = 0;
    canvas.addEventListener('mousedown', e => { this._dragging = true; this._dragStart.set(e.clientX, e.clientY); });
    window.addEventListener('mousemove', e => {
      if (!this._dragging) return;
      this._tTheta -= (e.clientX - this._dragStart.x) * 0.005;
      this._tPhi = clamp(this._tPhi + (e.clientY - this._dragStart.y) * 0.004, -0.5, 0.5);
      this._dragStart.set(e.clientX, e.clientY);
    });
    window.addEventListener('mouseup', () => { this._dragging = false; });
    canvas.addEventListener('wheel', e => { e.preventDefault(); this._tRadius = clamp(this._tRadius + e.deltaY * 0.004, 1.5, 6.0); }, { passive: false });
    canvas.addEventListener('dblclick', () => { this._tTheta = 0; this._tPhi = 0; this._tRadius = 2.8; });

    canvas.addEventListener('touchstart', e => {
      if (e.touches.length === 1) { this._dragging = true; this._dragStart.set(e.touches[0].clientX, e.touches[0].clientY); }
      else { pinchD = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); }
    }, { passive: true });
    canvas.addEventListener('touchmove', e => {
      e.preventDefault();
      if (e.touches.length === 1 && this._dragging) {
        this._tTheta -= (e.touches[0].clientX - this._dragStart.x) * 0.006;
        this._tPhi = clamp(this._tPhi + (e.touches[0].clientY - this._dragStart.y) * 0.005, -0.5, 0.5);
        this._dragStart.set(e.touches[0].clientX, e.touches[0].clientY);
      } else if (e.touches.length === 2) {
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        this._tRadius = clamp(this._tRadius - (d - pinchD) * 0.01, 1.5, 6.0);
        pinchD = d;
      }
    }, { passive: false });
    canvas.addEventListener('touchend', () => { this._dragging = false; });
  }
}

/* ══════════════════════════════════════════════════════════════
   MODULE EXPORT (singleton wrapper matching the brief API)
══════════════════════════════════════════════════════════════ */
let _inst = null;
const AvatarModule = {
  init(canvas, options = {}) { _inst = new AvatarEngine(); return _inst.init(canvas, options); },
  getInstance() { return _inst; },
  destroy() { if (_inst) { _inst.destroy(); _inst = null; } },
};
export default AvatarModule;
