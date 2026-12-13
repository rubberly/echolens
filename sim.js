// EchoLens mall simulation: walk around Lantern Court mall and meet people whose mouths move with
// their words. With the glasses off there is no sound and no captions, only lips (what a busy place is
// like for many deaf people). With the glasses on you get what EchoLens gives: live captions, who is
// talking, the direction each voice and sound comes from, and alerts. You can't buy anything here.
//
// The direction words, mouth shapes and timing come from core.js, the same code the app uses.
import { directionWords, sourceDirection, mouthAt, speakSeconds } from './core.js';

const THREE = window.THREE;
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const FAST = params.has('fast') ? 8 : 1; // tests: everything happens 8 times faster, without speech audio
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canVibrate = typeof navigator.vibrate === 'function';
const HEAR_RANGE = 12; // metres: what the glasses' microphones pick up
const TOUR = params.has('tour') || params.has('split'); // hands-free walk (split always tours)
const SPLIT = params.has('split');

if (THREE && !window.__noGL) main();

function main() {
  // ---------- Scene ----------
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9e2d6);
  scene.fog = new THREE.Fog(0xe9e2d6, 30, 70);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
  camera.rotation.order = 'YXZ';
  scene.add(new THREE.HemisphereLight(0xfff8ee, 0xb8a68c, 0.85));
  const sun = new THREE.DirectionalLight(0xffffff, 0.5); sun.position.set(4, 10, 6); scene.add(sun);
  const faceLight = new THREE.PointLight(0xffffff, 0.35, 6); scene.add(faceLight); // lights faces near you

  const colliders = [], occluders = [];
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.8, metalness: 0 }, o));
  function box(x, y, z, w, h, d, material, collide, occlude) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z); scene.add(m);
    if (collide) colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
    if (occlude) occluders.push(m);
    return m;
  }
  function textTexture(text, bg, fg, w = 512, h = 128, font = '700 64px Atkinson Hyperlegible, system-ui, sans-serif') {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = parseInt(font.match(/(\d+)px/)[1], 10);
    g.font = font;
    while (g.measureText(text).width > w * 0.86 && size > 16) { size -= 2; g.font = font.replace(/\d+px/, size + 'px'); }
    g.fillText(text, w / 2, h / 2 + 2);
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    return t;
  }

  const STORES = [
    { name: 'Sneaker Shop', color: '#d9572b', side: -1, zc: -20 },
    { name: 'Tech Store', color: '#2f6fd0', side: -1, zc: 0 },
    { name: 'Game Store', color: '#7a46c9', side: -1, zc: 20 },
    { name: 'Book Nook', color: '#2e8a57', side: 1, zc: -20 },
    { name: 'Toy Shop', color: '#e0a21b', side: 1, zc: 0 },
    { name: 'Home Goods', color: '#b5476b', side: 1, zc: 20 },
  ];
  // floor
  (function () {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#e6dccb' : '#ddd1bd'; g.fillRect(i * 64, j * 64, 64, 64); }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(44 / 8, 60 / 8); t.encoding = THREE.sRGBEncoding;
    const f = new THREE.Mesh(new THREE.PlaneGeometry(44, 60), mat(0xffffff, { map: t, roughness: 0.5 }));
    f.rotation.x = -Math.PI / 2; scene.add(f);
  })();
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(44, 60), mat(0xf6f1e8)); ceil.rotation.x = Math.PI / 2; ceil.position.y = 6; scene.add(ceil);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(6, 56), new THREE.MeshBasicMaterial({ color: 0xdff0ff })); sky.rotation.x = Math.PI / 2; sky.position.y = 5.97; scene.add(sky);
  const wallMat = mat(0xf1ebe1);
  box(0, 3, -30, 12, 6, 0.4, wallMat, true, true);
  box(0, 3, 30, 12, 6, 0.4, wallMat, true, true);
  const foodSign = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), new THREE.MeshBasicMaterial({ map: textTexture('Food court opens soon', '#1f1b2e', '#ffffff') }));
  foodSign.position.set(0, 3.6, -29.75); scene.add(foodSign);
  // the exit: glass doors at the south end, where you come in
  const glass = new THREE.MeshStandardMaterial({ color: 0xbfe3f2, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.7 });
  box(-1.3, 1.25, 29.75, 2.4, 2.5, 0.08, glass, false, false);
  box(1.3, 1.25, 29.75, 2.4, 2.5, 0.08, glass, false, false);
  const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.6), new THREE.MeshBasicMaterial({ map: textTexture('EXIT', '#1c8a3a', '#ffffff', 256, 96) }));
  exitSign.position.set(0, 3.1, 29.7); exitSign.rotation.y = Math.PI; scene.add(exitSign);
  // fire alarm strobes on the corridor walls
  const strobes = [];
  for (const z of [-24, -8, 8, 24]) for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.25, 0.35), new THREE.MeshBasicMaterial({ color: 0x8a1f1f }));
    m.position.set(s * 5.75, 3.4, z + (z === 8 || z === -8 ? 3.5 * s : 0)); scene.add(m); strobes.push(m);
  }

  STORES.forEach(st => {
    const s = st.side, zc = st.zc, col = new THREE.Color(st.color);
    const pastel = col.clone().lerp(new THREE.Color(0xffffff), 0.78);
    const storeWall = mat(pastel);
    const front = s * 6;
    box(front, 3, zc - 6.5, 0.4, 6, 7, wallMat, true, true);
    box(front, 3, zc + 6.5, 0.4, 6, 7, wallMat, true, true);
    box(front, 5, zc, 0.4, 2, 6, wallMat, false, false);
    box(front, 4.05, zc, 0.5, 0.1, 6, mat(col), false);
    box(front, 2, zc - 3, 0.5, 4, 0.12, mat(col), false);
    box(front, 2, zc + 3, 0.5, 4, 0.12, mat(col), false);
    box(s * 22, 3, zc, 0.4, 6, 20, storeWall, true, true);
    box(s * 14, 3, zc - 10, 16, 6, 0.4, storeWall, true, true);
    box(s * 14, 3, zc + 10, 16, 6, 0.4, storeWall, true, true);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(16, 20), mat(pastel.clone().lerp(new THREE.Color(0xd8cdbb), 0.4), { roughness: 0.6 }));
    fl.rotation.x = -Math.PI / 2; fl.position.set(s * 14, 0.01, zc); scene.add(fl);
    const signTex = textTexture(st.name, st.color, '#ffffff');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.3), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.position.set(front - s * 0.22, 4.95, zc); sign.rotation.y = s < 0 ? Math.PI / 2 : -Math.PI / 2; scene.add(sign);
    box(s * 21.3, 1.3, zc, 1, 2.6, 12, mat(0xffffff), true);
    for (let k = 0; k < 10; k++) { const c = new THREE.Color().setHSL((k * 0.37 + zc) % 1, 0.45, 0.6); box(s * 20.9, 0.5 + Math.floor(k / 5) * 1.1 + 0.35, zc - 4.8 + (k % 5) * 2.4, 0.5, 0.6, 1.4, mat(c), false); }
    box(s * 19, 0.55, zc + 7.6, 3.2, 1.1, 1.2, mat(col.clone().lerp(new THREE.Color(0x222222), 0.2)), true);
    const pl = new THREE.PointLight(0xfff1dc, 0.55, 22); pl.position.set(s * 14, 5.2, zc); scene.add(pl);
    // display tables: things to look at, nothing to buy
    for (const [dx, dz] of [[4, -5], [4, 5], [9, -6.5], [9, 6.5], [11.5, 0]]) {
      const px = s * (6 + dx), pz = zc + dz;
      box(px, 0.5, pz, 1.5, 1, 1.5, mat(0xffffff, { roughness: 0.4 }), true);
      box(px, 1.02, pz, 1.55, 0.06, 1.55, mat(col), false);
      box(px, 1.25, pz, 0.6, 0.4, 0.4, mat(new THREE.Color().setHSL((px * 0.13 + pz * 0.07 + 10) % 1, 0.5, 0.55), { roughness: 0.45 }), false);
    }
  });
  const stone = mat(0xd5cab8);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 0.6, 40), stone); basin.position.set(0, 0.3, 0); scene.add(basin);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 0.05, 40), mat(0x6fb6d8, { roughness: 0.1, metalness: 0.2 })); water.position.set(0, 0.56, 0); scene.add(water);
  const col1 = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 1.8, 20), stone); col1.position.set(0, 1.2, 0); scene.add(col1);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.3, 0.3, 30), stone); bowl.position.set(0, 2.1, 0); scene.add(bowl);
  colliders.push({ x0: -2.4, x1: 2.4, z0: -2.4, z1: 2.4 });
  const benchMat = mat(0x8a5a3b);
  [[-4.4, -15], [4.4, -15], [-4.4, 15], [4.4, 15]].forEach(([x, z]) => { box(x, 0.45, z, 0.7, 0.12, 2.4, benchMat, true); });
  [[-4.6, -6], [4.6, -6], [-4.6, 6], [4.6, 6], [-4.6, -25], [4.6, -25], [-4.6, 25], [4.6, 25]].forEach(([x, z]) => {
    box(x, 0.4, z, 1, 0.8, 1, mat(0xb9a88f), true);
    const t = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 12), mat(0x4f9a5a)); t.position.set(x, 1.4, z); scene.add(t);
  });

  // ---------- People ----------
  // A person faces +z in their own space. Their mouth is four numbers (open, wide, round, teeth)
  // set every frame from the letter they are saying (core.js mouthAt), so lip-reading is possible.
  const HR = 0.16; // head radius: a little bigger than life, so lips read on a phone screen
  function makePerson(o) {
    const g = new THREE.Group();
    const skin = mat(o.skin, { roughness: 0.65 });
    const shirt = mat(o.shirt), pants = mat(o.pants);
    const legs = [], arms = [];
    for (const s of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(s * 0.09, 0.86, 0); g.add(hip);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.86, 12), pants); leg.position.y = -0.43; hip.add(leg);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.24), mat(0x2a2622)); shoe.position.set(0, -0.84, 0.04); hip.add(shoe);
      legs.push(hip);
      const sh = new THREE.Group(); sh.position.set(s * 0.25, 1.42, 0); g.add(sh);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.6, 10), shirt); arm.position.y = -0.3; sh.add(arm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), skin); hand.position.y = -0.63; sh.add(hand);
      arms.push(sh);
    }
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.17, 0.62, 16), shirt); torso.position.y = 1.17; g.add(torso);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 10), skin); neck.position.y = 1.52; g.add(neck);
    const head = new THREE.Group(); head.position.y = 1.52 + 0.06 + HR - 0.02; g.add(head);
    head.add(new THREE.Mesh(new THREE.SphereGeometry(HR, 28, 20), skin));
    const hair = new THREE.Mesh(new THREE.SphereGeometry(HR * 1.05, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.44), mat(o.hair, { roughness: 0.9 }));
    hair.rotation.x = -0.3; head.add(hair);
    if (o.longHair) { const back = new THREE.Mesh(new THREE.BoxGeometry(HR * 1.9, HR * 1.8, 0.06), mat(o.hair, { roughness: 0.9 })); back.position.set(0, -HR * 0.55, -HR * 0.8); head.add(back); }
    const eyes = [];
    for (const s of [-1, 1]) {
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      white.position.set(s * 0.055, 0.03, HR * 0.86); white.scale.z = 0.5; head.add(white);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), new THREE.MeshBasicMaterial({ color: 0x1a1410 }));
      pupil.position.set(s * 0.055, 0.03, HR * 0.86 + 0.012); head.add(pupil);
      eyes.push(white, pupil);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.01, 0.01), mat(o.hair)); brow.position.set(s * 0.055, 0.068, HR * 0.9); head.add(brow);
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), skin); ear.position.set(s * HR * 0.97, 0, 0); ear.scale.z = 0.6; head.add(ear);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), mat(new THREE.Color(o.skin).multiplyScalar(0.9))); nose.position.set(0, -0.01, HR * 0.98); nose.scale.set(0.8, 1, 1.1); head.add(nose);
    // the mouth
    const mouth = new THREE.Group(); mouth.position.set(0, -0.062, HR * 0.9); head.add(mouth);
    const inner = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshBasicMaterial({ color: 0x3b0f12 }));
    const teeth = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xf7f3ea }));
    teeth.position.z = 0.002;
    const lipMat = mat(new THREE.Color(o.skin).lerp(new THREE.Color(0x9a2633), 0.55), { roughness: 0.5 });
    const upper = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10), lipMat);
    const lower = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10), lipMat);
    mouth.add(inner, teeth, upper, lower);
    // with the glasses on, a ring glows under whoever is talking
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.6, 48), new THREE.MeshBasicMaterial({ color: 0xffb800, transparent: true, opacity: 1, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.025; ring.visible = false; g.add(ring);
    g.position.set(o.x, 0, o.z);
    g.rotation.y = o.yaw || 0;
    scene.add(g);
    const p = {
      ...o, group: g, head, mouth, inner, teeth, upper, lower, legs, arms, eyes, ring,
      get x() { return g.position.x; }, get z() { return g.position.z; },
      faceTarget: null, path: null, speed: 1.3, walkT: 0, line: null, wave: 0, blinkAt: 2 + Math.random() * 3, known: false,
    };
    setMouth(p, mouthAt('', 0));
    return p;
  }
  function setMouth(p, m) {
    if (!p.inner) return; // the loudspeaker has no mouth
    const w = 0.036 + 0.04 * m.wide - 0.015 * m.round;
    const h = 0.005 + 0.06 * m.open;
    p.inner.scale.set(w / 2, h / 2, 1);
    const th = h * 0.42 * m.teeth;
    p.teeth.visible = th > 0.002;
    p.teeth.scale.set(w * 0.8, th, 1); p.teeth.position.y = h / 2 - th / 2;
    const lipT = 0.008 + 0.006 * m.round;
    p.upper.scale.set(w / 2 + 0.006, lipT, 0.012 + 0.01 * m.round);
    p.lower.scale.set(w / 2 + 0.004, lipT * 1.15, 0.013 + 0.01 * m.round);
    p.upper.position.set(0, h / 2 + lipT * 0.55, 0.004);
    p.lower.position.set(0, -h / 2 - lipT * 0.6, 0.004);
    p.mouth.position.z = HR * 0.9 + 0.012 * m.round;
  }

  const P = {
    maya: makePerson({ id: 'maya', name: 'Maya', role: 'your friend', x: -1.6, z: 28.7, yaw: Math.PI, skin: 0xc68b62, hair: 0x2b1a12, shirt: 0x2f8f9d, pants: 0x2b3350, longHair: true, pitch: 1.25, rate: 1.05 }),
    priya: makePerson({ id: 'priya', name: 'Priya', role: 'Sneaker Shop', x: -8.6, z: -20, yaw: Math.PI / 2, skin: 0x8d5a3b, hair: 0x120c0a, shirt: 0xd9572b, pants: 0x222222, longHair: true, pitch: 1.1, rate: 1 }),
    ortiz: makePerson({ id: 'ortiz', name: 'Mr. Ortiz', role: 'Book Nook', x: 8.6, z: -20, yaw: -Math.PI / 2, skin: 0xb07a52, hair: 0x6b6b6b, shirt: 0x2e8a57, pants: 0x3b3326, pitch: 0.8, rate: 0.95 }),
    jordan: makePerson({ id: 'jordan', name: 'Jordan', role: 'at the fountain', x: -3.7, z: 3.3, yaw: Math.PI / 2, skin: 0xe8c3a0, hair: 0x8a5a2b, shirt: 0x7a46c9, pants: 0x30343c, pitch: 0.95, rate: 1.05 }),
    sam: makePerson({ id: 'sam', name: 'Sam', role: 'at the fountain', x: -1.9, z: 3.9, yaw: -Math.PI / 2, skin: 0x5c3a28, hair: 0x0d0a08, shirt: 0xe0a21b, pants: 0x3c4a5a, pitch: 1.05, rate: 1.1 }),
    walker1: makePerson({ id: 'walker1', name: 'Shopper', x: 3, z: -12, skin: 0xd9a27c, hair: 0x3a2a1a, shirt: 0x3b7dd8, pants: 0x2a2a2a, walker: true }),
    walker2: makePerson({ id: 'walker2', name: 'Shopper', x: -3, z: 12, skin: 0x9c6644, hair: 0x1a1a1a, shirt: 0xb5476b, pants: 0x4a4038, longHair: true, walker: true }),
  };
  P.jordan.faceTarget = P.sam; P.sam.faceTarget = P.jordan;
  P.jordan.spot = { x: -2.6, z: 7.4 }; // where you stand to watch them talk
  const PA = { id: 'pa', name: 'Loudspeaker', pa: true, x: 0, z: 0, known: true, pitch: 0.9, rate: 0.95 };
  const SPEAKERS = ['maya', 'priya', 'ortiz', 'jordan', 'sam'];
  const LOOPS = { walker1: [[3, -12], [3, 14], [-2.5, 20], [-3, -10]], walker2: [[-3, 12], [-3, -14], [2.8, -22], [3.2, 8]] };
  for (const id of Object.keys(LOOPS)) { P[id].loop = LOOPS[id]; P[id].loopI = 1; P[id].speed = 1.1; }

  // ---------- You ----------
  const player = { x: 0, z: 26, yaw: 0, pitch: -0.04 };
  const R = 0.4;
  function blocked(x, z) {
    for (const c of colliders) if (x + R > c.x0 && x - R < c.x1 && z + R > c.z0 && z - R < c.z1) return true;
    for (const p of Object.values(P)) if (p.group.visible && Math.hypot(p.x - x, p.z - z) < 0.55) return true;
    return false;
  }
  function move(dx, dz) {
    if (!blocked(player.x + dx, player.z)) player.x += dx;
    if (!blocked(player.x, player.z + dz)) player.z += dz;
  }
  const dist = p => Math.hypot(p.x - player.x, p.z - player.z);

  // ---------- State ----------
  const sim = {
    started: false, glasses: false, sound: false, zoom: false, t: 0, alarm: false, done: false,
    lines: [], // captions: { who, cls, arrow, dirText, text, shown, final, kind }
    stats: { offLines: 0, offFaces: 0, offAsked: 0, offRight: 0, offNoFace: 0, offUnseen: 0, offSounds: 0, onLines: 0, onSounds: 0 },
    met: {}, voices: {}, nextVoice: 0, scene: null, replies: null, quiz: null, flags: {},
    log: [], // everything that happened, in order: { kind: 'line' | 'sound' | 'alert' | 'toast', who, text, t }
  };
  const voiceLabel = p => {
    if (p.pa) return 'Loudspeaker';
    if (!sim.voices[p.id]) sim.voices[p.id] = 'ABCDEFGH'[sim.nextVoice++ % 8];
    return p.known ? `${p.name}` : `Voice ${sim.voices[p.id]}`;
  };

  // ---------- Sound (only when "Mall sound" is on) ----------
  let ttsVoices = [];
  const loadVoices = () => { try { ttsVoices = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)); } catch { ttsVoices = []; } };
  if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
  const canTalk = () => sim.sound && FAST === 1 && 'speechSynthesis' in window;
  let actx = null;
  function audio() { if (!actx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) actx = new AC(); } return actx; }
  function crashSound() {
    const a = audio(); if (!a || !sim.sound) return;
    const n = a.sampleRate * 0.8, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3) * (i % 900 < 300 ? 1 : 0.4);
    const s = a.createBufferSource(), f = a.createBiquadFilter(), gn = a.createGain();
    f.type = 'highpass'; f.frequency.value = 2500; gn.gain.value = 0.35;
    s.buffer = buf; s.connect(f); f.connect(gn); gn.connect(a.destination); s.start();
  }
  let alarmOsc = null;
  function alarmSound(on) {
    const a = audio();
    if (alarmOsc) { try { alarmOsc.stop(); } catch { /* stopped */ } alarmOsc = null; }
    if (!a || !on || !sim.sound) return;
    const o = a.createOscillator(), gn = a.createGain();
    o.type = 'square'; o.frequency.value = 3100; gn.gain.value = 0;
    const t0 = a.currentTime;
    for (let k = 0; k < 120; k++) { // temporal-3 pattern: three beeps, pause
      const base = t0 + k * 4;
      for (let b = 0; b < 3; b++) { gn.gain.setValueAtTime(0.05, base + b); gn.gain.setValueAtTime(0, base + b + 0.5); }
    }
    o.connect(gn); gn.connect(a.destination); o.start(); alarmOsc = o;
  }

  // ---------- Talking ----------
  // say(): the person's mouth moves letter by letter for as long as the line takes to say; with sound on,
  // the browser's voice speaks it too. Captions (glasses on) fill in word by word, like the app's live captions.
  // A person says one line at a time: a new line waits for the one they're saying.
  function say(p, text, opts = {}) {
    const next = (p.queue || Promise.resolve()).then(() => sayNow(p, text, opts));
    p.queue = next.catch(() => {});
    return next;
  }
  function sayNow(p, text, opts) {
    return new Promise(resolve => {
      const near = p.pa || dist(p) <= HEAR_RANGE;
      const line = { p, text, opts, start: sim.t, dur: speakSeconds(text, p.rate || 1) / FAST, pos: 0, seen: 0, frames: 0, resolve, tts: null, near };
      p.line = line;
      if (near && canTalk()) {
        try {
          const u = new SpeechSynthesisUtterance(text);
          u.pitch = p.pitch || 1; u.rate = p.rate || 1;
          if (ttsVoices.length) u.voice = ttsVoices[(SPEAKERS.indexOf(p.id) + 1) % ttsVoices.length];
          line.tts = 'waiting';
          u.onstart = () => { line.tts = 'on'; line.start = sim.t; };
          u.onboundary = e => { if (typeof e.charIndex === 'number') { line.pos = Math.max(line.pos, e.charIndex); line.start = sim.t - line.pos / text.length * line.dur; } };
          u.onend = u.onerror = () => { line.tts = 'done'; };
          speechSynthesis.speak(u);
          setTimeout(() => { if (line.tts === 'waiting') line.tts = 'done'; }, 2500);
        } catch { line.tts = null; }
      }
      if (near) {
        line.cap = addCaption({ kind: 'speech', who: voiceLabel(p), cls: '', text: '', p });
        if (sim.glasses) sim.stats.onLines++; else sim.stats.offLines++;
        line.glassesAtStart = sim.glasses;
      }
    });
  }
  function you(text) {
    addCaption({ kind: 'you', who: 'You', cls: 'you', text, final: true });
    if (canTalk()) { try { const u = new SpeechSynthesisUtterance(text); if (ttsVoices[0]) u.voice = ttsVoices[0]; speechSynthesis.speak(u); } catch { /* no voice */ } }
  }
  function updateLine(p, dt) {
    const line = p.line;
    if (!line) return;
    if (line.tts === 'waiting') { setMouth(p, mouthAt('', 0)); return; }
    const k = (sim.t - line.start) / line.dur;
    line.pos = Math.max(line.pos, Math.min(line.text.length, k * line.text.length));
    setMouth(p, mouthAt(line.text, line.pos));
    // was their face in view while they talked?
    line.frames++; if (!p.pa && seesFace(p)) line.seen++;
    if (line.cap) {
      const words = line.text.split(' ');
      const spoken = line.text.slice(0, Math.ceil(line.pos)).split(' ').length;
      line.cap.text = words.slice(0, Math.min(words.length, spoken)).join(' ');
    }
    if (k >= 1 && line.tts !== 'on') {
      setMouth(p, mouthAt('', 0));
      p.line = null;
      if (line.cap) { line.cap.text = line.text; line.cap.final = true; srSay(`${voiceLabel(p)}: ${line.text}`); }
      if (line.near) sim.log.push({ kind: 'line', who: voiceLabel(p), id: p.id, text: line.text, glasses: line.glassesAtStart, t: sim.t });
      afterLine(p, line);
    }
  }
  // Without the glasses: did you catch it? Lip-read if you saw the face; otherwise you missed it.
  function afterLine(p, line) {
    if (!line.near || line.glassesAtStart) return line.resolve();
    if (p.pa) { sim.stats.offNoFace++; if (!sim.flags.paTold) { sim.flags.paTold = true; toast('There was an announcement on the loudspeaker. With no face to read, you would never know.'); } return line.resolve(); }
    const seen = line.frames ? line.seen / line.frames : 0;
    if (seen < 0.35) {
      sim.stats.offUnseen++;
      if (line.opts.toYou) toast(`${line.p.known ? line.p.name : 'Someone'} was talking to you where you couldn't see their face. Without hearing, you'd never know.`);
      return line.resolve();
    }
    sim.stats.offFaces++;
    if (!line.opts.quiz) return line.resolve();
    askQuiz(line.text, line.opts.quiz).then(line.resolve);
  }
  function seesFace(p) {
    const d = dist(p);
    if (d > 14 || !p.group.visible) return false;
    const v = new THREE.Vector3(); p.head.getWorldPosition(v);
    const n = v.clone().project(camera);
    if (n.z > 1 || Math.abs(n.x) > 0.95 || Math.abs(n.y) > 0.95) return false;
    // facing you, roughly: you can't read lips from behind
    const toYou = Math.atan2(player.x - p.x, player.z - p.z);
    let diff = Math.abs(((toYou - p.group.rotation.y) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
    if (diff > 1.75) return false;
    const from = camera.position.clone(), dir = v.clone().sub(from); const len = dir.length(); dir.normalize();
    ray.set(from, dir); ray.far = len - 0.25;
    return ray.intersectObjects(occluders, false).length === 0;
  }
  const ray = new THREE.Raycaster();

  // ---------- Captions in the lens ----------
  function addCaption(c) {
    c.id = Math.random(); c.at = sim.t;
    sim.lines.push(c);
    if (sim.lines.length > 6) sim.lines.shift();
    return c;
  }
  const lens = $('lens'), lensOff = $('lensOff');
  let lastLens = '';
  function renderLens() {
    if (!sim.started) return;
    lens.hidden = !sim.glasses; lensOff.hidden = sim.glasses || !Object.values(P).some(p => p.line && dist(p) < HEAR_RANGE);
    if (!sim.glasses) return;
    const show = sim.lines.filter(c => c.text && sim.t - c.at < 14 / FAST + 6).slice(-3);
    let html = '';
    show.forEach((c, i) => {
      let arrow = '', dirText = '';
      if (c.p && !c.p.pa) { const w = directionWords(sourceDirection(player, c.p)); arrow = w.arrow; dirText = w.text; }
      if (c.src) { const w = directionWords(sourceDirection(player, c.src)); arrow = w.arrow; dirText = w.text; }
      const who = c.p ? voiceLabel(c.p) : c.who;
      html += `<div class="cap${i < show.length - 1 ? ' old' : ''}">${arrow ? `<span class="dir" aria-label="${esc(dirText)}" title="${esc(dirText)}">${arrow}</span>` : ''}<span class="who ${c.cls}">${esc(who)}:</span>${c.kind === 'tag' ? `<span class="tag">${esc(c.text)}</span>` : esc(c.text)}</div>`;
    });
    if (!html) html = '<div class="cap old"><span class="tag">Listening…</span></div>';
    if (html !== lastLens) { lens.innerHTML = html; lastLens = html; }
    dodgeFace();
  }
  // Captions sit low, like in the glasses. If the person talking has their mouth behind them, move up.
  function dodgeFace() {
    const talking = Object.values(P).filter(p => p.line && p.group.visible && dist(p) < HEAR_RANGE).sort((a, b) => dist(a) - dist(b))[0];
    let high = false;
    if (talking) {
      const v = new THREE.Vector3(); talking.head.getWorldPosition(v); v.y -= 0.07;
      const n = v.project(camera);
      if (n.z < 1 && Math.abs(n.x) < 1 && Math.abs(n.y) < 1) {
        const vw = SPLIT ? innerWidth / 2 : innerWidth, ox = SPLIT ? innerWidth / 2 : 0;
        const x = ox + (n.x + 1) / 2 * vw, y = (1 - n.y) / 2 * innerHeight;
        lens.classList.remove('high');
        const r = lens.getBoundingClientRect();
        high = y > r.top - 50 && x > r.left - 60 && x < r.right + 60;
      }
    }
    lens.classList.toggle('high', high);
  }
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const sr = document.createElement('div'); sr.className = 'sr'; sr.setAttribute('aria-live', 'polite');
  sr.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)'; document.body.appendChild(sr);
  const srSay = t => { if (sim.glasses) sr.textContent = t; };

  // ---------- Replies, lip-reading quiz, toasts, alerts ----------
  function choose(options) {
    return new Promise(resolve => {
      const box = $('replies');
      box.innerHTML = `<p>Your answer (you can speak, or show it on your phone):</p>`;
      options.forEach((o, i) => {
        const b = document.createElement('button'); b.className = 'reply'; b.textContent = o; b.dataset.n = i + 1;
        b.addEventListener('click', () => done(i));
        box.appendChild(b);
      });
      box.hidden = false;
      document.body.classList.add('answering');
      const done = i => { if (sim.replies !== done) return; box.hidden = true; document.body.classList.remove('answering'); sim.replies = null; you(options[i]); resolve(i); canvas.focus({ preventScroll: true }); };
      sim.replies = done;
      if (TOUR) setTimeout(() => done(Math.min(sim.tourPick || 0, options.length - 1)), 2200 / FAST);
    });
  }
  function askQuiz(right, wrong) {
    return new Promise(resolve => {
      sim.stats.offAsked++; sim.quizRight = right;
      const opts = [right, ...wrong].map(t => ({ t, ok: t === right })).sort(() => Math.random() - 0.5);
      const q = $('quiz'), list = $('quizOpts');
      $('quizNote').textContent = 'You only had their lips to go on. Pick what you think they said.';
      list.innerHTML = '';
      opts.forEach((o, i) => {
        const b = document.createElement('button'); b.className = 'opt'; b.textContent = `${i + 1}. ${o.t}`;
        b.addEventListener('click', () => pick(i));
        list.appendChild(b);
      });
      q.hidden = false;
      list.firstChild.focus({ preventScroll: true });
      const pick = i => {
        if (sim.quiz !== pick) return;
        sim.quiz = null;
        if (opts[i].ok) sim.stats.offRight++;
        [...list.children].forEach((b, j) => { b.disabled = true; if (opts[j].ok) b.classList.add('right'); else if (j === i) b.classList.add('wrong'); });
        $('quizNote').textContent = opts[i].ok ? 'Right! Lip-reading took a lot of focus, though.' : `They said: "${right}"`;
        setTimeout(() => { q.hidden = true; canvas.focus({ preventScroll: true }); resolve(); }, 1800 / Math.min(FAST, 4));
      };
      sim.quiz = pick;
      if (TOUR) setTimeout(() => pick(opts.findIndex(o => o.ok)), 3000 / FAST);
    });
  }
  let toastTimer = 0;
  function toast(text, ms = 4200) {
    sim.log.push({ kind: 'toast', text, t: sim.t });
    const t = $('toast'); t.textContent = text; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms / Math.min(FAST, 4));
  }
  let alertState = null;
  function showAlert(a) { alertState = a; sim.log.push({ kind: 'alert', text: a.title, glasses: sim.glasses, t: sim.t }); renderAlert(); if (canVibrate && sim.glasses) navigator.vibrate(a.level === 'urgent' ? [700, 200, 700, 200, 700] : [220, 140, 220]); }
  function renderAlert() {
    const el = $('alert');
    if (!alertState || !sim.glasses || (alertState.until && sim.t > alertState.until)) { el.hidden = true; return; }
    const w = directionWords(sourceDirection(player, alertState.src));
    const html = `<div><span class="arrow" aria-hidden="true">${w.arrow}</span><b>${esc(alertState.title)}</b></div><div>${esc(alertState.detail)} · ${esc(w.text)}</div>`;
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
    el.className = 'panel ' + alertState.level; el.hidden = false;
  }

  // ---------- Walking people ----------
  function walkTo(p, x, z) {
    return new Promise(resolve => { p.path = { x, z, resolve }; });
  }
  const wait = ms => new Promise(r => setTimeout(r, ms / FAST));
  const until = (fn, ms = 1e9) => new Promise(r => { const t0 = sim.t; const tick = () => (fn() || sim.t - t0 > ms / 1000 / FAST) ? r() : setTimeout(tick, 100); tick(); });
  function updatePerson(p, dt) {
    let moving = false;
    if (p.loop && !p.path && !sim.alarm) { const [x, z] = p.loop[p.loopI]; p.path = { x, z, resolve: () => { p.loopI = (p.loopI + 1) % p.loop.length; } }; }
    if (p.path) {
      const dx = p.path.x - p.x, dz = p.path.z - p.z, d = Math.hypot(dx, dz);
      const step = p.speed * dt * (FAST > 1 ? 4 : 1);
      if (d < 0.08) { const r = p.path.resolve; p.path = null; r(); }
      else {
        const st = Math.min(step, d), ux = dx / d, uz = dz / d;
        // step toward the target; if you are in the way, step around you
        for (const [vx, vz] of [[ux, uz], [ux * 0.4 + uz, uz * 0.4 - ux], [ux * 0.4 - uz, uz * 0.4 + ux]]) {
          const nx = p.x + vx * st, nz = p.z + vz * st;
          if (Math.hypot(nx - player.x, nz - player.z) > 0.7) { p.group.position.x = nx; p.group.position.z = nz; moving = true; break; }
        }
        turnTo(p, Math.atan2(dx, dz), dt);
      }
    }
    if (!moving) {
      const tgt = p.line && p.faceWhileTalking ? p.faceWhileTalking : p.faceTarget;
      if (tgt) turnTo(p, Math.atan2(tgt.x - p.x, tgt.z - p.z), dt);
    }
    p.walkT += moving ? dt * 7 : 0;
    const swing = moving ? Math.sin(p.walkT) * 0.5 : 0;
    p.legs[0].rotation.x = swing; p.legs[1].rotation.x = -swing;
    p.arms[0].rotation.x = -swing * 0.7; p.arms[1].rotation.x = swing * 0.7;
    if (p.wave > 0) { p.wave -= dt; p.arms[1].rotation.z = 2.6 + Math.sin(sim.t * 10) * 0.3; p.arms[1].rotation.x = 0; } else p.arms[1].rotation.z = 0;
    // blink
    p.blinkAt -= dt;
    const blink = p.blinkAt < 0.12 && p.blinkAt > 0;
    if (p.blinkAt < 0) p.blinkAt = 2.5 + Math.random() * 3;
    p.eyes.forEach(e => { e.scale.y = blink ? 0.15 : 1; });
    if (!p.pa) updateLine(p, dt);
  }
  function turnTo(p, yaw, dt) {
    let d = ((yaw - p.group.rotation.y) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    p.group.rotation.y += Math.max(-dt * 5, Math.min(dt * 5, d));
  }

  // ---------- The visit: scenes ----------
  // Only one person talks *to you* at a time. The fountain pair chat to each other on their own.
  const done = {};
  async function runScene(id, fn) {
    if (sim.scene || done[id]) return;
    sim.scene = id; done[id] = 'running';
    try { await fn(); } finally { done[id] = true; sim.scene = null; }
  }
  function spotInFront(d = 2.2) {
    for (const k of [d, d - 0.6, d + 0.8, 1.2]) {
      const x = player.x - Math.sin(player.yaw) * k, z = player.z - Math.cos(player.yaw) * k;
      if (!blocked(x, z) && Math.abs(x) < 5.6 && Math.abs(z) < 29) return { x, z };
    }
    return { x: player.x + 1.2, z: player.z };
  }
  async function mayaScene() {
    const m = P.maya;
    m.faceTarget = player;
    await say(m, 'Hey! Over here, behind you!', { toYou: true, quiz: ['Hey, Oliver, hear the music?', 'Pay over there, by the shoe.'] });
    await wait(1200);
    if (!seesFace(m)) {
      await say(m, "Hello? I'm right behind you!", { toYou: true, quiz: ["Yellow? I'm right beside you.", "Hello, I'm Rita, I'm Ruth."] });
      await wait(1500);
    }
    if (!seesFace(m) || dist(m) > 5) {
      const s = spotInFront(2.4);
      await walkTo(m, s.x, s.z);
      m.wave = 2.2;
      if (!sim.glasses) toast('Someone walked up and waved at you.');
      await until(() => seesFace(m), 6000);
    }
    await say(m, "It's me, Maya! Want to walk to the fountain with me?", { toYou: true, quiz: ["It's Mia. Want to watch the mountain with me?", "Is it May? Where's the fountain pen?"] });
    m.known = true; sim.met.maya = true; renderPeople();
    const r = await choose(["Sure, let's go!", "In a minute. I'll look around first."]);
    await say(m, r === 0 ? 'Cool. Follow me!' : "Okay. I'll be at the fountain.", { toYou: true, quiz: r === 0 ? ['Cool. Hold me!', 'Go, follow the bee!'] : ["Okay. I'll be at the mountain.", 'Oh, hey! I lost my phone again.'] });
    m.faceTarget = null;
    await walkTo(m, 3.4, 5.6);
    await walkTo(m, 3.6, 3.4);
    m.faceTarget = P.jordan;
  }
  async function priyaScene() {
    const p = P.priya;
    p.faceTarget = player;
    await say(p, 'Hi! Welcome in. Are you looking for anything today?', { toYou: true, quiz: ['Hi! Welcome in. Are you booking anything to stay?', "Hey, we're closing. Are you waiting for someone?"] });
    const r = await choose(['Just looking, thanks.', 'Can I buy these white sneakers?']);
    if (r === 0) await say(p, 'No problem. Take your time.', { toYou: true, quiz: ['No problem. Shake the line.', 'Go on, the bottom shelf is mine.'] });
    else await say(p, 'Sorry, the registers are closed today, so no sales. Look all you like, though!', { toYou: true, quiz: ['Sorry, the restrooms are closed today, so no sails.', 'Sorry, these are the last ones, no size eight.'] });
    await say(p, "I'm Priya, by the way. Wave if you need me.", { toYou: true });
    p.known = true; sim.met.priya = true; renderPeople();
    p.faceTarget = null; p.group.rotation.y = Math.PI / 2;
  }
  async function ortizScene() {
    const p = P.ortiz;
    p.faceTarget = player;
    await say(p, 'Story time starts soon. Are you here for it?', { toYou: true, quiz: ['Four times, she sings soon. Are you near her?', "Storm's coming soon. Are you heading home?"] });
    const r = await choose(['What time does it start?', "No, I'm just browsing."]);
    if (r === 0) await say(p, "At two o'clock, by the big window.", { toYou: true, quiz: ["At ten o'clock, by the bay window.", 'A new clock? Buy the big one.'] });
    else await say(p, 'Enjoy! The comics are at the back.', { toYou: true, quiz: ['And joy! The cones are in the box.', "Enjoy the comic, it's my favourite."] });
    await say(p, "I'm Mr. Ortiz. Come back any time.", { toYou: true });
    p.known = true; sim.met.ortiz = true; renderPeople();
    p.faceTarget = null; p.group.rotation.y = -Math.PI / 2;
  }
  async function fountainChat() {
    const J = P.jordan, S = P.sam;
    sim.flags.fountain = 'running';
    await say(J, 'Did you see the new game store?');
    await say(S, 'Yeah, I went yesterday. It was packed.', { quiz: ['Yeah, I want to stay. It was fun.', 'Yes, I met Jess there. She was back.'] });
    await say(J, "Let's go after lunch.");
    await say(S, "Only if you're paying!");
    J.known = S.known = true; sim.met.jordan = sim.met.sam = true; renderPeople();
    sim.flags.fountain = true;
  }
  async function announcement() {
    await say(PA, 'Attention shoppers: story time at the Book Nook starts in five minutes.');
  }
  function glassCrash() {
    const src = { x: 15, z: 21 };
    crashSound();
    sim.log.push({ kind: 'sound', text: 'glass breaking', glasses: sim.glasses, t: sim.t });
    if (sim.glasses) {
      sim.stats.onSounds++;
      addCaption({ kind: 'tag', who: 'Sound', text: '[glass breaking]', src, final: true });
      showAlert({ title: 'Glass breaking', detail: 'In Home Goods', level: 'urgent', src, until: sim.t + 6 });
    } else sim.stats.offSounds++;
    if (TOUR) callout(sim.glasses ? 'Glass breaking: an alert, and an arrow to where it was' : 'Glass broke. Only the people turning their heads could tell you.');
    // people nearby turn to look: the only clue you'd get without the glasses
    for (const p of Object.values(P)) if (Math.hypot(p.x - src.x, p.z - src.z) < 22 && !p.line) { const keep = p.faceTarget; p.faceTarget = src; setTimeout(() => { if (p.faceTarget === src) p.faceTarget = keep; }, 3000 / FAST); }
  }
  async function fireAlarm() {
    sim.alarm = true;
    const exit = { x: 0, z: 29.5 };
    alarmSound(true);
    sim.log.push({ kind: 'sound', text: 'fire alarm', glasses: sim.glasses, t: sim.t });
    if (sim.glasses) { sim.stats.onSounds++; addCaption({ kind: 'tag', who: 'Sound', text: '[fire alarm]', src: exit, final: true }); }
    else sim.stats.offSounds++;
    showAlert({ title: 'Fire alarm', detail: 'Leave by the exit', level: 'urgent', src: exit });
    if (sim.replies) sim.replies(0);
    // everyone heads for the doors: without glasses, that and the flashing lights are your only clues
    for (const p of Object.values(P)) { p.loop = null; p.faceTarget = null; p.path = null; }
    for (const p of Object.values(P)) {
      const lane = (p.x > 0 ? 1 : -1) * (1 + Math.random() * 2);
      const inStore = Math.abs(p.x) > 6;
      (async () => { if (inStore) await walkTo(p, Math.sign(p.x) * 4, p.z); p.speed = 1.6; await walkTo(p, lane, 27.4); await walkTo(p, lane, 29.2); p.group.visible = false; })();
    }
    await wait(1500);
    await say(PA, 'Please leave the building now by the nearest exit.');
  }

  // ---------- People panel ----------
  const PEOPLE = [['maya', 'Maya', 'your friend'], ['priya', 'Priya', 'Sneaker Shop'], ['ortiz', 'Mr. Ortiz', 'Book Nook'], ['jordan', 'Jordan and Sam', 'by the fountain']];
  function renderPeople() {
    const ul = $('peopleList'); ul.innerHTML = '';
    for (const [id, name, where] of PEOPLE) {
      const li = document.createElement('li'); const b = document.createElement('button');
      b.innerHTML = `<span class="${sim.met[id] ? 'met' : ''}">${sim.met[id] ? '✓ ' : ''}${esc(sim.met[id] ? name : 'Someone')}</span><small>${esc(where)}</small>`;
      b.setAttribute('aria-label', `Go to ${sim.met[id] ? name : 'someone'}, ${where}`);
      b.addEventListener('click', () => { goTo(P[id]); togglePeople(false); });
      li.appendChild(b); ul.appendChild(li);
    }
  }
  function goTo(p) {
    if (p.spot) { player.x = p.spot.x; player.z = p.spot.z; player.yaw = 0; player.pitch = -0.04; canvas.focus({ preventScroll: true }); return; }
    const yaw = p.group.rotation.y;
    for (const d of [2.4, 3, 1.8]) {
      const x = p.x + Math.sin(yaw) * d, z = p.z + Math.cos(yaw) * d;
      if (!blocked(x, z)) { player.x = x; player.z = z; break; }
    }
    player.yaw = Math.atan2(player.x - p.x, player.z - p.z); player.pitch = -0.04;
    canvas.focus({ preventScroll: true });
  }
  function togglePeople(v) { $('people').hidden = !v; $('peopleBtn').setAttribute('aria-expanded', String(v)); }
  $('peopleBtn').addEventListener('click', () => togglePeople($('people').hidden));

  // ---------- Toggles ----------
  function setGlasses(v) {
    sim.glasses = v;
    $('glassesBtn').setAttribute('aria-pressed', String(v));
    $('glassesBtn').textContent = `Glasses: ${v ? 'on' : 'off'}`;
    lastLens = ''; renderLens(); renderAlert();
  }
  function setSound(v) {
    sim.sound = v;
    $('soundBtn').setAttribute('aria-pressed', String(v));
    $('soundBtn').textContent = `Sound: ${v ? 'on' : 'off'}`;
    if (!v && 'speechSynthesis' in window) speechSynthesis.cancel();
    if (v) { const a = audio(); if (a && a.state === 'suspended') a.resume(); }
    alarmSound(v && sim.alarm);
  }
  function setZoom(v) { sim.zoom = v; $('zoomBtn').setAttribute('aria-pressed', String(v)); }
  $('glassesBtn').addEventListener('click', () => setGlasses(!sim.glasses));
  $('soundBtn').addEventListener('click', () => setSound(!sim.sound));
  $('zoomBtn').addEventListener('click', () => setZoom(!sim.zoom));

  function start(glassesOn) {
    $('intro').hidden = true;
    sim.started = true;
    setGlasses(glassesOn);
    renderPeople();
    canvas.focus({ preventScroll: true });
    if (TOUR) { document.body.classList.add('tour'); tour(); return; }
    if (!glassesOn) toast('Glasses off: sound is off too. Watch people\'s faces. Press G or the button at the top to put the glasses on.', 7000);
  }
  $('startOff').addEventListener('click', () => start(false));
  $('startOn').addEventListener('click', () => start(true));
  const again = on => { const u = new URL(location.href); u.searchParams.set('start', on ? 'on' : 'off'); location.href = u.toString(); };
  $('againOn').addEventListener('click', () => again(true));
  $('againOff').addEventListener('click', () => again(false));

  function finish() {
    if (sim.done) return;
    sim.done = true;
    alarmSound(false);
    const s = sim.stats, rows = [];
    if (s.offLines || s.offSounds) {
      rows.push(['Without glasses: lines said near you', s.offLines]);
      rows.push(['…where you could see a face', s.offFaces]);
      if (s.offAsked) rows.push(['Lip-reading guesses right', `${s.offRight} of ${s.offAsked}`]);
      rows.push(['Announcements and sounds you missed', s.offNoFace + s.offSounds]);
    }
    if (s.onLines || s.onSounds) {
      rows.push(['With EchoLens: lines captioned, with who and where', s.onLines]);
      rows.push(['Sounds shown with their direction', s.onSounds]);
    }
    $('sumScore').innerHTML = rows.map(([a, b]) => `<span>${esc(a)}</span><b>${esc(b)}</b>`).join('');
    $('sumNote').textContent = s.offLines && !s.onLines
      ? 'Lip-reading alone catches only part of what people say, and nothing from behind you or from a loudspeaker. Try the same walk with EchoLens on.'
      : 'With EchoLens you could follow every conversation near you, know who was talking and where, and see the alarm the moment it went off.';
    $('summary').hidden = false;
    $('againOn').focus();
  }

  // ---------- Controls (same as the mall) ----------
  const keys = {};
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('button, a') && (e.code === 'Space' || e.code === 'Enter')) return;
    keys[e.code] = true;
    if (!sim.started) return;
    if (e.code === 'KeyG') setGlasses(!sim.glasses);
    if (e.code === 'KeyM') setSound(!sim.sound);
    if (e.code === 'KeyZ') setZoom(!sim.zoom);
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= 3) { if (sim.quiz) sim.quiz(n - 1); else if (sim.replies && $('replies').children[n]) sim.replies(n - 1); }
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  const pointers = new Map();
  let stickVec = { x: 0, y: 0 };
  const stickEl = $('stick'), knob = $('knob');
  canvas.addEventListener('pointerdown', e => {
    canvas.focus({ preventScroll: true });
    const touchMove = e.pointerType === 'touch' && e.clientX < innerWidth / 2 && e.clientY > innerHeight * 0.35;
    pointers.set(e.pointerId, { sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, mode: touchMove ? 'stick' : 'look' });
    if (touchMove) { stickEl.style.left = e.clientX + 'px'; stickEl.style.top = e.clientY + 'px'; stickEl.hidden = false; }
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.lx, dy = e.clientY - p.ly; p.lx = e.clientX; p.ly = e.clientY;
    if (p.mode === 'look') {
      const k = (e.pointerType === 'touch' ? 0.006 : 0.0045) * (sim.zoom ? 0.45 : 1);
      player.yaw -= dx * k; player.pitch = Math.max(-1.2, Math.min(1.2, player.pitch - dy * k));
    } else {
      let vx = e.clientX - p.sx, vy = e.clientY - p.sy; const L = Math.hypot(vx, vy), m = 45;
      if (L > m) { vx *= m / L; vy *= m / L; }
      knob.style.transform = `translate(${vx}px,${vy}px)`; stickVec = { x: vx / m, y: vy / m };
    }
  });
  const endPointer = e => { const p = pointers.get(e.pointerId); if (!p) return; pointers.delete(e.pointerId); if (p.mode === 'stick') { stickVec = { x: 0, y: 0 }; knob.style.transform = ''; stickEl.hidden = true; } };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  if (matchMedia('(pointer: coarse)').matches) $('help').textContent = 'Left thumb to walk · drag on the right to look';

  // ---------- Minimap ----------
  const map = $('map'), mg = map.getContext('2d');
  function drawMap() {
    const W = map.width, H = map.height, pad = 12, sx = (W - 2 * pad) / 44, sz = (H - 2 * pad) / 60;
    const X = x => pad + (x + 22) * sx, Z = z => pad + (z + 30) * sz;
    mg.clearRect(0, 0, W, H);
    mg.fillStyle = '#efe6d8'; mg.fillRect(X(-6), Z(-30), 12 * sx, 60 * sz);
    STORES.forEach(st => { const x0 = st.side < 0 ? -22 : 6; mg.fillStyle = st.color + '33'; mg.fillRect(X(x0), Z(st.zc - 10), 16 * sx, 20 * sz); mg.strokeStyle = st.color; mg.lineWidth = 2; mg.strokeRect(X(x0) + 1, Z(st.zc - 10) + 1, 16 * sx - 2, 20 * sz - 2); });
    mg.fillStyle = '#6fb6d8'; mg.beginPath(); mg.arc(X(0), Z(0), 2.2 * sx, 0, 7); mg.fill();
    mg.fillStyle = '#1c8a3a'; mg.fillRect(X(-2.5), Z(29.6), 5 * sx, 4);
    for (const id of SPEAKERS) { const p = P[id]; if (!p.group.visible) continue; mg.fillStyle = p.line ? '#f5c518' : '#7a7062'; mg.beginPath(); mg.arc(X(p.x), Z(p.z), 5, 0, 7); mg.fill(); mg.strokeStyle = '#1f1b2e'; mg.lineWidth = 1.5; mg.stroke(); }
    const px = X(player.x), pz = Z(player.z), fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    mg.fillStyle = 'rgba(217,87,43,.25)'; mg.beginPath(); mg.moveTo(px, pz); mg.arc(px, pz, 26, Math.atan2(fz, fx) - 0.5, Math.atan2(fz, fx) + 0.5); mg.closePath(); mg.fill();
    mg.fillStyle = '#1f1b2e'; mg.beginPath(); mg.arc(px, pz, 6, 0, 7); mg.fill(); mg.strokeStyle = '#fff'; mg.lineWidth = 2; mg.stroke();
  }

  // ---------- Tour (?tour): a hands-free walk to record or show on stage. ?split: without and with, side by side ----------
  let tourTarget = null, tourLook = null;
  function callout(text, ms = 4000) {
    const el = $('callout'); el.textContent = text; el.hidden = false;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    sim.log.push({ kind: 'callout', text, t: sim.t });
    clearTimeout(callout.timer); callout.timer = setTimeout(() => { el.hidden = true; }, ms / Math.min(FAST, 4));
  }
  const walkPlayer = (x, z) => new Promise(r => { tourTarget = { x, z, r }; });
  const lookAt = t => { tourLook = t; };
  function turnPlayer(yaw, dt) {
    const d = ((yaw - player.yaw) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    player.yaw += Math.max(-dt * 2.2 * FAST, Math.min(dt * 2.2 * FAST, d));
    player.pitch += (-0.04 - player.pitch) * Math.min(1, dt * 3);
  }
  function tourStep(dt) {
    if (tourTarget) {
      const dx = tourTarget.x - player.x, dz = tourTarget.z - player.z, d = Math.hypot(dx, dz);
      const sp = 2.4 * dt * (FAST > 1 ? 5 : 1);
      if (d < 0.1) { const r = tourTarget.r; tourTarget = null; r(); }
      else { player.x += dx / d * Math.min(sp, d); player.z += dz / d * Math.min(sp, d); if (!tourLook) turnPlayer(Math.atan2(-dx, -dz), dt); }
    }
    if (tourLook) turnPlayer(Math.atan2(player.x - tourLook.x, player.z - tourLook.z), dt);
  }
  async function tour() {
    callout(SPLIT ? 'Left: without EchoLens. Right: with EchoLens.' : 'Glasses off: no sound, no captions. Only lips.', 5000);
    await until(() => sim.log.filter(e => e.kind === 'line' && e.id === 'maya').length >= 2, 40000);
    callout(SPLIT ? 'Called from behind. Only EchoLens shows it, with an arrow.' : 'Your friend called you from behind. You never knew.', 4200);
    await wait(1200);
    lookAt(P.maya);
    await until(() => done.maya === true, 90000);
    lookAt(null);
    if (!SPLIT) { await wait(600); setGlasses(true); callout('Now with EchoLens on.', 3500); await wait(2500); }
    // the fountain: two people chatting, two voice labels
    await walkPlayer(-0.8, 14); await walkPlayer(-1.4, 8.6);
    lookAt({ x: -2.8, z: 3.6 });
    callout('Two people, two labels. The arrows show where each voice is.', 4500);
    await until(() => sim.flags.fountain === true, 40000);
    lookAt(null);
    // the Sneaker Shop: ask to buy (you can't)
    sim.tourPick = 1;
    await walkPlayer(-5.3, 4.5); await walkPlayer(-5.3, -4); await walkPlayer(-3.4, -12); await walkPlayer(-4.7, -19.5);
    lookAt(P.priya);
    await until(() => !!sim.replies, 30000);
    callout('Answer by speaking, or by showing text on the phone.', 3800);
    await until(() => done.priya === true, 60000);
    lookAt(null);
    // the Book Nook
    sim.tourPick = 0;
    await walkPlayer(4.7, -19.5);
    lookAt(P.ortiz);
    await until(() => done.ortiz === true, 60000);
    lookAt(null);
    // head back; the loudspeaker, breaking glass and the fire alarm happen on the way
    await walkPlayer(0, -10);
    lookAt({ x: 0, z: 20 });
    await until(() => sim.alarm, 60000);
    callout('Fire alarm. The arrow points to the exit.', 4500);
    await wait(1500);
    lookAt(null);
    await walkPlayer(-5.3, -4); await walkPlayer(-5.3, 4.5); await walkPlayer(-1.5, 12); await walkPlayer(0, 27.2);
  }

  // ---------- Loop ----------
  function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = (SPLIT ? innerWidth / 2 : innerWidth) / innerHeight; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();
  let last = performance.now(), lensAt = 0;
  const flash = $('flash');
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (sim.started && !sim.done) sim.t += dt;
    let f = 0, r = 0;
    if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1;
    if (keys.KeyD) r += 1; if (keys.KeyA) r -= 1;
    if (keys.ArrowLeft) player.yaw += 1.8 * dt; if (keys.ArrowRight) player.yaw -= 1.8 * dt;
    f -= stickVec.y; r += stickVec.x;
    const len = Math.hypot(f, r);
    if (len > 0.05 && sim.started && !sim.done) {
      if (len > 1) { f /= len; r /= len; }
      const sp = (keys.ShiftLeft || keys.ShiftRight ? 8 : 4.2) * dt;
      const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
      move((-sy * f + cy * r) * sp, (-cy * f - sy * r) * sp);
    }
    camera.position.set(player.x, 1.65, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
    const fov = sim.zoom ? 28 : 70;
    if (Math.abs(camera.fov - fov) > 0.1) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 8); camera.updateProjectionMatrix(); }
    faceLight.position.set(player.x, 2, player.z);
    for (const p of Object.values(P)) updatePerson(p, dt);
    if (PA.line) updateLine(PA, dt);
    // story triggers
    if (sim.started && !sim.done) {
      if (!done.maya && sim.t > 2.5 / FAST) runScene('maya', mayaScene);
      if (done.maya === true && !done.priya && dist(P.priya) < 4.5) runScene('priya', priyaScene);
      if (done.maya === true && !done.ortiz && dist(P.ortiz) < 4.5) runScene('ortiz', ortizScene);
      if (!sim.flags.fountain && dist(P.jordan) < 9) fountainChat();
      if (done.maya === true && !done.pa && !sim.scene && ((done.priya === true || done.ortiz === true) || sim.t > 90 / FAST)) runScene('pa', announcement);
      if (done.pa === true && !sim.flags.crash && (sim.flags.crashAt ??= sim.t + 10 / FAST) && sim.t > sim.flags.crashAt) { sim.flags.crash = true; glassCrash(); }
      if (sim.flags.crash && !sim.alarm && ((!sim.scene && done.priya === true && done.ortiz === true && sim.t > sim.flags.crashAt + 12 / FAST) || sim.t > 200 / FAST)) fireAlarm();
      if (sim.alarm && player.z > 26.8 && Math.abs(player.x) < 4) finish();
    }
    // the alarm strobes (real ones flash about once a second)
    if (sim.alarm && !sim.done) {
      const on = (sim.t % 1) < 0.08;
      strobes.forEach(s => s.material.color.setHex(on ? 0xffffff : 0xc22a2a));
      flash.style.opacity = on && !reduceMotion ? 0.22 : 0;
    }
    water.position.y = 0.56 + (reduceMotion ? 0 : Math.sin(now / 500) * 0.01);
    if (TOUR && sim.started && !sim.done) tourStep(dt);
    const pulse = 1 + Math.sin(now / 160) * 0.08;
    const rings = v => { for (const p of Object.values(P)) { p.ring.visible = v && !!p.line && p.line.near && p.group.visible; p.ring.scale.set(pulse, pulse, 1); } };
    if (SPLIT) {
      // left half: the same moment without EchoLens; right half: with it
      const w = innerWidth / 2, h = innerHeight;
      renderer.setScissorTest(true);
      rings(false); renderer.setViewport(0, 0, w, h); renderer.setScissor(0, 0, w, h); renderer.render(scene, camera);
      rings(sim.glasses); renderer.setViewport(w, 0, w, h); renderer.setScissor(w, 0, w, h); renderer.render(scene, camera);
      renderer.setScissorTest(false);
    } else { rings(sim.glasses); renderer.render(scene, camera); }
    $('lensFrame').hidden = !sim.glasses || !sim.started;
    if (sim.started && sim.t > 10 && !$('help').hidden) $('help').hidden = true;
    if (now - lensAt > 120) { lensAt = now; renderLens(); renderAlert(); drawMap(); }
    requestAnimationFrame(frame);
  }
  $('loading').hidden = true;
  if (SPLIT) document.body.classList.add('split');
  if (TOUR) start(SPLIT);
  else if (params.get('start') === 'on' || params.get('start') === 'off') start(params.get('start') === 'on');
  requestAnimationFrame(frame);

  // for the tests
  window.__sim = { sim, P, PA, player, done, goTo, say, callout, setGlasses, setSound, finish, seesFace, turnToward: p => { player.yaw = Math.atan2(player.x - p.x, player.z - p.z); } };
}
