// Ringline Fuel Run — an original offline flight game.
// Thread 14 sky-rings over a river valley before the tank runs dry,
// then put the little red biplane down on the home runway.
// Keyboard + mouse, chase view, canvas only, no network, no assets.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width;
const H = canvas.height;
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = Number(params.get('seed') || 7);

// ---- tiny deterministic random, so screenshots and courses are stable
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- course layout -------------------------------------------------------
const RING_COUNT = 14;
const RING_RADIUS = 17;
const RUNWAY_Z = 350 + RING_COUNT * 430 + 520;

function buildCourse() {
  const rand = mulberry(SEED * 977 + 13);
  const rings = [];
  for (let i = 0; i < RING_COUNT; i++) {
    rings.push({
      z: 350 + i * 430,
      x: Math.round(Math.sin(i * 1.35) * 34 + (rand() - 0.5) * 16),
      y: Math.round(38 + Math.sin(i * 0.9 + 1) * 16 + rand() * 8),
      state: 'open', // open | hit | missed
    });
  }
  const props = [];
  for (let z = 120; z < RUNWAY_Z + 900; z += 90) {
    const side = rand() < 0.5 ? -1 : 1;
    props.push({ z: z + rand() * 50, x: side * (55 + rand() * 130),
                 kind: rand() < 0.72 ? 'tree' : 'house', s: 0.8 + rand() * 0.9 });
    if (rand() < 0.55) props.push({ z: z + 40, x: -side * (70 + rand() * 150),
                 kind: 'tree', s: 0.7 + rand() });
  }
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({ z: rand() * (RUNWAY_Z + 1200), x: (rand() - 0.5) * 520,
                  y: 95 + rand() * 70, s: 26 + rand() * 46 });
  }
  return { rings, props, clouds };
}

// ---- game state ----------------------------------------------------------
const game = {
  mode: 'title', // title | play | pause | end
  course: buildCourse(),
  x: 0, y: 42, z: 0, vx: 0, vy: 0,
  speed: 42, throttle: 0.55, bank: 0, pitch: 0,
  fuel: 100, score: 0, combo: 0, bestCombo: 0, ringsHit: 0,
  time: 0, message: '', messageT: 0, endReason: '', won: false,
  particles: [], shake: 0, muted: false,
  best: 0,
};
try { game.best = Number(localStorage.getItem('ringline-best') || 0); } catch { /* file:// */ }

function reset() {
  game.course = buildCourse();
  Object.assign(game, {
    mode: 'play', x: 0, y: 42, z: 0, vx: 0, vy: 0, speed: 42,
    throttle: 0.55, bank: 0, pitch: 0, fuel: 100, score: 0, combo: 0,
    bestCombo: 0, ringsHit: 0, time: 0, message: 'Thread the gold ring!',
    messageT: 2.4, endReason: '', won: false, particles: [], shake: 0,
  });
}

function finish(won, reason) {
  game.mode = 'end';
  game.won = won;
  game.endReason = reason;
  if (won) game.score += Math.round(game.fuel) * 10;
  if (game.score > game.best) {
    game.best = game.score;
    try { localStorage.setItem('ringline-best', String(game.best)); } catch { /* ignore */ }
  }
  beep(won ? 880 : 160, won ? 0.35 : 0.5, 'triangle');
}

// ---- input ---------------------------------------------------------------
const keys = new Set();
const mouse = { x: W / 2, y: H / 2, down: false, seen: false };
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  keys.add(e.key.toLowerCase());
  startAudio();
  if ((e.key === 'Enter' || e.key === ' ') && game.mode !== 'play' && game.mode !== 'pause') reset();
  if ((e.key === 'p' || e.key === 'P') && (game.mode === 'play' || game.mode === 'pause')) {
    game.mode = game.mode === 'play' ? 'pause' : 'play';
  }
  if ((e.key === 'r' || e.key === 'R') && game.mode !== 'title') reset();
  if (e.key === 'm' || e.key === 'M') game.muted = !game.muted;
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (W / r.width);
  mouse.y = (e.clientY - r.top) * (H / r.height);
  mouse.seen = true;
});
canvas.addEventListener('mousedown', () => {
  mouse.down = true; startAudio();
  if (game.mode === 'title' || game.mode === 'end') reset();
});
addEventListener('mouseup', () => { mouse.down = false; });

