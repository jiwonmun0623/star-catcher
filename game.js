// ===== 별빛 수집가 =====
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const $ = (id) => document.getElementById(id);
const rand = (a, b) => Math.random() * (b - a) + a;
const TAU = Math.PI * 2;

let W, H, DPR;
let nebula = document.createElement("canvas");

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = W * DPR;
  canvas.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  buildNebula();
}

// 성운 배경을 한 번만 그려 두고 재사용
function buildNebula() {
  nebula.width = W;
  nebula.height = H;
  const n = nebula.getContext("2d");
  const bg = n.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#120c35");
  bg.addColorStop(0.55, "#0a0824");
  bg.addColorStop(1, "#05040f");
  n.fillStyle = bg;
  n.fillRect(0, 0, W, H);
  const blobs = [
    [0.2, 0.25, 0.55, "rgba(140, 70, 220, 0.28)"],
    [0.85, 0.15, 0.45, "rgba(255, 110, 180, 0.18)"],
    [0.7, 0.7, 0.6, "rgba(60, 120, 255, 0.2)"],
    [0.1, 0.85, 0.4, "rgba(80, 220, 255, 0.12)"],
  ];
  n.globalCompositeOperation = "lighter";
  for (const [x, y, r, c] of blobs) {
    const R = Math.max(W, H) * r;
    const g = n.createRadialGradient(x * W, y * H, 0, x * W, y * H, R);
    g.addColorStop(0, c);
    g.addColorStop(1, "rgba(0,0,0,0)");
    n.fillStyle = g;
    n.fillRect(0, 0, W, H);
  }
}
window.addEventListener("resize", resize);
resize();

// ----- 상태 -----
let best = 0;
try { best = +localStorage.getItem("starCatcherBest") || 0; } catch (e) {}
$("best").textContent = best;

const keys = {};
let mouse = null;
let running = false;
let player, items = [], particles = [], rings = [], score, combo, comboTimer, lives, time, spawnTimer, shake, flash, lastT;
let globalT = 0;
let shooting = [];

const bgStars = Array.from({ length: 180 }, () => ({
  x: Math.random(), y: Math.random(),
  s: rand(0.5, 2.2), v: rand(0.01, 0.06),
  tw: rand(0, TAU), tws: rand(1, 4),
  c: ["#ffffff", "#cfd8ff", "#ffe9c4", "#ffd0ec"][Math.floor(rand(0, 4))],
}));

function reset() {
  player = { x: W / 2, y: H * 0.75, r: 15, vx: 0, vy: 0, shield: 0, inv: 0, dash: 0, dashCd: 0, trail: [] };
  items = [];
  particles = [];
  rings = [];
  score = 0; combo = 1; comboTimer = 0; lives = 3;
  time = 0; spawnTimer = 0; shake = 0; flash = 0;
  updateHUD();
}

function pop(id) {
  const el = $(id);
  el.classList.remove("pop");
  void el.offsetWidth;
  el.classList.add("pop");
}

function updateHUD() {
  $("score").textContent = score;
  $("combo").textContent = "x" + combo;
  $("lives").textContent = "♥".repeat(Math.max(0, lives)) + "♡".repeat(Math.max(0, 3 - lives));
}

// ----- 입력 -----
window.addEventListener("keydown", (e) => {
  keys[e.key.toLowerCase()] = true;
  if (e.code === "Space") { e.preventDefault(); if (running) tryDash(); }
  if (e.key === "Enter" && !running) start();
});
window.addEventListener("keyup", (e) => (keys[e.key.toLowerCase()] = false));
canvas.addEventListener("mousemove", (e) => (mouse = { x: e.clientX, y: e.clientY }));
canvas.addEventListener("mousedown", () => running && tryDash());
canvas.addEventListener("touchmove", (e) => {
  e.preventDefault();
  const t = e.touches[0];
  mouse = { x: t.clientX, y: t.clientY - 40 };
}, { passive: false });
canvas.addEventListener("touchstart", (e) => {
  if (e.touches.length > 1 && running) tryDash();
}, { passive: true });

function tryDash() {
  if (player.dashCd > 0) return;
  player.dash = 0.35;
  player.dashCd = 2.5;
  burst(player.x, player.y, "#c9d4ff", 22, 280);
  rings.push({ x: player.x, y: player.y, r: player.r, max: 90, life: 0.4, color: "180,200,255" });
}

