import { RetroAudio } from './audio.js';
import { DecentGame } from './game.js';
import { WebGLRenderer } from './renderer.js';

const canvas = document.getElementById('game-canvas');
const radarCanvas = document.getElementById('radar-canvas');
const radarCtx = radarCanvas.getContext('2d');

const audio = new RetroAudio();
const game = new DecentGame(audio);
let renderer = null;
try {
  renderer = new WebGLRenderer(canvas);
} catch (err) {
  document.getElementById('banner').textContent = 'WebGL2 unavailable in this browser.';
  document.getElementById('banner').hidden = false;
}

// Input state
const keys = new Set();
const touch = { thrust: 0, strafeX: 0, strafeY: 0, roll: 0, fire: false, missile: false, flare: false, boost: false };
let pointerYaw = 0, pointerPitch = 0, dragging = false, lastX = 0, lastY = 0;

// Accelerometer / DeviceMotion state
const tilt = { active: false, baseBeta: null, baseGamma: null, pitch: 0, roll: 0, yaw: 0 };

function calibrateTilt() {
  tilt.baseBeta = null;
  tilt.baseGamma = null;
  tilt.pitch = 0;
  tilt.roll = 0;
  tilt.yaw = 0;
  game.showBanner('ACCELEROMETER ZEROED', 1.4);
}

function handleOrientation(e) {
  if (e.beta == null || e.gamma == null) return;
  if (tilt.baseBeta === null) {
    tilt.baseBeta = e.beta;
    tilt.baseGamma = e.gamma;
  }
  const landscape = window.innerWidth >= window.innerHeight;
  const dP = landscape ? (e.gamma - tilt.baseGamma) : (e.beta - tilt.baseBeta);
  const dR = landscape ? (e.beta - tilt.baseBeta) : (e.gamma - tilt.baseGamma);
  const clamp = (v) => Math.max(-1, Math.min(1, v));
  const dz = (v) => Math.abs(v) < 0.06 ? 0 : (v - Math.sign(v)*0.06)/0.94;
  tilt.pitch = dz(clamp(dP / 28));
  tilt.roll = dz(clamp(dR / 30));
  tilt.yaw = tilt.roll * 0.6;
}

async function enableDeviceMotion() {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res !== 'granted') return;
    }
    window.addEventListener('deviceorientation', handleOrientation);
    tilt.active = true;
    calibrateTilt();
  } catch (_) {}
}

// Keyboard controls
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    if (game.stage !== 'title') e.preventDefault();
  }
  if (e.code === 'KeyM') toggleRenderMode();
  if (e.code === 'KeyC') {
    game.crtScanlines = !game.crtScanlines;
    document.getElementById('chk-crt').checked = game.crtScanlines;
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

// Pointer drag steering fallback
canvas.addEventListener('pointerdown', (e) => {
  audio.ensureInit();
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
});
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  pointerYaw = Math.max(-1, Math.min(1, dx * 0.09));
  pointerPitch = Math.max(-1, Math.min(1, dy * 0.09));
});
window.addEventListener('pointerup', () => { dragging = false; pointerYaw = 0; pointerPitch = 0; });

// Touch buttons
document.querySelectorAll('[data-hold]').forEach((btn) => {
  const act = btn.dataset.hold;
  const setHold = (down) => {
    audio.ensureInit();
    if (act === 'thrust') touch.thrust = down ? 1 : 0;
    else if (act === 'rev') touch.thrust = down ? -0.9 : 0;
    else if (act === 'sl') touch.strafeX = down ? -1 : 0;
    else if (act === 'sr') touch.strafeX = down ? 1 : 0;
    else if (act === 'up') touch.strafeY = down ? 1 : 0;
    else if (act === 'fire') touch.fire = down;
    else if (act === 'missile') touch.missile = down;
    else if (act === 'flare') touch.flare = down;
    else if (act === 'boost') touch.boost = down;
    btn.classList.toggle('active', down);
  };
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); setHold(true); });
  btn.addEventListener('pointerup', () => setHold(false));
  btn.addEventListener('pointercancel', () => setHold(false));
  btn.addEventListener('pointerleave', () => setHold(false));
});