// ---- sound: engine hum + chimes, all synthesized -------------------------
let audio = null;
function startAudio() {
  if (audio || SHOT) return;
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ac.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 72;
    const sub = ac.createOscillator(); sub.type = 'square'; sub.frequency.value = 36;
    const filter = ac.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
    const gain = ac.createGain(); gain.gain.value = 0;
    osc.connect(filter); sub.connect(filter); filter.connect(gain); gain.connect(ac.destination);
    osc.start(); sub.start();
    audio = { ac, osc, sub, gain };
  } catch { audio = null; }
}
function beep(freq, dur, type = 'sine') {
  if (!audio || game.muted) return;
  const { ac } = audio;
  const o = ac.createOscillator(); const g = ac.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.12, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
  o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
}

// ---- simulation ----------------------------------------------------------
function nextRing() {
  return game.course.rings.find((r) => r.state === 'open') || null;
}

function step(dt) {
  if (game.mode !== 'play') return;
  game.time += dt;
  if (game.messageT > 0) game.messageT -= dt;

  // steering: keys give direct bank/pitch, mouse pulls toward the pointer
  let steerX = 0, steerY = 0;
  if (keys.has('arrowleft') || keys.has('a')) steerX -= 1;
  if (keys.has('arrowright') || keys.has('d')) steerX += 1;
  if (keys.has('arrowup') || keys.has('w')) steerY += 1;
  if (keys.has('arrowdown') || keys.has('s')) steerY -= 1;
  if (mouse.seen && steerX === 0 && steerY === 0) {
    steerX = Math.max(-1, Math.min(1, (mouse.x - W / 2) / 260));
    steerY = Math.max(-1, Math.min(1, (H * 0.44 - mouse.y) / 200));
  }
  const boost = keys.has('shift') || mouse.down;
  if (keys.has('=') || keys.has('+')) game.throttle = Math.min(1, game.throttle + dt * 0.5);
  if (keys.has('-') || keys.has('_')) game.throttle = Math.max(0.15, game.throttle - dt * 0.5);

  const targetSpeed = 26 + game.throttle * 46 + (boost ? 16 : 0);
  game.speed += (targetSpeed - game.speed) * Math.min(1, dt * 1.6);
  game.bank += (steerX * 0.85 - game.bank) * Math.min(1, dt * 5);
  game.pitch += (steerY - game.pitch) * Math.min(1, dt * 4);
  game.vx = game.bank * game.speed * 0.62;
  game.vy = game.pitch * 17 - Math.max(0, 34 - game.speed) * 0.12; // slow = sink
  const prevZ = game.z;
  game.x = Math.max(-95, Math.min(95, game.x + game.vx * dt));
  game.y += game.vy * dt;
  game.z += game.speed * dt;

  // fuel is the clock: cruising sips, boosting gulps
  game.fuel -= dt * (0.85 + game.throttle * 0.75 + (boost ? 1.5 : 0));
  if (game.fuel <= 0) { game.fuel = 0; finish(false, 'Out of fuel — the valley wins this time.'); return; }
  if (game.y <= 3) { game.shake = 14; finish(false, 'You clipped the valley floor.'); return; }
  game.y = Math.min(105, game.y);

  // rings: judged as the plane crosses each ring's plane
  for (const ring of game.course.rings) {
    if (ring.state !== 'open' || prevZ >= ring.z || game.z < ring.z) continue;
    const d = Math.hypot(game.x - ring.x, game.y - ring.y);
    if (d <= RING_RADIUS) {
      ring.state = 'hit';
      game.ringsHit += 1;
      game.combo += 1;
      game.bestCombo = Math.max(game.bestCombo, game.combo);
      const centre = Math.round((1 - d / RING_RADIUS) * 60);
      game.score += 100 + centre + (game.combo - 1) * 25;
      game.fuel = Math.min(100, game.fuel + 13);
      game.message = d < 5 ? `Dead centre! +${100 + centre} · fuel +13` : `Ring ${game.ringsHit}/${RING_COUNT} · fuel +13`;
      game.messageT = 1.8;
      burst(ring.x, ring.y, ring.z, '#ffd34d');
      beep(660 + game.combo * 60, 0.18);
    } else {
      ring.state = 'missed';
      game.combo = 0;
      game.message = 'Missed — no fuel from that one.';
      game.messageT = 1.6;
      beep(220, 0.2, 'square');
    }
  }

  // home runway: low, centred, and slow enough to call it a landing
  if (prevZ < RUNWAY_Z && game.z >= RUNWAY_Z) {
    if (game.y < 16 && Math.abs(game.x) < 20) {
      finish(true, 'Touchdown! The fuel run is complete.');
    } else if (game.y < 16) {
      finish(false, 'You landed in the river, not on the runway.');
    } else {
      game.message = 'Too high — go around and descend!';
      game.messageT = 2.2;
    }
  }
  if (game.z > RUNWAY_Z + 1400) { finish(false, 'You overshot the valley and glided home empty.'); return; }

  // exhaust puffs + sparkle particles
  if (Math.random() < 0.7) {
    game.particles.push({ x: game.x, y: game.y - 1, z: game.z - 4, life: 0.7,
                          vx: 0, vy: -1.5, vz: -6, colour: 'rgba(255,255,255,0.5)', r: 1.6 });
  }
  for (const p of game.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 30);

  if (audio) {
    const on = !game.muted;
    audio.gain.gain.value = on ? 0.028 + game.throttle * 0.03 : 0;
    audio.osc.frequency.value = 58 + game.speed * 0.9;
    audio.sub.frequency.value = 29 + game.speed * 0.45;
  }
}