// ----- 생성 -----
function spawn() {
  const level = 1 + time / 20;
  const roll = Math.random();
  let type;
  if (roll < 0.02 + 0.005 * Math.min(level, 4)) type = "shield";
  else if (roll < Math.min(0.55, 0.3 + level * 0.05)) type = "rock";
  else type = "star";

  const r = type === "rock" ? rand(14, 24 + level * 3) : type === "shield" ? 18 : rand(18, 24);
  const speed = rand(110, 170) * (0.8 + level * 0.2);
  const base = { type, r, rot: rand(0, TAU), vr: rand(-2.5, 2.5), ph: rand(0, TAU),
    pts: type === "rock" ? makeRock(r) : null,
    craters: type === "rock" ? makeCraters(r) : null };

  if (type === "rock" && level > 2 && Math.random() < 0.25) {
    const left = Math.random() < 0.5;
    items.push({ ...base, x: left ? -r : W + r, y: rand(0, H * 0.6),
      vx: (left ? 1 : -1) * speed, vy: speed * 0.4 });
    return;
  }
  items.push({ ...base, x: rand(r + 10, W - r - 10), y: -r - 10, vx: rand(-30, 30), vy: speed });
}

function makeRock(r) {
  const n = 10;
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU;
    const d = r * rand(0.78, 1.08);
    return [Math.cos(a) * d, Math.sin(a) * d];
  });
}
function makeCraters(r) {
  return Array.from({ length: 3 }, () => [rand(-r * 0.45, r * 0.45), rand(-r * 0.45, r * 0.45), rand(r * 0.12, r * 0.25)]);
}

function burst(x, y, color, n = 14, spd = 180) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), v = rand(spd * 0.3, spd);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.4, 0.9), max: 0.9, color, s: rand(1.5, 4) });
  }
}
function sparkle(x, y, color, n = 6) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), v = rand(40, 140);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.5, 1), max: 1, color, s: rand(4, 7), star: true, rot: rand(0, TAU) });
  }
}
function floatText(x, y, text, color, size = 20) {
  particles.push({ x, y, vx: 0, vy: -70, life: 1, max: 1, color, text, size });
}