function gatherInput() {
  let pitch = tilt.pitch + pointerPitch;
  let yaw = tilt.yaw + pointerYaw;
  let roll = tilt.roll + touch.roll;
  if (keys.has('ArrowUp')) pitch += 0.85;
  if (keys.has('ArrowDown')) pitch -= 0.85;
  if (keys.has('ArrowLeft')) yaw -= 0.85;
  if (keys.has('ArrowRight')) yaw += 0.85;
  if (keys.has('KeyQ')) roll -= 1.0;
  if (keys.has('KeyE')) roll += 1.0;

  let thrust = touch.thrust;
  if (keys.has('KeyW')) thrust += 1.0;
  if (keys.has('KeyS')) thrust -= 0.9;

  let strafeX = touch.strafeX;
  if (keys.has('KeyA')) strafeX -= 1.0;
  if (keys.has('KeyD')) strafeX += 1.0;

  let strafeY = touch.strafeY;
  if (keys.has('KeyR')) strafeY += 1.0;
  if (keys.has('KeyV')) strafeY -= 1.0;

  let firingPrimary = touch.fire || keys.has('Space');
  let firingMissile = touch.missile || keys.has('KeyX');
  let droppingFlare = touch.flare || keys.has('KeyF');
  let boosting = touch.boost || keys.has('ShiftLeft') || keys.has('ShiftRight');

  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const pad of pads) {
    if (!pad || !pad.connected) continue;
    const dz = (v) => Math.abs(v) < 0.14 ? 0 : v;
    strafeX += dz(pad.axes[0] || 0);
    thrust -= dz(pad.axes[1] || 0);
    yaw += dz(pad.axes[2] || 0);
    pitch += dz(pad.axes[3] || 0);
    if (pad.buttons[4]?.pressed) roll -= 1.0;
    if (pad.buttons[5]?.pressed) roll += 1.0;
    if (pad.buttons[7]?.pressed) firingPrimary = true;
    if (pad.buttons[0]?.pressed) firingMissile = true;
    if (pad.buttons[1]?.pressed) droppingFlare = true;
    if (pad.buttons[6]?.pressed) boosting = true;
    break;
  }

  const out = {
    tiltPitch: Math.max(-1, Math.min(1, pitch)),
    tiltRoll: Math.max(-1, Math.min(1, tilt.roll)),
    tiltYaw: Math.max(-1, Math.min(1, yaw)),
    thrustForward: Math.max(-1, Math.min(1, thrust)),
    strafeX: Math.max(-1, Math.min(1, strafeX)),
    strafeY: Math.max(-1, Math.min(1, strafeY)),
    rollManual: Math.max(-1, Math.min(1, roll)),
    firingPrimary,
    firingMissile,
    droppingFlare,
    boosting,
  };
  pointerYaw *= 0.65;
  pointerPitch *= 0.65;
  return out;
}

const MODE_LABELS = ['1990 EGA 16', '1995 DOS VGA', 'HD REMASTER'];

function toggleRenderMode() {
  game.renderMode = (game.renderMode + 1) % 3;
  const label = MODE_LABELS[game.renderMode];
  document.getElementById('btn-mode').textContent = label;
  document.getElementById('btn-title-mode').textContent = label;
  document.getElementById('sel-mode').value = String(game.renderMode);
  game.showBanner(`GFX MODE // ${label}`, 1.5);
}

// UI Bindings
const titleOverlay = document.getElementById('title-overlay');
const endOverlay = document.getElementById('end-overlay');
const hudRoot = document.getElementById('hud-root');
const settingsDlg = document.getElementById('settings-dialog');

document.getElementById('btn-launch').addEventListener('click', () => {
  audio.ensureInit();
  enableDeviceMotion();
  game.startCampaign();
});
document.getElementById('btn-s1').addEventListener('click', () => {
  audio.ensureInit();
  enableDeviceMotion();
  game.startMine(1);
});
document.getElementById('btn-s2').addEventListener('click', () => {
  audio.ensureInit();
  enableDeviceMotion();
  game.startMine(2);
});
document.getElementById('btn-mode').addEventListener('click', toggleRenderMode);
document.getElementById('btn-title-mode').addEventListener('click', toggleRenderMode);
document.getElementById('btn-zero').addEventListener('click', () => { enableDeviceMotion(); calibrateTilt(); });
document.getElementById('btn-menu').addEventListener('click', () => settingsDlg.showModal());
document.getElementById('btn-title-cfg').addEventListener('click', () => settingsDlg.showModal());
document.getElementById('btn-close-dlg').addEventListener('click', () => settingsDlg.close());
document.getElementById('btn-retry').addEventListener('click', () => game.startCampaign());
document.getElementById('btn-home').addEventListener('click', () => game.setupAttract());

document.getElementById('sel-mode').addEventListener('change', (e) => {
  game.renderMode = Number(e.target.value);
  const label = MODE_LABELS[game.renderMode] || '1990 EGA 16';
  document.getElementById('btn-mode').textContent = label;
  document.getElementById('btn-title-mode').textContent = label;
});
document.getElementById('chk-crt').addEventListener('change', (e) => { game.crtScanlines = e.target.checked; });
document.getElementById('chk-level').addEventListener('change', (e) => { game.autoLevelHorizon = e.target.checked; });
document.getElementById('chk-inv').addEventListener('change', (e) => { game.invertPitch = e.target.checked; });
document.getElementById('chk-sfx').addEventListener('change', (e) => { audio.setEnabled(e.target.checked); });
document.getElementById('rng-sens').addEventListener('input', (e) => { game.sensitivity = Number(e.target.value); });
document.getElementById('btn-jump-wp').addEventListener('click', () => { game.startWipeout(); settingsDlg.close(); });
document.getElementById('btn-jump-s1').addEventListener('click', () => { game.startMine(1); settingsDlg.close(); });
document.getElementById('btn-jump-s2').addEventListener('click', () => { game.startMine(2); settingsDlg.close(); });

