/* ═══════════════════════════════════════════════
   particles.js  —  Ultra Enhanced System
   ═══════════════════════════════════════════════ */
'use strict';
(function () {

  /* ── Particle Canvas ── */
  const canvas = document.getElementById('particleCanvas');
  const ctx = canvas.getContext('2d');
  let W, H, particles = [], mouse = { x: -9999, y: -9999 };
  let isDark = true;

  function resize() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; }

  class Particle {
    constructor() { this.reset(); }
    reset() {
      this.x = Math.random() * W; this.y = Math.random() * H;
      this.z = Math.random() * 1200;
      this.vx = (Math.random() - 0.5) * 0.5; this.vy = (Math.random() - 0.5) * 0.5;
      this.vz = -Math.random() * 2 - 0.3;
      this.r = Math.random() * 2.5 + 0.5;
      this.hue = Math.random() * 80 + 190;
      this.alpha = Math.random() * 0.5 + 0.1;
      this.pulse = Math.random() * Math.PI * 2;
      this.pulseSpeed = Math.random() * 0.025 + 0.005;
    }
    update() {
      this.pulse += this.pulseSpeed; this.z += this.vz;
      const dx = this.x - mouse.x, dy = this.y - mouse.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 150) { this.vx += dx * 0.0003; this.vy += dy * 0.0003; }
      this.vx *= 0.99; this.vy *= 0.99;
      this.x += this.vx; this.y += this.vy;
      if (this.z < 1 || this.x < -60 || this.x > W + 60 || this.y < -60 || this.y > H + 60) this.reset();
    }
    draw() {
      const scale = 1000 / (1000 + this.z);
      const px = this.x * scale + (W / 2) * (1 - scale);
      const py = this.y * scale + (H / 2) * (1 - scale);
      const pr = this.r * scale;
      const pa = this.alpha * (0.6 + 0.4 * Math.sin(this.pulse));
      const g = ctx.createRadialGradient(px, py, 0, px, py, pr * 3);
      g.addColorStop(0, `hsla(${this.hue},85%,72%,${pa})`);
      g.addColorStop(1, `hsla(${this.hue},85%,72%,0)`);
      ctx.beginPath(); ctx.arc(px, py, pr * 3, 0, Math.PI * 2);
      ctx.fillStyle = g; ctx.fill();
    }
  }

  function drawConnections() {
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const p1 = particles[i], p2 = particles[j];
        const dx = p1.x - p2.x, dy = p1.y - p2.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 110) {
          const a = (1 - dist / 110) * 0.12;
          ctx.strokeStyle = `rgba(99,179,237,${a})`;
          ctx.lineWidth = 0.6;
          ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        }
      }
    }
  }

  function loop() {
    ctx.clearRect(0, 0, W, H);
    drawConnections();
    particles.forEach(p => { p.update(); p.draw(); });
    requestAnimationFrame(loop);
  }

  window.addEventListener('resize', resize);
  window.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
  window.addEventListener('mouseleave', () => { mouse.x = -9999; mouse.y = -9999; });

  resize();
  particles = Array.from({ length: 90 }, () => new Particle());
  loop();

  /* ── Mouse Trail ── */
  const trail = document.getElementById('trailCanvas');
  const tCtx = trail.getContext('2d');
  trail.width = window.innerWidth; trail.height = window.innerHeight;
  window.addEventListener('resize', () => { trail.width = window.innerWidth; trail.height = window.innerHeight; });

  let trailPoints = [];
  window.addEventListener('mousemove', e => {
    trailPoints.push({ x: e.clientX, y: e.clientY, r: 6, alpha: 0.7, hue: (Date.now() / 10) % 360 });
  });

  (function trailLoop() {
    tCtx.clearRect(0, 0, trail.width, trail.height);
    trailPoints.forEach((p, i) => {
      p.r *= 0.93; p.alpha *= 0.88;
      const g = tCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
      g.addColorStop(0, `hsla(${p.hue},100%,70%,${p.alpha})`);
      g.addColorStop(1, `hsla(${p.hue},100%,70%,0)`);
      tCtx.beginPath(); tCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      tCtx.fillStyle = g; tCtx.fill();
    });
    trailPoints = trailPoints.filter(p => p.alpha > 0.02);
    requestAnimationFrame(trailLoop);
  })();

  /* ── Floating Coins ── */
  const coinsLayer = document.getElementById('coinsLayer');
  const SYMBOLS = ['₹', '$', '€', '£', '¥', '💎', '🪙', '💵', '💶', '💷'];
  for (let i = 0; i < 20; i++) {
    const el = document.createElement('div');
    el.className = 'coin';
    el.textContent = SYMBOLS[i % SYMBOLS.length];
    el.style.cssText = `left:${Math.random()*100}%;top:${Math.random()*100}%;font-size:${Math.random()*18+12}px;animation-duration:${Math.random()*10+7}s;animation-delay:${Math.random()*6}s;--rx:${(Math.random()-.5)*70}deg;--ry:${(Math.random()-.5)*70}deg;--tx:${(Math.random()-.5)*90}px;--ty:${(Math.random()-.5)*90}px;`;
    coinsLayer.appendChild(el);
  }

  /* ── Magnetic Buttons ── */
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.mag-btn').forEach(btn => {
      btn.addEventListener('mousemove', e => {
        const r = btn.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        btn.style.transform = `translate(${dx * 0.25}px, ${dy * 0.25}px)`;
      });
      btn.addEventListener('mouseleave', () => { btn.style.transform = ''; });
    });

    /* Ripple Effect */
    document.querySelectorAll('.ripple-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        const r = btn.getBoundingClientRect();
        const ripple = document.createElement('span');
        ripple.className = 'ripple-wave';
        ripple.style.left = `${e.clientX - r.left}px`;
        ripple.style.top  = `${e.clientY - r.top}px`;
        btn.appendChild(ripple);
        setTimeout(() => ripple.remove(), 700);
      });
    });
  });

})();