// ----- 업데이트 -----
function update(dt) {
  time += dt;
  const p = player;

  const accel = 2600, maxV = p.dash > 0 ? 900 : 430;
  let ax = 0, ay = 0;
  if (keys["arrowleft"] || keys["a"]) ax -= 1;
  if (keys["arrowright"] || keys["d"]) ax += 1;
  if (keys["arrowup"] || keys["w"]) ay -= 1;
  if (keys["arrowdown"] || keys["s"]) ay += 1;

  if (ax || ay) {
    mouse = null;
    const len = Math.hypot(ax, ay);
    p.vx += (ax / len) * accel * dt;
    p.vy += (ay / len) * accel * dt;
  } else if (mouse) {
    const dx = mouse.x - p.x, dy = mouse.y - p.y;
    p.vx += dx * 84 * dt - p.vx * 8 * dt;
    p.vy += dy * 84 * dt - p.vy * 8 * dt;
  }
  p.vx *= Math.pow(0.002, dt);
  p.vy *= Math.pow(0.002, dt);
  const v = Math.hypot(p.vx, p.vy);
  if (v > maxV) { p.vx *= maxV / v; p.vy *= maxV / v; }
  p.x = Math.max(p.r, Math.min(W - p.r, p.x + p.vx * dt));
  p.y = Math.max(p.r, Math.min(H - p.r, p.y + p.vy * dt));

  p.trail.push({ x: p.x, y: p.y });
  if (p.trail.length > 18) p.trail.shift();

  p.inv = Math.max(0, p.inv - dt);
  p.dash = Math.max(0, p.dash - dt);
  p.dashCd = Math.max(0, p.dashCd - dt);
  $("dashFill").style.width = (100 * (1 - p.dashCd / 2.5)) + "%";

  if (combo > 1) {
    comboTimer -= dt;
    if (comboTimer <= 0) { combo = 1; updateHUD(); }
  }

  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawn();
    spawnTimer = Math.max(0.16, 0.7 - time * 0.008);
  }

  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    it.x += it.vx * dt;
    it.y += it.vy * dt;
    it.rot += it.vr * dt;

    // 별·보호막은 가까우면 끌려옴 (자석)
    if (it.type !== "rock") {
      const dx = p.x - it.x, dy = p.y - it.y, d = Math.hypot(dx, dy);
      if (d < 140 && d > 0) {
        const pull = 260 * (1 - d / 140) + 80;
        it.x += (dx / d) * pull * dt; it.y += (dy / d) * pull * dt;
      }
    }

    // 운석 불꼬리
    if (it.type === "rock" && Math.random() < 0.6) {
      const sp = Math.hypot(it.vx, it.vy);
      particles.push({ x: it.x + rand(-it.r, it.r) * 0.4, y: it.y + rand(-it.r, it.r) * 0.4,
        vx: -it.vx / sp * 40 + rand(-15, 15), vy: -it.vy / sp * 40 + rand(-15, 15),
        life: 0.45, max: 0.45, color: Math.random() < 0.5 ? "#ff8a4a" : "#ffcf6a", s: rand(2, 5), glow: true });
    }

    if (it.y > H + 60 || it.x < -80 || it.x > W + 80) {
      if (it.type === "star" && combo > 1) { combo = 1; updateHUD(); }
      items.splice(i, 1);
      continue;
    }

    const reach = it.type === "rock" ? it.r * 0.8 : it.r * 1.05;
    if (Math.hypot(p.x - it.x, p.y - it.y) >= p.r + reach) continue;

    if (it.type === "star") {
      const gain = 10 * combo;
      score += gain;
      combo = Math.min(combo + 1, 20);
      comboTimer = 2;
      burst(it.x, it.y, "#ffe27a", 14, 200);
      sparkle(it.x, it.y, "#fff4b0", 5);
      rings.push({ x: it.x, y: it.y, r: it.r, max: it.r * 3, life: 0.35, color: "255,226,122" });
      floatText(it.x, it.y - 10, "+" + gain, "#ffe27a", combo > 8 ? 26 : 20);
      items.splice(i, 1);
      pop("score"); pop("combo");
    } else if (it.type === "shield") {
      p.shield = 1;
      burst(it.x, it.y, "#7fd8ff", 20);
      rings.push({ x: it.x, y: it.y, r: it.r, max: 70, life: 0.45, color: "127,216,255" });
      floatText(it.x, it.y - 10, "보호막!", "#7fd8ff");
      items.splice(i, 1);
    } else {
      if (p.dash > 0 || p.inv > 0) {
        if (p.dash > 0) {
          score += 25;
          burst(it.x, it.y, "#ff9a6a", 24, 260);
          rings.push({ x: it.x, y: it.y, r: it.r, max: it.r * 3.5, life: 0.4, color: "255,150,100" });
          floatText(it.x, it.y, "파괴! +25", "#ffa07a");
          items.splice(i, 1);
          pop("score");
        }
        continue;
      }
      items.splice(i, 1);
      burst(it.x, it.y, "#ff6b6b", 30, 280);
      shake = 0.35;
      if (p.shield) {
        p.shield = 0;
        p.inv = 1;
        rings.push({ x: p.x, y: p.y, r: p.r, max: 100, life: 0.5, color: "127,216,255" });
        floatText(p.x, p.y - 24, "방어!", "#7fd8ff");
      } else {
        lives--;
        combo = 1;
        p.inv = 1.5;
        flash = 0.25;
        if (lives <= 0) { updateHUD(); gameOver(); return; }
      }
    }
    updateHUD();
  }

  for (let i = rings.length - 1; i >= 0; i--) {
    rings[i].life -= dt;
    if (rings[i].life <= 0) rings.splice(i, 1);
  }

  shake = Math.max(0, shake - dt);
  flash = Math.max(0, flash - dt);
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const q = particles[i];
    q.x += q.vx * dt; q.y += q.vy * dt;
    if (!q.text) { q.vx *= 0.94; q.vy *= 0.94; }
    if (q.star) q.rot += dt * 4;
    q.life -= dt;
    if (q.life <= 0) particles.splice(i, 1);
  }
}

// ----- 그리기 -----
function starPath(x, y, r, rot, inner = 0.45, n = 5) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n - Math.PI / 2;
    const d = i % 2 ? r * inner : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
}