function drawRadar() {
  const w = radarCanvas.width, h = radarCanvas.height;
  const cx = w * 0.5, cy = h * 0.5;
  const accent = game.renderMode === 0 ? '#55ffff' : '#ffad29';
  radarCtx.fillStyle = '#04060a';
  radarCtx.fillRect(0, 0, w, h);
  radarCtx.strokeStyle = accent + '44';
  radarCtx.lineWidth = 1;
  radarCtx.beginPath();
  radarCtx.arc(cx, cy, 24, 0, Math.PI * 2);
  radarCtx.moveTo(cx, 0); radarCtx.lineTo(cx, h);
  radarCtx.moveTo(0, cy); radarCtx.lineTo(w, cy);
  radarCtx.stroke();

  radarCtx.fillStyle = '#ffffff';
  radarCtx.beginPath();
  radarCtx.moveTo(cx, cy - 4);
  radarCtx.lineTo(cx - 3, cy + 3);
  radarCtx.lineTo(cx + 3, cy + 3);
  radarCtx.closePath();
  radarCtx.fill();

  const fwd = game.forwardVec, right = game.rightVec;
  const plot = (pos, color, size) => {
    const dx = pos[0]-game.position[0], dy = pos[1]-game.position[1], dz = pos[2]-game.position[2];
    const rx = dx*right[0] + dy*right[1] + dz*right[2];
    const rf = dx*fwd[0] + dy*fwd[1] + dz*fwd[2];
    const bx = Math.max(3, Math.min(w - 3, cx + rx * 0.6));
    const by = Math.max(3, Math.min(h - 3, cy - rf * 0.6));
    radarCtx.fillStyle = color;
    radarCtx.fillRect(bx - size*0.5, by - size*0.5, size, size);
  };
  for (const e of game.enemies) if (e.active) plot(e.pos, e.kind === 'reactor' ? '#ff9922' : '#ff4444', e.kind === 'reactor' ? 5 : 3);
  for (const pk of game.pickups) if (!pk.collected) plot(pk.pos, '#33eeff', 3);
  if (game.reactorDestroyed) plot(game.mineLevel.exitPos, '#44ff55', 5);
}

function updateHUD() {
  const isTitle = game.stage === 'title';
  const isEnd = game.stage === 'victory' || game.stage === 'gameOver';
  titleOverlay.hidden = !isTitle;
  endOverlay.hidden = !isEnd;
  hudRoot.hidden = isTitle || isEnd;

  if (isEnd) {
    document.getElementById('end-title').textContent = game.stage === 'victory' ? 'MISSION ACCOMPLISHED' : 'SHIP DESTROYED';
    document.getElementById('end-stats').textContent =
      `SCORE: ${game.score}  •  BOTS: ${game.botsDestroyed}  •  HOSTAGES: ${game.hostagesRescued}/${game.totalHostages}`;
  }

  document.getElementById('hud-score').textContent = `SCORE ${String(game.score).padStart(6, '0')}`;
  const banner = document.getElementById('banner');
  if (game.banner && !isTitle && !isEnd) {
    banner.textContent = game.banner;
    banner.hidden = false;
    banner.classList.toggle('alert', game.reactorDestroyed);
  } else {
    banner.hidden = true;
  }

  document.getElementById('bar-shield').style.width = `${Math.max(0, game.shields)}%`;
  document.getElementById('val-shield').textContent = `${Math.round(game.shields)}`;
  document.getElementById('bar-energy').style.width = `${Math.max(0, game.energy)}%`;
  document.getElementById('val-energy').textContent = `${Math.round(game.energy)}`;
  const speed = (game.stage === 'wipeout') ? Math.round(game.trackSpeed * 4.8)
    : Math.round(Math.hypot(game.velocity[0], game.velocity[1], game.velocity[2]) * 6.5);
  document.getElementById('hud-weapons').textContent = `LASER L${game.laserLevel} • MSL x${game.missiles} • ${speed} KM/H`;

  const sub = document.getElementById('hud-mission');
  if (game.stage === 'wipeout') {
    const ahead = game.rivals.filter(r => r.trackT > game.trackT).length;
    sub.textContent = `AG RANK ${1 + ahead}/4 • ${Math.round(game.trackT * 100)}% PORTAL`;
  } else {
    sub.textContent = `HOSTAGES ${game.hostagesRescued}/${game.totalHostages} • BOTS ${game.botsDestroyed}`;
  }
  drawRadar();
}

// Frame loop paused cleanly when page hidden or canvas skipped (modern-web-guidance)
let running = true;
let lastTs = performance.now();
function frame(ts) {
  const dt = (ts - lastTs) / 1000;
  lastTs = ts;
  if (running) {
    game.step(dt, gatherInput());
    if (renderer) renderer.render(game);
    updateHUD();
  }
  requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => { running = !document.hidden; });
canvas.addEventListener('contentvisibilityautostatechange', (e) => { running = !e.skipped; });
requestAnimationFrame(frame);