function burst(x, y, z, colour) {
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    game.particles.push({ x, y, z, life: 0.9, vx: Math.cos(a) * 13,
                          vy: Math.sin(a) * 13, vz: 0, colour, r: 1.4 });
  }
}

// ---- rendering -----------------------------------------------------------
const FOCAL = 540;
function project(wx, wy, wz) {
  const dz = wz - game.z;
  if (dz < 4) return null;
  const camX = game.x * 0.58;
  const camY = game.y + 7;
  const horizon = H * 0.46 + game.pitch * 26;
  const scale = FOCAL / dz;
  return { x: W / 2 + (wx - camX) * scale, y: horizon - (wy - camY) * scale, scale, dz };
}

function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  g.addColorStop(0, '#2e6ea8'); g.addColorStop(0.55, '#7db8dd'); g.addColorStop(1, '#d9edf6');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sun with a soft halo, upper right
  const sun = ctx.createRadialGradient(W * 0.82, 104, 8, W * 0.82, 104, 150);
  sun.addColorStop(0, 'rgba(255,244,190,0.95)');
  sun.addColorStop(0.25, 'rgba(255,230,150,0.55)');
  sun.addColorStop(1, 'rgba(255,230,150,0)');
  ctx.fillStyle = sun; ctx.fillRect(W * 0.82 - 160, -60, 320, 320);
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(W * 0.82, 104, 34, 0, Math.PI * 2); ctx.fill();
}

function drawMountains() {
  // two parallax ridges; the offset scrolls slowly with distance flown
  const horizon = H * 0.46 + game.pitch * 26;
  const layers = [
    { base: horizon + 6, amp: 118, colour: '#5d84a6', snow: '#e8f2f8', scroll: 0.012, seed: 3 },
    { base: horizon + 26, amp: 82, colour: '#3f6b57', snow: null, scroll: 0.03, seed: 11 },
  ];
  for (const L of layers) {
    const rand = mulberry(L.seed);
    const peaks = [];
    for (let i = 0; i <= 16; i++) peaks.push(0.35 + rand() * 0.85);
    const off = (game.z * L.scroll) % (W / 8);
    ctx.fillStyle = L.colour;
    ctx.beginPath(); ctx.moveTo(-off, L.base);
    for (let i = 0; i <= 16; i++) {
      const px = (i / 16) * W * 1.25 - off;
      ctx.lineTo(px, L.base - peaks[i] * L.amp);
      ctx.lineTo(px + W / 25, L.base - peaks[i] * L.amp * 0.45);
    }
    ctx.lineTo(W + 40, L.base); ctx.closePath(); ctx.fill();
    if (L.snow) {
      ctx.fillStyle = L.snow;
      for (let i = 0; i <= 16; i++) {
        if (peaks[i] < 0.95) continue;
        const px = (i / 16) * W * 1.25 - off;
        const py = L.base - peaks[i] * L.amp;
        ctx.beginPath();
        ctx.moveTo(px - 15, py + 22); ctx.lineTo(px, py); ctx.lineTo(px + 15, py + 22);
        ctx.lineTo(px + 5, py + 15); ctx.lineTo(px, py + 21); ctx.lineTo(px - 6, py + 14);
        ctx.closePath(); ctx.fill();
      }
    }
  }
}