function drawBackground(dt) {
  ctx.drawImage(nebula, 0, 0, W, H);

  const speed = running ? 1 + time / 30 : 0.4;
  for (const s of bgStars) {
    s.y += s.v * dt * speed;
    if (s.y > 1) { s.y = 0; s.x = Math.random(); }
    const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(globalT * s.tws + s.tw));
    ctx.globalAlpha = a * (0.4 + s.s / 3);
    ctx.fillStyle = s.c;
    ctx.beginPath();
    ctx.arc(s.x * W, s.y * H, s.s * 0.8, 0, TAU);
    ctx.fill();
    if (s.s > 1.9) { // 큰 별은 십자 반짝임
      ctx.globalAlpha = a * 0.5;
      ctx.fillRect(s.x * W - 4, s.y * H - 0.4, 8, 0.8);
      ctx.fillRect(s.x * W - 0.4, s.y * H - 4, 0.8, 8);
    }
  }
  ctx.globalAlpha = 1;

  // 별똥별
  if (Math.random() < dt * 0.25) {
    shooting.push({ x: rand(W * 0.2, W), y: rand(-20, H * 0.3), vx: -rand(500, 800), vy: rand(250, 400), life: 1 });
  }
  for (let i = shooting.length - 1; i >= 0; i--) {
    const s = shooting[i];
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt * 1.2;
    if (s.life <= 0) { shooting.splice(i, 1); continue; }
    const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 0.15, s.y - s.vy * 0.15);
    g.addColorStop(0, `rgba(255,255,255,${s.life})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.strokeStyle = g;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x - s.vx * 0.15, s.y - s.vy * 0.15);
    ctx.stroke();
  }
}

function drawStarItem(it) {
  const pulse = 1 + Math.sin(globalT * 5 + it.ph) * 0.08;
  const r = it.r * pulse;
  // 후광
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.4);
  halo.addColorStop(0, "rgba(255, 230, 140, 0.55)");
  halo.addColorStop(0.4, "rgba(255, 200, 90, 0.18)");
  halo.addColorStop(1, "rgba(255, 200, 90, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(0, 0, r * 2.4, 0, TAU); ctx.fill();
  // 빛줄기
  ctx.save();
  ctx.rotate(-it.rot * 0.5);
  ctx.globalAlpha = 0.35 + 0.25 * Math.sin(globalT * 6 + it.ph);
  ctx.fillStyle = "#fff6cf";
  starPath(0, 0, r * 2, 0, 0.06, 4);
  ctx.fill();
  ctx.restore();
  // 본체
  const g = ctx.createRadialGradient(-r * 0.2, -r * 0.25, 0, 0, 0, r);
  g.addColorStop(0, "#fffbe8");
  g.addColorStop(0.45, "#ffe27a");
  g.addColorStop(1, "#ffb53d");
  ctx.fillStyle = g;
  ctx.shadowColor = "#ffcf4a";
  ctx.shadowBlur = 20;
  starPath(0, 0, r, it.rot, 0.5);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.stroke();
  // 귀여운 얼굴
  ctx.save();
  ctx.rotate(it.rot);
  ctx.fillStyle = "#7a4a10";
  ctx.beginPath(); ctx.arc(-r * 0.18, -r * 0.02, r * 0.07, 0, TAU); ctx.arc(r * 0.18, -r * 0.02, r * 0.07, 0, TAU); ctx.fill();
  ctx.strokeStyle = "#7a4a10"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(0, r * 0.1, r * 0.12, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.fillStyle = "rgba(255,130,150,0.55)";
  ctx.beginPath(); ctx.arc(-r * 0.32, r * 0.12, r * 0.08, 0, TAU); ctx.arc(r * 0.32, r * 0.12, r * 0.08, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawShield(it) {
  const pulse = 1 + Math.sin(globalT * 4 + it.ph) * 0.1;
  const r = it.r * pulse;
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.2);
  halo.addColorStop(0, "rgba(127,216,255,0.45)");
  halo.addColorStop(1, "rgba(127,216,255,0)");
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(0, 0, r * 2.2, 0, TAU); ctx.fill();
  ctx.shadowColor = "#7fd8ff"; ctx.shadowBlur = 18;
  // 육각형 방패
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = it.rot * 0.3 + (i / 6) * TAU;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(127,216,255,0.3)";
  ctx.fill();
  ctx.strokeStyle = "#bdf0ff"; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffffff";
  ctx.font = "20px Jua, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("✚", 0, 1);
}

function drawRock(it) {
  const r = it.r;
  const halo = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.8);
  halo.addColorStop(0, "rgba(255,90,60,0.35)");
  halo.addColorStop(1, "rgba(255,90,60,0)");
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(0, 0, r * 1.8, 0, TAU); ctx.fill();

  ctx.rotate(it.rot);
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, 1, 0, 0, r * 1.1);
  g.addColorStop(0, "#ffb08a");
  g.addColorStop(0.5, "#c23b44");
  g.addColorStop(1, "#4a1020");
  ctx.fillStyle = g;
  ctx.beginPath();
  it.pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,180,140,0.5)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "rgba(60,10,20,0.45)";
  for (const [cx, cy, cr] of it.craters) {
    ctx.beginPath(); ctx.arc(cx, cy, cr, 0, TAU); ctx.fill();
  }
}

function drawPlayer() {
  const p = player;
  const dashing = p.dash > 0;
  const main = dashing ? "#c9d4ff" : "#ff8fcf";

  // 꼬리
  for (let i = 0; i < p.trail.length; i++) {
    const t = p.trail[i], k = i / p.trail.length;
    ctx.globalAlpha = k * 0.4;
    ctx.fillStyle = i % 2 ? main : "#a98bff";
    ctx.beginPath(); ctx.arc(t.x, t.y, p.r * k * 0.9, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (p.inv > 0 && Math.floor(time * 15) % 2) return;

  // 후광
  const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 3);
  halo.addColorStop(0, dashing ? "rgba(200,210,255,0.5)" : "rgba(255,140,200,0.45)");
  halo.addColorStop(1, "rgba(255,140,200,0)");
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 3, 0, TAU); ctx.fill();

  // 본체
  ctx.save();
  ctx.shadowColor = main; ctx.shadowBlur = 25;
  const g = ctx.createRadialGradient(p.x - 5, p.y - 5, 1, p.x, p.y, p.r);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.5, dashing ? "#dfe5ff" : "#ffc2e4");
  g.addColorStop(1, dashing ? "#8fa2ff" : "#ff5fae");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
  ctx.restore();

  // 공전하는 작은 별 두 개
  for (let k = 0; k < 2; k++) {
    const a = globalT * 3 + k * Math.PI;
    const ox = p.x + Math.cos(a) * (p.r + 10);
    const oy = p.y + Math.sin(a) * (p.r + 10) * 0.55;
    ctx.fillStyle = k ? "#fff4b0" : "#bfe9ff";
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8;
    starPath(ox, oy, 4, a, 0.45);
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  if (p.shield) {
    ctx.strokeStyle = `rgba(127,216,255,${0.6 + Math.sin(time * 8) * 0.3})`;
    ctx.lineWidth = 3;
    ctx.shadowColor = "#7fd8ff"; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 14, 0, TAU); ctx.stroke();
    ctx.shadowBlur = 0;
  }
}

function draw(dt) {
  ctx.save();
  if (shake > 0) ctx.translate(rand(-8, 8) * shake * 2, rand(-8, 8) * shake * 2);

  drawBackground(dt);

  if (player) {
    for (const it of items) {
      ctx.save();
      ctx.translate(it.x, it.y);
      if (it.type === "star") drawStarItem(it);
      else if (it.type === "shield") drawShield(it);
      else drawRock(it);
      ctx.restore();
    }

    for (const r of rings) {
      if (r.ml === undefined) r.ml = r.life + 0.017;
      const k = Math.min(1, Math.max(0, 1 - r.life / r.ml));
      const e = 1 - (1 - k) * (1 - k); // ease-out
      ctx.strokeStyle = `rgba(${r.color},${Math.max(0, 1 - k)})`;
      ctx.lineWidth = 3 * (1 - k) + 0.5;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r + (r.max - r.r) * e, 0, TAU); ctx.stroke();
    }

    drawPlayer();
  }

  // 파티클
  ctx.globalCompositeOperation = "lighter";
  for (const q of particles) {
    ctx.globalAlpha = Math.max(0, q.life / q.max);
    ctx.fillStyle = q.color;
    if (q.text) continue;
    if (q.star) { starPath(q.x, q.y, q.s, q.rot, 0.4); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(q.x, q.y, q.s * (q.glow ? q.life / q.max : 1), 0, TAU); ctx.fill(); }
  }
  ctx.globalCompositeOperation = "source-over";
  for (const q of particles) {
    if (!q.text) continue;
    ctx.globalAlpha = Math.max(0, q.life / q.max);
    ctx.font = `${q.size}px Jua, 'Malgun Gothic', sans-serif`;
    ctx.textAlign = "center";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(20,10,40,0.7)";
    ctx.strokeText(q.text, q.x, q.y);
    ctx.fillStyle = q.color;
    ctx.fillText(q.text, q.x, q.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  if (flash > 0) {
    ctx.fillStyle = `rgba(255,60,90,${flash * 0.8})`;
    ctx.fillRect(0, 0, W, H);
  }
}

// ----- 루프 -----
function loop(t) {
  const dt = Math.min(0.033, (t - (lastT || t)) / 1000);
  lastT = t;
  globalT += dt;
  if (running) update(dt);
  updateParticles(dt);
  draw(dt);
  requestAnimationFrame(loop);
}

function start() {
  reset();
  mouse = null;
  $("overlay").classList.remove("show");
  running = true;
}

function gameOver() {
  running = false;
  let msg = `최종 점수 ${score}점`;
  if (score > best) {
    best = score;
    try { localStorage.setItem("starCatcherBest", best); } catch (e) {}
    $("best").textContent = best;
    msg += " · 🎉 신기록!";
  }
  $("result").textContent = msg;
  $("startBtn").textContent = "다시 하기";
  $("overlay").classList.add("show");
}

$("startBtn").addEventListener("click", start);
requestAnimationFrame(loop);