function drawGround() {
  const band = 60;
  const startBand = Math.floor(game.z / band);
  for (let i = 26; i >= 0; i--) {
    const z0 = (startBand + i) * band;
    const z1 = z0 + band;
    const a = project(-1100, 0, Math.max(z0, game.z + 4));
    const b = project(1100, 0, Math.max(z0, game.z + 4));
    const c = project(1100, 0, z1);
    const d = project(-1100, 0, z1);
    if (!a || !b || !c || !d) continue;
    const t = i / 26;
    ctx.fillStyle = (startBand + i) % 2 === 0
      ? `rgb(${86 + t * 60},${140 + t * 45},${74 + t * 55})`
      : `rgb(${104 + t * 55},${158 + t * 40},${82 + t * 50})`;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
    ctx.closePath(); ctx.fill();
    // the river snakes down the valley floor
    const riverX = (z) => Math.sin(z * 0.0016) * 46 - 58;
    const r0 = project(riverX(z0) - 13, 0, Math.max(z0, game.z + 4));
    const r1 = project(riverX(z0) + 13, 0, Math.max(z0, game.z + 4));
    const r2 = project(riverX(z1) + 13, 0, z1);
    const r3 = project(riverX(z1) - 13, 0, z1);
    if (r0 && r1 && r2 && r3) {
      ctx.fillStyle = `rgba(64,138,196,${0.95 - t * 0.35})`;
      ctx.beginPath();
      ctx.moveTo(r0.x, r0.y); ctx.lineTo(r1.x, r1.y); ctx.lineTo(r2.x, r2.y); ctx.lineTo(r3.x, r3.y);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawRunway() {
  const near = project(-15, 0, RUNWAY_Z - 260);
  const far = project(15, 0, RUNWAY_Z + 320);
  const nearR = project(15, 0, RUNWAY_Z - 260);
  const farL = project(-15, 0, RUNWAY_Z + 320);
  if (!near || !far || !nearR || !farL || near.dz > 2600) return;
  ctx.fillStyle = '#4a4f55';
  ctx.beginPath();
  ctx.moveTo(near.x, near.y); ctx.lineTo(nearR.x, nearR.y);
  ctx.lineTo(far.x, far.y); ctx.lineTo(farL.x, farL.y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = Math.max(1, near.scale * 0.7);
  ctx.setLineDash([Math.max(4, near.scale * 6), Math.max(4, near.scale * 5)]);
  const c0 = project(0, 0, RUNWAY_Z - 240);
  const c1 = project(0, 0, RUNWAY_Z + 300);
  if (c0 && c1) { ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.stroke(); }
  ctx.setLineDash([]);
  // threshold stripes
  ctx.fillStyle = '#f4f6f8';
  for (let i = -2; i <= 2; i++) {
    const p = project(i * 5.4, 0, RUNWAY_Z - 238);
    if (p) ctx.fillRect(p.x - p.scale * 1.4, p.y - p.scale * 2.2, p.scale * 2.8, p.scale * 2.2);
  }
}

function drawProps() {
  const visible = game.course.props
    .filter((p) => p.z > game.z + 6 && p.z < game.z + 1500)
    .sort((a, b) => b.z - a.z);
  for (const p of visible) {
    const base = project(p.x, 0, p.z);
    if (!base) continue;
    const s = base.scale * p.s;
    if (p.kind === 'tree') {
      ctx.fillStyle = '#6b4a2f';
      ctx.fillRect(base.x - s * 0.5, base.y - s * 4, s, s * 4);
      ctx.fillStyle = '#2e6b3e';
      for (let i = 0; i < 3; i++) {
        const wdt = s * (5.2 - i * 1.3);
        const yTop = base.y - s * (11 + i * 3.4);
        ctx.beginPath();
        ctx.moveTo(base.x - wdt / 2, yTop + s * 5);
        ctx.lineTo(base.x, yTop);
        ctx.lineTo(base.x + wdt / 2, yTop + s * 5);
        ctx.closePath(); ctx.fill();
      }
    } else {
      ctx.fillStyle = '#e8ddc8';
      ctx.fillRect(base.x - s * 4, base.y - s * 5, s * 8, s * 5);
      ctx.fillStyle = '#a34a3a';
      ctx.beginPath();
      ctx.moveTo(base.x - s * 4.8, base.y - s * 5);
      ctx.lineTo(base.x, base.y - s * 8.6);
      ctx.lineTo(base.x + s * 4.8, base.y - s * 5);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd98a';
      ctx.fillRect(base.x - s * 2.4, base.y - s * 3.6, s * 1.6, s * 1.8);
      ctx.fillRect(base.x + s * 1, base.y - s * 3.6, s * 1.6, s * 1.8);
    }
  }
  for (const cloud of game.course.clouds) {
    if (cloud.z < game.z + 20 || cloud.z > game.z + 2400) continue;
    const p = project(cloud.x, cloud.y, cloud.z);
    if (!p) continue;
    const r = cloud.s * p.scale * 0.34;
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    for (const [dx, dy, rr] of [[0, 0, 1], [-0.8, 0.18, 0.7], [0.85, 0.15, 0.75], [0.1, -0.35, 0.65]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + dx * r, p.y + dy * r * 0.5, r * rr, r * rr * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRings() {
  const next = nextRing();
  const rings = [...game.course.rings].sort((a, b) => b.z - a.z);
  for (const ring of rings) {
    if (ring.z < game.z + 6 || ring.z > game.z + 2400) continue;
    const p = project(ring.x, ring.y, ring.z);
    if (!p) continue;
    const r = RING_RADIUS * p.scale;
    const isNext = ring === next;
    if (isNext) {
      const glow = ctx.createRadialGradient(p.x, p.y, r * 0.6, p.x, p.y, r * 1.7);
      glow.addColorStop(0, 'rgba(255,211,77,0)');
      glow.addColorStop(0.75, 'rgba(255,211,77,0.28)');
      glow.addColorStop(1, 'rgba(255,211,77,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 1.7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = ring.state === 'hit' ? 'rgba(120,220,140,0.75)'
      : ring.state === 'missed' ? 'rgba(160,160,160,0.5)'
      : isNext ? '#ffd34d' : 'rgba(255,150,60,0.9)';
    ctx.lineWidth = Math.max(2, r * 0.09);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1, r * 0.03);
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.92, 0, Math.PI * 2); ctx.stroke();
    // pennant flags on the next ring so it reads at a distance
    if (isNext && r > 26) {
      ctx.fillStyle = '#e2483d';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + game.time * 0.6;
        const fx = p.x + Math.cos(a) * r;
        const fy = p.y + Math.sin(a) * r;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + Math.cos(a + 0.5) * r * 0.16, fy + Math.sin(a + 0.5) * r * 0.16);
        ctx.lineTo(fx + Math.cos(a) * r * 0.2, fy + Math.sin(a) * r * 0.2);
        ctx.closePath(); ctx.fill();
      }
    }
  }
}

function drawParticles() {
  for (const p of game.particles) {
    const s = project(p.x, p.y, Math.max(p.z, game.z + 5));
    if (!s) continue;
    ctx.globalAlpha = Math.min(1, p.life * 1.6);
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(1.5, p.r * s.scale), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPlane() {
  const bob = Math.sin(game.time * 2.1) * 3;
  const cx = W / 2 + game.bank * 26;
  const cy = H * 0.66 + bob - game.pitch * 14;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(game.bank * 0.55);
  // soft shadow of the wings on the airframe glow
  ctx.fillStyle = 'rgba(20,40,60,0.18)';
  ctx.beginPath(); ctx.ellipse(0, 46, 150, 16, 0, 0, Math.PI * 2); ctx.fill();
  // lower wing
  const wing = (y, half, colour, stripe) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(-half, y); ctx.lineTo(-half + 26, y - 13);
    ctx.lineTo(half - 26, y - 13); ctx.lineTo(half, y);
    ctx.lineTo(half - 30, y + 9); ctx.lineTo(-half + 30, y + 9);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = stripe;
    ctx.fillRect(-half + 18, y - 8, 34, 13);
    ctx.fillRect(half - 52, y - 8, 34, 13);
  };
  wing(26, 168, '#c23b31', '#f3e3c2');
  // struts
  ctx.strokeStyle = '#7a2a22'; ctx.lineWidth = 4;
  for (const sx of [-92, -46, 46, 92]) {
    ctx.beginPath(); ctx.moveTo(sx, 20); ctx.lineTo(sx * 0.92, -34); ctx.stroke();
  }
  // fuselage (rear view): tapered body, tail fin, stabiliser
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, '#8e2a21'); body.addColorStop(0.5, '#d9503f'); body.addColorStop(1, '#8e2a21');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-30, 44); ctx.quadraticCurveTo(-38, -6, -17, -30);
  ctx.lineTo(17, -30); ctx.quadraticCurveTo(38, -6, 30, 44);
  ctx.quadraticCurveTo(0, 56, -30, 44);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f3e3c2';
  ctx.beginPath(); // tail fin
  ctx.moveTo(-7, 18); ctx.lineTo(0, -34); ctx.lineTo(9, 18); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c23b31';
  ctx.beginPath(); // horizontal stabiliser
  ctx.moveTo(-74, 42); ctx.lineTo(74, 42); ctx.lineTo(58, 54); ctx.lineTo(-58, 54);
  ctx.closePath(); ctx.fill();
  // cockpit canopy with the pilot's helmet
  ctx.fillStyle = '#20303e';
  ctx.beginPath(); ctx.ellipse(0, -16, 17, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f0c297';
  ctx.beginPath(); ctx.arc(0, -18, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5a3d24';
  ctx.beginPath(); ctx.arc(0, -21, 9.5, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(180,225,245,0.55)';
  ctx.beginPath(); ctx.ellipse(-5, -22, 8, 5, -0.5, 0, Math.PI * 2); ctx.fill();
  // upper wing on top of everything
  wing(-40, 182, '#d9503f', '#f3e3c2');
  // landing gear
  ctx.strokeStyle = '#333'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-20, 44); ctx.lineTo(-34, 66); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(20, 44); ctx.lineTo(34, 66); ctx.stroke();
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.ellipse(-37, 70, 9, 12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(37, 70, 9, 12, 0, 0, Math.PI * 2); ctx.fill();
  // propeller blur disc at the nose (seen edge-on from behind)
  ctx.fillStyle = 'rgba(240,240,240,0.16)';
  ctx.beginPath(); ctx.ellipse(0, -2, 118, 60, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(10,26,40,0.72)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.stroke();
}

function drawHUD() {
  const altFt = Math.round(game.y * 32);
  const spdKt = Math.round(game.speed * 1.94);
  const hdg = Math.round(((game.bank * 38) % 360 + 360) % 360);
  panel(18, 16, 330, 74);
  ctx.fillStyle = '#9fd0ee'; ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('ALTITUDE', 36, 40); ctx.fillText('SPEED', 150, 40); ctx.fillText('HEADING', 252, 40);
  ctx.fillStyle = '#fff'; ctx.font = '700 30px system-ui, sans-serif';
  ctx.fillText(`${altFt} ft`, 34, 74);
  ctx.fillText(`${spdKt} kt`, 148, 74);
  ctx.fillText(`${String(hdg).padStart(3, '0')}°`, 250, 74);

  panel(W - 348, 16, 330, 74);
  ctx.fillStyle = '#9fd0ee'; ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('SCORE', W - 330, 40); ctx.fillText('RINGS', W - 216, 40); ctx.fillText('TIME', W - 116, 40);
  ctx.fillStyle = '#fff'; ctx.font = '700 30px system-ui, sans-serif';
  ctx.fillText(String(game.score), W - 332, 74);
  ctx.fillText(`${game.ringsHit}/${RING_COUNT}`, W - 218, 74);
  const mm = String(Math.floor(game.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(game.time % 60)).padStart(2, '0');
  ctx.fillText(`${mm}:${ss}`, W - 118, 74);

  // fuel gauge: the heart of the game
  panel(W / 2 - 190, 16, 380, 74);
  ctx.fillStyle = '#9fd0ee'; ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('FUEL — rings refill the tank', W / 2 - 172, 40);
  const fw = 344;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(W / 2 - 172, 50, fw, 22, 6); ctx.fill();
  const frac = Math.max(0, game.fuel / 100);
  ctx.fillStyle = frac > 0.35 ? '#57c46a' : frac > 0.18 ? '#f2b33d' : '#e2483d';
  if (frac > 0.01) {
    ctx.beginPath(); ctx.roundRect(W / 2 - 172, 50, fw * frac, 22, 6); ctx.fill();
  }
  ctx.fillStyle = '#fff'; ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillText(`${Math.ceil(game.fuel)}%`, W / 2 - 18, 67);

  // compass strip
  panel(W / 2 - 150, 100, 300, 30);
  ctx.font = '600 14px system-ui, sans-serif'; ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const heading = ((hdg + d) % 360 + 360) % 360;
    const label = heading === 0 ? 'N' : heading === 90 ? 'E' : heading === 180 ? 'S'
      : heading === 270 ? 'W' : String(Math.round(heading / 10));
    ctx.fillStyle = d === 0 ? '#ffd34d' : 'rgba(255,255,255,0.75)';
    ctx.fillText(label, W / 2 + d * 2.3, 121);
  }
  ctx.textAlign = 'left';

  // arrow to the next ring (or the runway once rings are done)
  const target = nextRing() || { x: 0, y: 10, z: RUNWAY_Z };
  const tp = project(target.x, target.y, Math.max(target.z, game.z + 30));
  if (tp && game.mode === 'play') {
    const ax = Math.max(70, Math.min(W - 70, tp.x));
    const ay = Math.max(170, Math.min(H - 190, tp.y));
    const ang = Math.atan2(tp.y - H * 0.55, tp.x - W / 2);
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(ang);
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-12, -11); ctx.lineTo(-6, 0); ctx.lineTo(-12, 11);
    ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '600 15px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`${Math.max(0, Math.round(target.z - game.z))} m`, ax, ay + 34);
    ctx.textAlign = 'left';
  }

  if (game.combo >= 2 && game.mode === 'play') {
    ctx.fillStyle = '#ffd34d'; ctx.font = '800 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`COMBO ×${game.combo}`, W / 2, 168);
    ctx.textAlign = 'left';
  }
  if (game.messageT > 0 && game.mode === 'play') {
    ctx.font = '700 30px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,26,40,0.55)';
    const tw = ctx.measureText(game.message).width;
    ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2 - 22, 186, tw + 44, 48, 12); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(game.message, W / 2, 220);
    ctx.textAlign = 'left';
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '500 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('Arrows / WASD or mouse to steer · Shift or hold mouse = boost · +/− throttle · P pause · R restart · M mute',
               W / 2, H - 18);
  ctx.textAlign = 'left';
}

function drawOverlay() {
  if (game.mode === 'play') return;
  ctx.fillStyle = 'rgba(8,22,36,0.45)';
  ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 360, 128, 720, game.mode === 'end' ? 430 : 400);
  ctx.textAlign = 'center';
  if (game.mode === 'title') {
    ctx.fillStyle = '#ffd34d'; ctx.font = '800 64px system-ui, sans-serif';
    ctx.fillText('RINGLINE FUEL RUN', W / 2, 216);
    ctx.fillStyle = '#fff'; ctx.font = '500 22px system-ui, sans-serif';
    ctx.fillText('Thread 14 gold rings over the river valley. Every ring', W / 2, 268);
    ctx.fillText('pours fuel back into the tank — miss too many and you glide.', W / 2, 300);
    ctx.fillText('Finish low and centred over the home runway to land.', W / 2, 332);
    ctx.font = '600 20px system-ui, sans-serif'; ctx.fillStyle = '#9fd0ee';
    ctx.fillText('Steer: arrows / WASD / mouse    Boost: Shift (burns fuel!)', W / 2, 384);
    ctx.fillText('Throttle: + / −    Pause: P    Restart: R    Mute: M', W / 2, 416);
    ctx.fillStyle = '#57c46a'; ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillText('Press Enter or click to take off', W / 2, 478);
    if (game.best > 0) {
      ctx.fillStyle = '#ffd34d'; ctx.font = '600 20px system-ui, sans-serif';
      ctx.fillText(`Best score: ${game.best}`, W / 2, 512);
    }
  } else if (game.mode === 'pause') {
    ctx.fillStyle = '#fff'; ctx.font = '800 54px system-ui, sans-serif';
    ctx.fillText('PAUSED', W / 2, 300);
    ctx.font = '500 22px system-ui, sans-serif';
    ctx.fillText('Press P to keep flying', W / 2, 348);
  } else {
    ctx.fillStyle = game.won ? '#57c46a' : '#e2483d';
    ctx.font = '800 58px system-ui, sans-serif';
    ctx.fillText(game.won ? 'LANDED!' : 'FLIGHT OVER', W / 2, 212);
    ctx.fillStyle = '#fff'; ctx.font = '500 23px system-ui, sans-serif';
    ctx.fillText(game.endReason, W / 2, 258);
    ctx.font = '600 24px system-ui, sans-serif';
    ctx.fillText(`Score ${game.score}   ·   Rings ${game.ringsHit}/${RING_COUNT}   ·   Best combo ×${game.bestCombo}`, W / 2, 322);
    ctx.fillText(`Fuel left ${Math.ceil(game.fuel)}%   ·   Time ${game.time.toFixed(1)}s   ·   Best ${game.best}`, W / 2, 362);
    const grade = game.won && game.ringsHit >= 12 ? 'S — valley ace'
      : game.won ? 'A — safe home' : game.ringsHit >= 9 ? 'B — nearly there'
      : game.ringsHit >= 5 ? 'C — keep practising' : 'D — the rings win today';
    ctx.fillStyle = '#ffd34d'; ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillText(grade, W / 2, 424);
    ctx.fillStyle = '#57c46a'; ctx.font = '800 28px system-ui, sans-serif';
    ctx.fillText('Press Enter or click to fly again', W / 2, 492);
  }
  ctx.textAlign = 'left';
}

function draw() {
  ctx.save();
  if (game.shake > 0) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
  }
  drawSky();
  drawMountains();
  drawGround();
  drawRunway();
  drawProps();
  drawRings();
  drawParticles();
  drawPlane();
  ctx.restore();
  drawHUD();
  drawOverlay();
}

// ---- screenshot poses: deterministic states for the dossier --------------
function pose(name) {
  reset();
  if (name === 'start') {
    game.mode = 'title';
    game.z = 60; game.y = 44; game.time = 3;
  } else if (name === 'play') {
    const ring = game.course.rings[2];
    game.z = ring.z - 330; game.x = ring.x - 14; game.y = ring.y + 4;
    game.bank = 0.42; game.speed = 58; game.fuel = 71; game.score = 385;
    game.ringsHit = 2; game.combo = 2; game.time = 24.5;
    game.course.rings[0].state = 'hit'; game.course.rings[1].state = 'hit';
    game.message = 'Ring 2/14 · fuel +13'; game.messageT = 1.5;
  } else if (name === 'ring') {
    const ring = game.course.rings[6];
    game.z = ring.z - 150; game.x = ring.x + 3; game.y = ring.y - 2;
    game.bank = -0.3; game.speed = 64; game.fuel = 54; game.score = 1240;
    game.ringsHit = 6; game.combo = 4; game.time = 61.2;
    for (let i = 0; i < 6; i++) game.course.rings[i].state = 'hit';
    game.message = 'Dead centre! +158 · fuel +13'; game.messageT = 1.5;
  } else if (name === 'end') {
    game.z = RUNWAY_Z - 420; game.x = 2; game.y = 15; game.speed = 44;
    game.fuel = 23; game.score = 2315; game.ringsHit = 12; game.bestCombo = 7;
    game.time = 118.4;
    for (let i = 0; i < 12; i++) game.course.rings[i].state = 'hit';
    game.course.rings[12].state = 'missed'; game.course.rings[13].state = 'hit';
    finish(true, 'Touchdown! The fuel run is complete.');
    game.score = 2545; // pose the final tally including the fuel bonus
  }
  draw();
}

if (SHOT) {
  pose(SHOT);
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (game.mode === 'title') { game.time += dt; game.z += dt * 18; }
    step(dt);
    draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
