/* ═══════════════════════════════════════════════════════════════
   chat.js — LoanBot AI v2.0 — Ultra Advanced Engine
   ═══════════════════════════════════════════════════════════════ */
'use strict';

/* ─── Web Audio Engine ──────────────────────────────────────── */
const SFX = (() => {
  let ctx = null, on = true;
  const get = () => ctx || (ctx = new (window.AudioContext || window.webkitAudioContext)());
  const tones = {
    send:    [[880,.08,'sine',.09]],
    receive: [[440,.07,'triangle',.13]],
    step:    [[528,.08,'sine',.18],[660,.06,'sine',.18]],
    success: [[523,.1,'sine',.12],[659,.1,'sine',.24],[784,.12,'sine',.38]],
    error:   [[220,.08,'sawtooth',.22]],
    chip:    [[660,.05,'sine',.07]],
    tick:    [[330,.03,'sine',.05]],
  };
  function play(id) {
    if (!on) return;
    try {
      const ac = get(); if (ac.state === 'suspended') ac.resume();
      (tones[id] || tones.receive).forEach(([f, v, t, d], i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.connect(g); g.connect(ac.destination);
        o.type = t; o.frequency.value = f;
        g.gain.setValueAtTime(v, ac.currentTime + i * 0.14);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + i * 0.14 + d);
        o.start(ac.currentTime + i * 0.14);
        o.stop(ac.currentTime + i * 0.14 + d);
      });
    } catch {}
  }
  return { play, toggle: () => { on = !on; return on; } };
})();

/* ─── Confetti ──────────────────────────────────────────────── */
const Confetti = (() => {
  const cv = document.getElementById('confettiCanvas');
  const cx = cv.getContext('2d');
  cv.width = innerWidth; cv.height = innerHeight;
  window.addEventListener('resize', () => { cv.width = innerWidth; cv.height = innerHeight; });
  const COLS = ['#63b3ed','#9f7aea','#68d391','#f6e05e','#fc8181','#f6ad55','#76e4f7','#fff'];
  let pieces = [], id = null;
  function burst(x = cv.width / 2, y = cv.height * 0.4, n = 160) {
    for (let i = 0; i < n; i++) pieces.push({
      x, y, vx:(Math.random()-.5)*16, vy:(Math.random()-.9)*14,
      r:Math.random()*7+3, color:COLS[i%COLS.length],
      rot:Math.random()*Math.PI*2, rotV:(Math.random()-.5)*.25,
      shape:Math.random()>.5?'rect':'circle', alpha:1, g:Math.random()*.35+.08,
    });
    if (!id) loop();
  }
  function loop() {
    cx.clearRect(0,0,cv.width,cv.height);
    pieces.forEach(p => {
      p.vy += p.g; p.x += p.vx; p.y += p.vy;
      p.rot += p.rotV; p.alpha -= .0075;
      cx.save(); cx.globalAlpha = Math.max(p.alpha,0);
      cx.translate(p.x,p.y); cx.rotate(p.rot); cx.fillStyle = p.color;
      p.shape==='rect' ? cx.fillRect(-p.r,-p.r/2,p.r*2,p.r)
        : (cx.beginPath(), cx.arc(0,0,p.r/2,0,Math.PI*2), cx.fill());
      cx.restore();
    });
    pieces = pieces.filter(p => p.alpha>0 && p.y<cv.height+80);
    id = pieces.length ? requestAnimationFrame(loop) : null;
    if (!id) cx.clearRect(0,0,cv.width,cv.height);
  }
  return { burst };
})();

/* ─── Toast ─────────────────────────────────────────────────── */
function toast(msg, type='info', dur=3200) {
  const c = document.getElementById('toastContainer');
  const icons = {info:'ℹ️',success:'✅',error:'❌',warning:'⚠️'};
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.innerHTML = `<span>${icons[type]||'ℹ️'}</span><span>${msg}</span>`;
  c.appendChild(el);
  setTimeout(() => { el.classList.add('out'); el.addEventListener('animationend',()=>el.remove()); }, dur);
}

/* ─── Helpers ───────────────────────────────────────────────── */
const fmt    = n => '₹' + Number(n).toLocaleString('en-IN');
const fmtL   = n => n>=1e7 ? `₹${(n/1e7).toFixed(2)} Cr` : n>=1e5 ? `₹${(n/1e5).toFixed(2)} L` : fmt(n);
const esc    = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const sleep  = ms => new Promise(r => setTimeout(r, ms));

/* Smart number parser: "5L" → 500000, "2cr" → 20000000, "50k" → 50000 */
function parseAmount(raw) {
  const s = raw.replace(/[₹,\s]/g,'').trim().toLowerCase();
  const m = s.match(/^(\d+(?:\.\d+)?)(cr|crore|crores|l|lakh|lakhs|k)?$/);
  if (!m) return NaN;
  const num = parseFloat(m[1]);
  const unit = m[2] || '';
  if (unit.startsWith('cr')) return num * 1e7;
  if (unit.startsWith('l')) return num * 1e5;
  if (unit === 'k') return num * 1e3;
  return num;
}

function isOffTopicArithmetic(raw) {
  const s = raw.trim().toLowerCase();
  return /^(?:what\s+is\s+|calculate\s+|solve\s+)?[0-9.\s+\-*/%^=]+\??$/.test(s) && /[+\-*/%^=]/.test(s);
}

function calcEMI(P, r, n) {
  if (r === 0) return P / n;
  const mr = r / 12 / 100;
  return P * mr * Math.pow(1+mr,n) / (Math.pow(1+mr,n)-1);
}

/* Animated counter */
function animCount(el, to, dur=900, pre='₹', suf='') {
  const from = parseFloat(el.textContent.replace(/[^0-9.]/g,'')) || 0;
  const start = performance.now();
  (function step(now) {
    const p = Math.min((now-start)/dur,1), e = p<.5?2*p*p:-1+(4-2*p)*p;
    el.textContent = pre + Math.round(from+(to-from)*e).toLocaleString('en-IN') + suf;
    if (p<1) requestAnimationFrame(step);
  })(performance.now());
}

/* Split-flap text update */
function splitFlap(el, text) {
  el.classList.add('flip');
  setTimeout(() => { el.textContent = text; el.classList.remove('flip'); }, 125);
}

/* ─── Financial Engine ──────────────────────────────────────── */
const EMPLOYMENT = {
  salaried:   { base:9.5,  label:'Salaried',       emoji:'🏢' },
  self:       { base:11.0, label:'Self-Employed',   emoji:'💼' },
  business:   { base:10.5, label:'Business Owner',  emoji:'🏭' },
  freelancer: { base:12.0, label:'Freelancer',      emoji:'🎨' },
  retired:    { base:10.0, label:'Retired',         emoji:'🧓' },
  govt:       { base:8.75, label:'Govt. Employee',  emoji:'🏛️' },
};

const CREDIT_BANDS = [
  { min:800, max:900, label:'Exceptional', adj:-1.0, color:'#68d391', tips:['You qualify for the best rates available.','Consider negotiating further below listed rates.'] },
  { min:750, max:799, label:'Excellent',   adj:-0.5, color:'#63b3ed', tips:['Try to reach 800+ for maximum benefits.','Low credit utilisation is key.'] },
  { min:700, max:749, label:'Good',        adj:0,    color:'#76e4f7', tips:['Pay all bills on time for 6 months to reach Excellent.','Avoid new credit applications.'] },
  { min:650, max:699, label:'Fair',        adj:1.5,  color:'#f6e05e', tips:['Reduce credit card balances below 30% of limit.','Dispute any errors in your CIBIL report.'] },
  { min:300, max:649, label:'Poor',        adj:3.0,  color:'#fc8181', tips:['Consider a secured loan to rebuild credit.','A co-applicant can improve your chances.','Pay all dues and wait 6–12 months before applying.'] },
];

const PURPOSES = {
  home:      { emoji:'🏠', label:'Home Loan',      mult:1.0, maxTenure:360 },
  car:       { emoji:'🚗', label:'Car Loan',        mult:0.9, maxTenure:84  },
  education: { emoji:'🎓', label:'Education Loan',  mult:0.95,maxTenure:120 },
  personal:  { emoji:'💼', label:'Personal Loan',   mult:0.8, maxTenure:60  },
  business:  { emoji:'🏢', label:'Business Loan',   mult:0.85,maxTenure:84  },
  medical:   { emoji:'🏥', label:'Medical Loan',    mult:0.75,maxTenure:60  },
  gold:      { emoji:'🥇', label:'Gold Loan',       mult:0.7, maxTenure:36  },
  travel:    { emoji:'✈️', label:'Travel Loan',     mult:0.75,maxTenure:60  },
};

function getRate(session) {
  const emp  = EMPLOYMENT[session.employment] || EMPLOYMENT.salaried;
  const band = CREDIT_BANDS.find(b => session.creditScore >= b.min && session.creditScore <= b.max) || CREDIT_BANDS[CREDIT_BANDS.length-1];
  const pur  = PURPOSES[session.loanPurpose];
  let r = emp.base + band.adj;
  if (pur) r *= pur.mult;
  return Math.max(r, 5.5);
}

/* Financial Health Score (0–100) */
function healthScore(session) {
  let score = 50;
  const foir = (session.existingEMI) / session.income;
  if (foir < 0.1) score += 15; else if (foir < 0.3) score += 8; else if (foir > 0.5) score -= 15;
  const band = CREDIT_BANDS.find(b => session.creditScore >= b.min && session.creditScore <= b.max);
  if (band) {
    const idx = CREDIT_BANDS.indexOf(band);
    score += [25, 18, 10, 0, -15][idx] || 0;
  }
  if (session.employment === 'salaried' || session.employment === 'govt') score += 10;
  if (session.income >= 100000) score += 10; else if (session.income >= 50000) score += 5;
  return Math.max(0, Math.min(100, Math.round(score)));
}

/* ─── SVG Builders ──────────────────────────────────────────── */
function buildGauge(score) {
  const band = CREDIT_BANDS.find(b => score >= b.min && score <= b.max) || CREDIT_BANDS[CREDIT_BANDS.length-1];
  const pct = (score - 300) / 600;
  const angle = pct * 180;
  const r = 85, cx = 110, cy = 105;
  const toR = d => d * Math.PI / 180;
  const arcPts = (from, to, rad) => {
    const x1 = cx + rad * Math.cos(toR(180+from));
    const y1 = cy + rad * Math.sin(toR(180+from));
    const x2 = cx + rad * Math.cos(toR(180+to));
    const y2 = cy + rad * Math.sin(toR(180+to));
    return `M${x1} ${y1} A${rad} ${rad} 0 ${to-from>180?1:0} 1 ${x2} ${y2}`;
  };
  const segments = [{f:0,t:33,c:'#fc8181'},{f:33,t:60,c:'#f6e05e'},{f:60,t:80,c:'#63b3ed'},{f:80,t:180,c:'#68d391'}];
  const segs = segments.map(s=>`<path d="${arcPts(s.f,s.t,r)}" stroke="${s.c}" stroke-width="12" fill="none" stroke-linecap="butt" opacity=".3"/>`).join('');
  const nx = cx + r * Math.cos(toR(180+angle)), ny = cy + r * Math.sin(toR(180+angle));
  return `<svg viewBox="0 0 220 130" class="score-gauge-svg" style="width:200px;height:120px">
    ${segs}
    <path d="${arcPts(0,angle,r)}" stroke="${band.color}" stroke-width="12" fill="none" stroke-linecap="round"/>
    <circle cx="${cx}" cy="${cy}" r="6" fill="${band.color}"/>
    <line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="${band.color}" stroke-width="3.5" stroke-linecap="round"/>
    <text x="${cx}" y="${cy-14}" text-anchor="middle" font-size="28" font-weight="900" fill="${band.color}" font-family="Space Grotesk,sans-serif">${score}</text>
    <text x="${cx}" y="${cy+6}" text-anchor="middle" font-size="10" fill="#94a3b8">${band.label}</text>
    <text x="${cx-r-6}" y="${cy+18}" font-size="9" fill="#475569">300</text>
    <text x="${cx+r-10}" y="${cy+18}" font-size="9" fill="#475569">900</text>
  </svg>`;
}

function buildDonut(P, I) {
  const total = P + I, pp = P/total, ip = I/total;
  const r=52, cx=65, cy=65, circ=2*Math.PI*r;
  const pd = pp*circ, id = ip*circ;
  return `<svg viewBox="0 0 130 130" class="donut-svg">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#9f7aea" stroke-width="18" stroke-dasharray="${id} ${pd}" stroke-dashoffset="${circ*.25}" stroke-linecap="butt"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#63b3ed" stroke-width="18" stroke-dasharray="${pd} ${id}" stroke-dashoffset="${circ*.25}" stroke-linecap="butt"/>
    <text x="${cx}" y="${cy-6}" text-anchor="middle" font-size="9" fill="#94a3b8">Principal</text>
    <text x="${cx}" y="${cy+8}" text-anchor="middle" font-size="12" font-weight="800" fill="#edf2ff">${Math.round(pp*100)}%</text>
  </svg>`;
}

function buildRadar(metrics) {
  // metrics: [{label, value 0-1, color}]
  const n = metrics.length, r=70, cx=90, cy=90;
  const angle = i => (i * 2 * Math.PI / n) - Math.PI/2;
  const pt = (i, rad) => [cx + rad*Math.cos(angle(i)), cy + rad*Math.sin(angle(i))];
  let grid='', shape='', labels='';
  [.25,.5,.75,1].forEach(scale => {
    const pts = metrics.map((_,i)=>pt(i,r*scale));
    grid += `<polygon points="${pts.map(p=>p.join(',')).join(' ')}" fill="none" stroke="rgba(99,179,237,0.15)" stroke-width="1"/>`;
  });
  metrics.forEach((_,i) => {
    const [x,y] = pt(i,r);
    grid += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(99,179,237,0.15)" stroke-width="1"/>`;
  });
  const shapePts = metrics.map((m,i) => pt(i, r*m.value));
  shape = `<polygon points="${shapePts.map(p=>p.join(',')).join(' ')}" fill="rgba(99,179,237,0.2)" stroke="#63b3ed" stroke-width="2"/>`;
  shapePts.forEach((p,i)=>{ shape+=`<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${metrics[i].color||'#63b3ed'}"/>`; });
  metrics.forEach((m,i) => {
    const [x,y]=pt(i,r+18);
    labels+=`<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" font-size="8.5" fill="#94a3b8">${m.label}</text>`;
  });
  return `<svg viewBox="0 0 180 180" class="radar-svg">${grid}${shape}${labels}</svg>`;
}

/* ─── Amortization ──────────────────────────────────────────── */
function buildAmort(P, rate, months) {
  const emi = calcEMI(P, rate, months), mr = rate/12/100;
  let bal = P, data = [], totalInt = 0;
  for (let m=1; m<=months; m++) {
    const iP = bal*mr, prP = emi-iP;
    bal -= prP; totalInt += iP;
    data.push({m, emi, iP, prP, bal:Math.max(bal,0), totalInt});
  }
  const rows = data.map(d =>
    `<tr data-month="${d.m}" ${d.m%12===0?'class="yr-row"':''}>
      <td>${d.m}</td>
      <td>${fmt(Math.round(d.emi))}</td>
      <td style="color:var(--a1)">${fmt(Math.round(d.prP))}</td>
      <td style="color:var(--err)">${fmt(Math.round(d.iP))}</td>
      <td>${fmt(Math.round(d.bal))}</td>
    </tr>`).join('');
  return { html:`<table class="amort-table"><thead><tr><th>Mo.</th><th>EMI</th><th>Principal</th><th>Interest</th><th>Balance</th></tr></thead><tbody>${rows}</tbody></table>`, data, totalInt };
}

function drawAmortChart(canvasEl, data) {
  if (!canvasEl) return;
  const dpr = devicePixelRatio||1, W=canvasEl.offsetWidth, H=canvasEl.offsetHeight||150;
  canvasEl.width=W*dpr; canvasEl.height=H*dpr;
  const c = canvasEl.getContext('2d'); c.scale(dpr,dpr);
  const yearly=[]; for(let i=0;i<data.length;i+=12){
    const sl=data.slice(i,i+12);
    yearly.push({pr:sl.reduce((s,r)=>s+r.prP,0),int:sl.reduce((s,r)=>s+r.iP,0)});
  }
  const max=Math.max(...yearly.map(y=>y.pr+y.int));
  const bw=Math.max(8,(W-50)/yearly.length-5), bx=36;
  yearly.forEach((y,i)=>{
    const x=bx+i*((W-50)/yearly.length);
    const ph=(y.pr/max)*(H-30), ih=(y.int/max)*(H-30);
    const gP=c.createLinearGradient(0,H-20-ph,0,H-20);
    gP.addColorStop(0,'#63b3ed'); gP.addColorStop(1,'rgba(99,179,237,.3)');
    c.fillStyle=gP; c.beginPath();
    c.roundRect?c.roundRect(x,H-20-ph,bw,ph,[3,3,0,0]):c.rect(x,H-20-ph,bw,ph);
    c.fill();
    const gI=c.createLinearGradient(0,H-20-ph-ih,0,H-20-ph);
    gI.addColorStop(0,'#9f7aea'); gI.addColorStop(1,'rgba(159,122,234,.3)');
    c.fillStyle=gI; c.beginPath();
    c.roundRect?c.roundRect(x,H-20-ph-ih,bw,ih,[3,3,0,0]):c.rect(x,H-20-ph-ih,bw,ih);
    c.fill();
    c.fillStyle='#475569'; c.font=`${Math.max(8,bw*.55)}px Inter`; c.textAlign='center';
    c.fillText(`Y${i+1}`,x+bw/2,H-5);
  });
  c.fillStyle='#63b3ed'; c.fillRect(2,4,10,10);
  c.fillStyle='#94a3b8'; c.font='10px Inter'; c.textAlign='left'; c.fillText('Principal',16,13);
  c.fillStyle='#9f7aea'; c.fillRect(90,4,10,10); c.fillText('Interest',104,13);
}

/* ─── Typewriter Engine ─────────────────────────────────────── */
async function typewrite(el, html, speed=18) {
  // Strip tags for typing, then set full HTML
  const plain = html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  const cursor = document.createElement('span'); cursor.className='tw-cursor'; el.appendChild(cursor);
  for (let i=0; i<=plain.length; i++) {
    el.innerHTML = esc(plain.slice(0,i));
    el.appendChild(cursor);
    await sleep(speed + Math.random()*10);
  }
  el.innerHTML = html; // show full rich HTML after typing
  SFX.play('tick');
}

/* ═══════════════════════════════════════════════════════════════
   CHATBOT STATE MACHINE
   ═══════════════════════════════════════════════════════════════ */

let session = {};
function resetSession() {
  session = {
    income:null, existingEMI:null, employment:null, creditScore:null,
    loanAmount:null, loanPurpose:null, tenure:null,
    state:'WELCOME', history:[], result:null, indianBanks:null
  };
}

/* ─── DOM ───────────────────────────────────────────────────── */
const $  = id => document.getElementById(id);
const chatWindow    = $('chatWindow');
const userInput     = $('userInput');
const sendBtn       = $('sendBtn');
const typingInd     = $('typingIndicator');
const chipsBar      = $('chipsBar');
const progressFill  = $('progressFill');
const progressLabel = $('progressLabel');
const emiTicker     = $('emiTicker');
const emiVal        = $('emiTickerVal');
const intVal        = $('interestTickerVal');
const rateVal       = $('rateTickerVal');
const validHint     = $('validationHint');
const hintText      = $('hintText');

/* ─── UI Utils ──────────────────────────────────────────────── */
const scrollBottom = () => chatWindow.scrollTo({top:chatWindow.scrollHeight,behavior:'smooth'});

function setTyping(show) { typingInd.style.display = show?'flex':'none'; if(show) scrollBottom(); }

function updateProgress(step, total=7) {
  progressFill.style.width = `${((step-1)/(total-1))*100}%`;
  progressLabel.textContent = `Step ${step} of ${total}`;
  document.querySelectorAll('.step-node').forEach(n => {
    const s = +n.dataset.step;
    n.classList.toggle('done', s<step);
    n.classList.toggle('active', s===step);
  });
  for (let i=1;i<=6;i++) { const f=$(`conn-${i}`); if(f) f.style.width=i<step?'100%':'0%'; }
}

let lastChips = [];
function setChips(chips) {
  chipsBar.innerHTML='';
  if (!chips?.length) { chipsBar.style.display='none'; return; }
  lastChips = chips;
  chipsBar.style.display='flex';
  chips.forEach((c,i) => {
    const el=document.createElement('button');
    el.className='chip'; el.textContent=c.label||c;
    el.style.animationDelay=`${i*.07}s`;
    el.onclick = () => { SFX.play('chip'); dispatch(c.value!==undefined?String(c.value):c.label||c); };
    chipsBar.appendChild(el);
  });
}

function showHint(text) {
  if (!text) { validHint.style.display='none'; return; }
  hintText.textContent = text;
  validHint.style.display='flex';
}

function updateTicker() {
  if (!session.loanAmount || !session.tenure) return;
  const r = getRate(session);
  const emi = calcEMI(session.loanAmount, r, session.tenure);
  const totalInt = emi*session.tenure - session.loanAmount;
  emiTicker.style.display='flex';
  splitFlap(emiVal, fmt(Math.round(emi))+'/mo');
  intVal.textContent = fmtL(Math.round(totalInt));
  rateVal.textContent = r.toFixed(2)+'%';
}

function updateSidePanel() {
  const body = $('sidePanelBody');
  const items = [
    ['💰 Income', session.income ? fmt(session.income) : '—'],
    ['🏦 Existing EMI', session.existingEMI!=null ? fmt(session.existingEMI) : '—'],
    ['📋 Employment', session.employment ? EMPLOYMENT[session.employment]?.label : '—'],
    ['⭐ Credit Score', session.creditScore || '—'],
    ['🎯 Loan Amount', session.loanAmount ? fmtL(session.loanAmount) : '—'],
    ['🏷️ Purpose', session.loanPurpose ? PURPOSES[session.loanPurpose]?.label : '—'],
    ['📅 Tenure', session.tenure ? session.tenure+' months' : '—'],
    ['📊 Est. Rate', session.income ? getRate(session).toFixed(2)+'% p.a.' : '—'],
  ];
  body.innerHTML = items.map(([k,v])=>`<div class="summary-item"><span class="summary-key">${k}</span><span class="summary-val">${v}</span></div>`).join('');
}

/* ─── Message Rendering ─────────────────────────────────────── */
async function botMsg(html, typingMs=850, useTypewriter=false) {
  setTyping(true);
  await sleep(typingMs);
  setTyping(false);

  const row = document.createElement('div');
  row.className='msg-row bot';
  const col = document.createElement('div'); col.className='msg-col';
  const bubble = document.createElement('div'); bubble.className='msg-bubble';
  const time = document.createElement('span'); time.className='msg-time';
  time.textContent = new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
  row.innerHTML='<div class="msg-avatar">🏦</div>';
  col.append(bubble, time); row.append(row.firstChild, col);
  chatWindow.appendChild(row); scrollBottom();
  SFX.play('receive');

  if (useTypewriter && html.length < 200) {
    await typewrite(bubble, html);
  } else {
    bubble.innerHTML = html;
  }
  scrollBottom();
  return row;
}

function userMsg(text) {
  const row = document.createElement('div'); row.className='msg-row user';
  row.innerHTML=`<div class="msg-col"><div class="msg-bubble">${esc(text)}</div><span class="msg-time">${new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}</span></div><div class="msg-avatar">🧑</div>`;
  chatWindow.appendChild(row); scrollBottom(); SFX.play('send');
}

/* ─── Inline Slider (for loan amount & tenure) ──────────────── */
function inlineSlider({label, min, max, step, def, format, onConfirm}) {
  const id = 'sl_'+Date.now();
  const wrap = document.createElement('div'); wrap.className='inline-slider-wrap';
  wrap.innerHTML=`
    <div class="inline-slider-label">${label} <span id="${id}_val">${format(def)}</span></div>
    <input type="range" class="inline-slider" id="${id}" min="${min}" max="${max}" step="${step}" value="${def}"/>
    <button class="slider-confirm-btn">Confirm →</button>`;
  const sl = wrap.querySelector('input');
  const disp = wrap.querySelector(`#${id}_val`);
  sl.style.setProperty('--pct', `${((def-min)/(max-min))*100}%`);
  sl.oninput = () => {
    disp.textContent = format(+sl.value);
    sl.style.setProperty('--pct', `${((+sl.value-min)/(max-min))*100}%`);
    SFX.play('tick');
  };
  wrap.querySelector('button').onclick = () => { onConfirm(+sl.value); wrap.remove(); };
  return wrap;
}

/* ═══════════════════════════════════════════════════════════════
   CONVERSATION FLOW
   ═══════════════════════════════════════════════════════════════ */

async function startConversation() {
  resetSession(); chatWindow.innerHTML=''; emiTicker.style.display='none';
  validHint.style.display='none'; setChips([]); updateProgress(1); updateSidePanel();
  userInput.placeholder = 'Type your answer…';

  await botMsg(`
    <div class="welcome-wrap">
      <div class="welcome-emoji">🏦</div>
      <div class="welcome-title">LoanBot AI 2.0</div>
      <div class="welcome-sub">Your smart financial co-pilot. I'll check your loan eligibility with real financial rules in under 2 minutes.</div>
      <div class="welcome-features">
        <div class="feature-pill" style="animation-delay:.05s">⚡ Instant AI Analysis</div>
        <div class="feature-pill" style="animation-delay:.10s">📊 EMI Breakdown</div>
        <div class="feature-pill" style="animation-delay:.15s">📅 Amortization</div>
        <div class="feature-pill" style="animation-delay:.20s">⚖️ Compare Lenders</div>
        <div class="feature-pill" style="animation-delay:.25s">❤️ Health Score</div>
        <div class="feature-pill" style="animation-delay:.30s">⚡ Prepayment Sim</div>
      </div>
    </div>`, 300);

  await botMsg(`Let's begin! 💪 What is your <strong>monthly take-home income?</strong><br/><span style="font-size:.76rem;color:var(--text2)">Include salary, rent income, freelance etc. after all taxes.</span>`, 700, true);
  showHint('You can type: 50000, 50k, 1.5L, 2 lakh');
  setChips([
    {label:'₹25,000',value:'25000'},{label:'₹50,000',value:'50000'},
    {label:'₹75,000',value:'75000'},{label:'₹1 Lakh',value:'100000'},
    {label:'₹1.5 Lakh',value:'150000'},{label:'₹2 Lakh+',value:'200000'},
  ]);
  session.state='INCOME';
}

/* ─── INCOME ────────────────────────────────────────────────── */
async function handleIncome(input) {
  const v = parseAmount(input);
  if (isNaN(v)||v<=0) {
    document.querySelector('.input-wrap')?.classList.add('shake');
    setTimeout(()=>document.querySelector('.input-wrap')?.classList.remove('shake'),400);
    await botMsg(`⚠️ I didn't catch that. Please enter your monthly income — e.g., <strong>60000</strong> or <strong>1.2L</strong>.`,600,true);
    return;
  }
  if (v < 10000) {
    await botMsg(`😔 Income of <strong>${fmt(v)}</strong> is below the minimum of <strong>₹10,000/mo</strong> for most lenders.<br/>You may still check for micro-finance options. Continue?`,800);
    setChips([{label:'Yes, check options',value:'yes_low'},{label:'Exit',value:'exit'}]);
    session.pendingIncome=v; session.state='INCOME_LOW'; return;
  }
  session.income=v; SFX.play('step');
  showHint('');
  await botMsg(`Income <strong style="color:var(--a3)">${fmt(v)}/month</strong> ✅ Noted!`,500,true);
  await goToEMI();
}

async function goToEMI() {
  updateProgress(2); updateSidePanel();
  await botMsg(`Do you have any <strong>existing loan EMIs</strong> or financial obligations per month?<br/><span style="font-size:.76rem;color:var(--text2)">Home loan, car loan, credit card minimum, etc. Enter 0 if none.</span>`,800);
  showHint('Enter 0 if you have no existing EMIs');
  setChips([
    {label:'₹0 (None)',value:'0'},{label:'₹5,000',value:'5000'},
    {label:'₹10,000',value:'10000'},{label:'₹20,000',value:'20000'},
    {label:'₹30,000+',value:'30000'},
  ]);
  session.state='EMI';
}

/* ─── EMI ───────────────────────────────────────────────────── */
async function handleEMI(input) {
  const v = parseAmount(input);
  if (isNaN(v)||v<0) { await botMsg(`⚠️ Please enter a valid amount. Enter 0 for none.`,500,true); return; }
  const foir = v / session.income;
  if (foir >= 0.65) {
    await botMsg(`🚨 Existing EMIs of <strong>${fmt(v)}</strong> are <strong style="color:var(--err)">${(foir*100).toFixed(0)}%</strong> of your income — this will likely result in rejection.<br/>Would you like to continue anyway, or reassess?`,900);
    setChips([{label:'Continue anyway',value:'emi_force'},{label:'Change amount',value:'emi_retry'}]);
    session.pendingEMI=v; session.state='EMI_WARN'; return;
  }
  session.existingEMI=v;
  if (foir>0.4) showHint(`FOIR is ${(foir*100).toFixed(0)}% — lenders prefer below 40%`);
  else showHint('');
  SFX.play('step');
  await botMsg(`Existing EMIs: <strong style="color:var(--warn)">${fmt(v)}/month</strong> ✅`,500,true);
  await goToEmployment();
}

async function goToEmployment() {
  updateProgress(3); updateSidePanel();
  await botMsg(`What is your <strong>employment type?</strong>`,700);
  showHint('');
  setChips(Object.entries(EMPLOYMENT).map(([k,v])=>({label:`${v.emoji} ${v.label}`,value:k})));
  session.state='EMPLOYMENT';
}

/* ─── EMPLOYMENT ────────────────────────────────────────────── */
async function handleEmployment(input) {
  const key = Object.keys(EMPLOYMENT).find(k => input.toLowerCase().includes(k) || input===k);
  if (!key) {
    await botMsg(`Please choose your employment type from the options. 🙏`,500,true);
    setChips(Object.entries(EMPLOYMENT).map(([k,v])=>({label:`${v.emoji} ${v.label}`,value:k})));
    return;
  }
  session.employment=key; SFX.play('step');
  await botMsg(`${EMPLOYMENT[key].emoji} <strong>${EMPLOYMENT[key].label}</strong> — Base interest rate: <strong style="color:var(--a1)">${EMPLOYMENT[key].base}%</strong>`,500,true);
  await goToCreditScore();
}

async function goToCreditScore() {
  updateProgress(4); updateSidePanel();
  await botMsg(`What's your approximate <strong>CIBIL / Credit Score?</strong><br/><span style="font-size:.76rem;color:var(--text2)">Range: 300–900. This directly affects your interest rate.</span>`,800);
  showHint(`750+ = best rates · 700–749 = good · below 650 = higher rate`);
  setChips([
    {label:'800–900 🌟 Exceptional',value:'825'},
    {label:'750–799 ⭐ Excellent',value:'775'},
    {label:'700–749 ✅ Good',value:'720'},
    {label:'650–699 ⚡ Fair',value:'670'},
    {label:'Below 650 ⚠️ Poor',value:'580'},
    {label:"Don't know",value:'700'},
  ]);
  session.state='CREDIT';
}

/* ─── CREDIT SCORE ──────────────────────────────────────────── */
async function handleCredit(input) {
  if (!/^\d+$/.test(input.trim())) { await botMsg(`⚠️ Please enter a valid CIBIL score (300–900).`,400,true); return; }
  const v = parseInt(input.trim(), 10);
  if (isNaN(v)||v<300||v>900) { await botMsg(`⚠️ Score must be between 300 and 900.`,400,true); return; }
  session.creditScore=v;
  const band=CREDIT_BANDS.find(b=>v>=b.min&&v<=b.max)||CREDIT_BANDS[CREDIT_BANDS.length-1];
  SFX.play('step');
  showHint('');

  const rateMsg = band.adj>0
    ? `Rate adjusted <span style="color:var(--err)">+${band.adj}%</span> due to score.`
    : band.adj<0 ? `Rate <span style="color:var(--a3)">-${Math.abs(band.adj)}%</span> discount for excellent score! 🎉` : `No rate adjustment.`;

  await botMsg(`Score <strong style="color:${band.color}">${v} · ${band.label}</strong> ✅<br/>${rateMsg}`,600,true);

  // Show score gauge inline
  const gaugeDiv = document.createElement('div');
  gaugeDiv.className='radar-wrap'; gaugeDiv.innerHTML=buildGauge(v);
  const lastBubble = chatWindow.querySelector('.msg-row.bot:last-child .msg-bubble');
  if (lastBubble) lastBubble.appendChild(gaugeDiv);

  await goToLoanAmount();
}

async function goToLoanAmount() {
  updateProgress(5); updateSidePanel();
  const maxEMI = session.income*0.5 - session.existingEMI;
  const roughMax = Math.round(calcEMI(session.loanAmount||1,getRate(session),36)||1) || 1;
  const suggested = Math.round(maxEMI*36/1000)*1000;

  await botMsg(`How much <strong>loan amount</strong> do you need? <br/><span style="font-size:.76rem;color:var(--text2)">Based on your FOIR, you may qualify for up to ~<strong>${fmtL(suggested)}</strong>.</span>`,800);
  showHint('You can type: 5L, 10 lakh, 2500000, 25L…');

  // Add interactive slider in next bot message
  const sliderRow = document.createElement('div'); sliderRow.className='msg-row bot';
  const sliderCol = document.createElement('div'); sliderCol.className='msg-col';
  const sliderBubble = document.createElement('div'); sliderBubble.className='msg-bubble';
  sliderBubble.innerHTML='🎚️ Or use the slider to pick an amount:';
  const sl = inlineSlider({
    label:'Loan Amount', min:50000, max:Math.min(suggested*2, 10000000),
    step:50000, def:Math.min(suggested, 5000000),
    format: v => fmtL(v),
    onConfirm: v => { showHint(''); dispatch(String(v)); }
  });
  sliderBubble.appendChild(sl);
  sliderCol.appendChild(sliderBubble); sliderRow.append(document.createElement('div'), sliderCol);
  sliderRow.firstChild.className='msg-avatar'; sliderRow.firstChild.textContent='🏦';
  chatWindow.appendChild(sliderRow); scrollBottom();

  const chips=[]; [5,10,20,30,50].forEach(l=>{
    if(l*100000<=suggested*2.5) chips.push({label:`₹${l}L`,value:String(l*100000)});
  });
  chips.push({label:'Custom amount',value:'custom_amount'});
  setChips(chips);
  session.state='LOAN_AMT';
}

/* ─── LOAN AMOUNT ───────────────────────────────────────────── */
async function handleLoanAmt(input) {
  if (input==='custom_amount') {
    setChips([]);
    await botMsg(`Sure! Type the exact loan amount you need (e.g., <strong>750000</strong> or <strong>7.5L</strong>):`,500,true);
    return;
  }
  const v = parseAmount(input);
  if (isNaN(v)||v<10000) { await botMsg(`⚠️ Please enter a valid amount (min ₹10,000).`,400,true); return; }
  session.loanAmount=v; SFX.play('step');
  showHint('');
  await botMsg(`Loan Amount: <strong style="color:var(--a3)">${fmtL(v)}</strong> ✅`,400,true);
  updateTicker();
  await goToPurpose();
}

async function goToPurpose() {
  await botMsg(`What is the <strong>purpose</strong> of this loan?`,700);
  setChips(Object.entries(PURPOSES).map(([k,v])=>({label:`${v.emoji} ${v.label}`,value:k})));
  session.state='PURPOSE';
}

/* ─── PURPOSE ───────────────────────────────────────────────── */
async function handlePurpose(input) {
  const key = Object.keys(PURPOSES).find(k=>input.toLowerCase().includes(k)||input===k);
  if (!key) {
    await botMsg(`Please select a loan purpose from the options:`,400,true);
    setChips(Object.entries(PURPOSES).map(([k,v])=>({label:`${v.emoji} ${v.label}`,value:k})));
    return;
  }
  session.loanPurpose=key; SFX.play('step');
  const p=PURPOSES[key];
  await botMsg(`${p.emoji} <strong>${p.label}</strong> selected! Max tenure for this: <strong>${p.maxTenure} months</strong>.`,500,true);
  await goToTenure();
}

async function goToTenure() {
  updateProgress(6); updateSidePanel();
  const maxT = PURPOSES[session.loanPurpose]?.maxTenure || 360;
  await botMsg(`What <strong>repayment tenure</strong> do you prefer?<br/><span style="font-size:.76rem;color:var(--text2)">Longer tenure = lower EMI but more total interest.</span>`,800);

  // Interactive tenure slider in bubble
  const slRow=document.createElement('div'); slRow.className='msg-row bot';
  const slCol=document.createElement('div'); slCol.className='msg-col';
  const slBub=document.createElement('div'); slBub.className='msg-bubble';
  slBub.innerHTML='🎚️ Pick your tenure:';
  const sl=inlineSlider({
    label:'Tenure', min:3, max:maxT, step:3, def:Math.min(36,maxT),
    format: v => `${v} months (${(v/12).toFixed(1)} yrs)`,
    onConfirm: v => { showHint(''); dispatch(String(v)); }
  });
  slBub.appendChild(sl); slCol.appendChild(slBub);
  slRow.append(document.createElement('div'), slCol);
  slRow.firstChild.className='msg-avatar'; slRow.firstChild.textContent='🏦';
  chatWindow.appendChild(slRow); scrollBottom();

  const opts=[12,24,36,60,84,120,180,240,360].filter(t=>t<=maxT);
  setChips(opts.map(t=>({label:`${t}mo (${t/12}yr)`,value:String(t)})));
  session.state='TENURE';
}

/* ─── TENURE ────────────────────────────────────────────────── */
async function handleTenure(input) {
  const v=parseInt(input.replace(/[^0-9]/g,''));
  if (isNaN(v)||v<3||v>360) { await botMsg(`⚠️ Tenure must be 3–360 months.`,400,true); return; }
  session.tenure=v; SFX.play('step');
  showHint('');
  updateTicker();
  await showResult();
}

/* ═══════════════════════════════════════════════════════════════
   RESULT ENGINE
   ═══════════════════════════════════════════════════════════════ */
async function showResult() {
  updateProgress(7); updateSidePanel(); setChips([]);

  const r       = getRate(session);
  const emi     = calcEMI(session.loanAmount, r, session.tenure);
  const totalPay= emi * session.tenure;
  const totalInt= totalPay - session.loanAmount;
  const foir    = (session.existingEMI + emi) / session.income;
  const band    = CREDIT_BANDS.find(b=>session.creditScore>=b.min&&session.creditScore<=b.max)||CREDIT_BANDS[CREDIT_BANDS.length-1];
  const hs      = healthScore(session);

  let eligibility='approved', reason='';
  if (foir>0.65) { eligibility='declined'; reason='Total EMI exceeds 65% of income.'; }
  else if (foir>0.5||session.creditScore<650) { eligibility='conditional'; reason=foir>0.5?'EMI above 50% — co-applicant may help.':'Low credit score — extra security may be needed.'; }
  else if (session.income<10000) { eligibility='declined'; reason='Income below lender minimum.'; }

  const banner={approved:'🎉 Pre-Eligibility: Approved!',conditional:'⚠️ Conditional Eligibility',declined:'❌ Not Eligible Currently'};

  await botMsg(`
    <div class="eligibility-banner ${eligibility}">${banner[eligibility]}</div>
    ${reason?`<div style="margin-bottom:10px;padding:8px 10px;background:rgba(246,224,94,.07);border:1px solid rgba(246,224,94,.2);border-radius:8px;font-size:.77rem;color:var(--warn)">ℹ️ ${reason}</div>`:''}
    <div class="result-card">
      <div class="rc-row" style="animation-delay:.05s"><span class="rc-label">💰 Loan Amount</span><span class="rc-val">${fmtL(session.loanAmount)}</span></div>
      <div class="rc-row" style="animation-delay:.10s"><span class="rc-label">📈 Interest Rate</span><span class="rc-val good">${r.toFixed(2)}% p.a.</span></div>
      <div class="rc-row" style="animation-delay:.15s"><span class="rc-label">📅 Monthly EMI</span><span class="rc-val good">${fmt(Math.round(emi))}</span></div>
      <div class="rc-row" style="animation-delay:.20s"><span class="rc-label">🕐 Tenure</span><span class="rc-val">${session.tenure} months</span></div>
      <div class="rc-row" style="animation-delay:.25s"><span class="rc-label">💸 Total Interest</span><span class="rc-val warn">${fmtL(Math.round(totalInt))}</span></div>
      <div class="rc-row" style="animation-delay:.30s"><span class="rc-label">💳 Total Repayment</span><span class="rc-val">${fmtL(Math.round(totalPay))}</span></div>
      <div class="rc-row" style="animation-delay:.35s"><span class="rc-label">📊 FOIR (Post-Loan)</span><span class="rc-val ${foir>0.5?'bad':'good'}">${(foir*100).toFixed(1)}%</span></div>
      <div class="rc-row" style="animation-delay:.40s"><span class="rc-label">⭐ Credit Band</span><span class="rc-val" style="color:${band.color}">${band.label}</span></div>
      <div class="rc-row" style="animation-delay:.45s"><span class="rc-label">❤️ Health Score</span><span class="rc-val ${hs>=70?'good':hs>=50?'warn':'bad'}">${hs}/100</span></div>
    </div>
    <div class="donut-wrap">
      ${buildDonut(session.loanAmount, totalInt)}
      <div class="donut-label">
        <div class="donut-legend-item"><div class="donut-dot" style="background:#63b3ed"></div>Principal ${Math.round(session.loanAmount/totalPay*100)}%</div>
        <div class="donut-legend-item"><div class="donut-dot" style="background:#9f7aea"></div>Interest ${Math.round(totalInt/totalPay*100)}%</div>
      </div>
    </div>
    <div class="action-row">
      <button class="action-btn orange ripple-btn" onclick="UI.indianBanks()">🇮🇳 Bank Rates</button>
      <button class="action-btn primary ripple-btn" onclick="UI.amort()">📆 Schedule</button>
      <button class="action-btn secondary ripple-btn" onclick="UI.compare()">⚖️ Compare</button>
      <button class="action-btn tertiary ripple-btn" onclick="UI.health()">❤️ Health</button>
      <button class="action-btn secondary ripple-btn" onclick="UI.prepay()">⚡ Prepay</button>
      <button class="action-btn secondary ripple-btn" onclick="UI.score()">⭐ Score</button>
    </div>`, 450);

  session.result={r,emi,totalInt,totalPay,foir,eligibility,band,hs};

  if (eligibility==='approved') { Confetti.burst(); SFX.play('success'); toast('🎉 You are pre-eligible!','success',5000); }
  else if (eligibility==='declined') { SFX.play('error'); toast('See tips to improve your profile.','warning'); }
  else toast('Conditional — review recommendations.','info');

  /* Gemini Indian Bank Rates (start immediately without blocking) */
  const bankPromise = fetchIndianBankRates();

  /* Financial Health Radar */
  const radarMetrics=[
    {label:'Income',  value:Math.min(session.income/200000,1),         color:'#68d391'},
    {label:'FOIR',    value:Math.max(0,1-foir/0.65),                   color:'#63b3ed'},
    {label:'Score',   value:(session.creditScore-300)/600,             color:'#9f7aea'},
    {label:'Tenure',  value:Math.min(session.tenure/120,1),            color:'#f6ad55'},
    {label:'Purpose', value:PURPOSES[session.loanPurpose]?.mult||0.8,  color:'#76e4f7'},
  ];
  await botMsg(`<strong>📡 Financial Radar Analysis:</strong>
    <div class="radar-wrap">${buildRadar(radarMetrics)}</div>
    <div style="font-size:.74rem;color:var(--text2);margin-top:6px">Each axis shows your strength in that dimension. Wider = better.</div>`, 250);

  /* Tips */
  const tips=getPersonalisedTips(eligibility,foir,session.creditScore,session.employment,hs);
  await botMsg(`<strong>💡 Personalised Recommendations:</strong><ul style="margin:10px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:7px">${tips.map(t=>`<li style="font-size:.8rem;color:var(--text2);line-height:1.6">${t}</li>`).join('')}</ul>`, 250);
  setChips([
    {label:'🇮🇳 Refresh Bank Rates',value:'bank_rates'},
    {label:'🔄 Start Over',value:'restart'},
    {label:'📥 Export Report',value:'export'}
  ]);

  await bankPromise;
  session.state='DONE';
  userInput.placeholder = 'Ask Gemini about Indian banks or your loan…';
}

/* ─── Gemini Indian Bank Rates ──────────────────────────────── */
function apiUrl(path) {
  if (window.location.protocol !== 'file:' && window.location.port === '5000') return path;
  return `http://127.0.0.1:5000${path}`;
}

function renderBankRatesHTML(data) {
  const banks = data.banks || [];
  const rows = banks.map((b, idx) => {
    const chance = (b.approval_chance || 'Moderate').toLowerCase();
    const chanceCls = chance.includes('high') ? 'high' : chance.includes('low') ? 'low' : 'moderate';
    const isBest = idx === 0;
    return `
      <div class="gb-item${isBest ? ' best' : ''}" style="animation-delay:${idx * 0.06}s">
        <div class="gb-row-top">
          <div class="gb-bank-wrap">
            <span class="gb-bank-name">${esc(b.bank_name)}</span>
            <span class="gb-type-badge">${esc(b.bank_type)}</span>
            ${isBest ? '<span class="gb-best-badge">Lowest Rate</span>' : ''}
          </div>
          <div class="gb-rate-box">
            <div class="gb-est-rate">${Number(b.estimated_rate).toFixed(2)}% p.a.</div>
            <div class="gb-slab-rate">Slab: ${Number(b.min_rate).toFixed(2)}%–${Number(b.max_rate).toFixed(2)}%</div>
          </div>
        </div>
        <div class="gb-row-mid">
          <span>Est. EMI: <strong>${fmt(Math.round(b.monthly_emi || calcEMI(session.loanAmount, b.estimated_rate, session.tenure)))}/mo</strong></span>
          <span>Fee: <strong>${esc(b.processing_fee)}</strong></span>
          <span class="gb-chance ${chanceCls}">${esc(b.approval_chance)} Chance</span>
        </div>
        <div class="gb-highlight">${esc(b.highlight)}</div>
      </div>`;
  }).join('');

  return `
    <div class="gemini-bank-card" id="indianBankCard">
      <div class="gb-head">
        <div class="gb-title">🇮🇳 Indian Bank Interest Rates</div>
        <span class="gb-ai-pill">${data.fallback ? '📊 Baseline India Rates' : `✨ Gemini AI · ${esc(data.model || 'gemini-3.5-flash-lite')}`}</span>
      </div>
      <div class="gb-summary">${esc(data.summary)}</div>
      ${data.fallback ? `<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="action-btn secondary" onclick="fetchIndianBankRates(false)">🔄 Retry Live Gemini AI</button></div>` : ''}
      <div class="gb-list">${rows}</div>
      <div class="gb-disclaimer">ℹ️ ${esc(data.disclaimer || 'Indicative rates for India; actual rate depends on bank verification.')}</div>
    </div>`;
}

async function fetchIndianBankRates(forceNewBubble=false) {
  if (!session.result) return;

  let bubble = (!forceNewBubble && document.getElementById('indianBankLiveBubble')) || null;
  if (!bubble) {
    const row = await botMsg(`<div class="gb-loading"><span class="gb-spinner"></span><span>Asking Gemini AI for Indian bank interest rates for your profile…</span></div>`, 80);
    bubble = row.querySelector('.msg-bubble');
    bubble.id = 'indianBankLiveBubble';
  } else {
    bubble.innerHTML = `<div class="gb-loading"><span class="gb-spinner"></span><span>Refreshing Indian bank interest rates from Gemini AI…</span></div>`;
  }
  scrollBottom();

  const payload = {
    income: session.income,
    existingEMI: session.existingEMI,
    employment: EMPLOYMENT[session.employment]?.label || session.employment,
    creditScore: session.creditScore,
    loanAmount: session.loanAmount,
    loanPurpose: PURPOSES[session.loanPurpose]?.label || session.loanPurpose,
    tenure: session.tenure,
    eligibility: session.result.eligibility,
    estimatedRate: session.result.r,
  };

  try {
    const res = await fetch(apiUrl('/api/indian-bank-rates'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (!res.ok || !data.ok) {
      if (data.code === 'MISSING_API_KEY') {
        bubble.innerHTML = `
          <div class="gb-setup-box">
            <div><strong>✨ Gemini AI Bank Rates</strong></div>
            <div>Add your Gemini API key to see live Indian bank interest rate percentages (SBI, HDFC, ICICI, Axis, Kotak, etc.) for your profile.</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="action-btn primary" onclick="UI.geminiKey()">🔑 Set Gemini API Key</button>
              <button class="action-btn secondary" onclick="fetchIndianBankRates(false)">🔄 Retry</button>
            </div>
          </div>`;
      } else {
        bubble.innerHTML = `
          <div class="gb-setup-box">
            <div>⚠️ Could not fetch Indian bank rates: ${esc(data.error || 'Unknown error')}</div>
            <div><button class="action-btn secondary" onclick="fetchIndianBankRates(false)">🔄 Retry</button></div>
          </div>`;
      }
      scrollBottom();
      return;
    }

    session.indianBanks = data;
    bubble.innerHTML = renderBankRatesHTML(data);
    SFX.play('receive');
    scrollBottom();
  } catch (err) {
    bubble.innerHTML = `
      <div class="gb-setup-box">
        <div>⚠️ Network error contacting Flask Gemini endpoint.</div>
        <div><button class="action-btn secondary" onclick="fetchIndianBankRates(false)">🔄 Retry</button></div>
      </div>`;
    scrollBottom();
  }
}

async function askGeminiFollowUp(question) {
  setTyping(true);
  try {
    const res = await fetch(apiUrl('/api/ask-gemini'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        profile: {
          income: session.income,
          existingEMI: session.existingEMI,
          employment: EMPLOYMENT[session.employment]?.label || session.employment,
          creditScore: session.creditScore,
          loanAmount: session.loanAmount,
          loanPurpose: PURPOSES[session.loanPurpose]?.label || session.loanPurpose,
          tenure: session.tenure,
          eligibility: session.result?.eligibility,
        },
        banks: session.indianBanks?.banks || [],
      }),
    });
    const data = await res.json();
    setTyping(false);
    if (!res.ok || !data.ok) {
      if (data.code === 'MISSING_API_KEY') {
        await botMsg(`🔑 Set your Gemini API key first to ask follow-up questions! <div style="margin-top:8px"><button class="action-btn primary" onclick="UI.geminiKey()">🔑 Set Gemini API Key</button></div>`, 150);
      } else {
        await botMsg(`⚠️ ${esc(data.error || 'Could not get an answer from Gemini.')}`, 150);
      }
      return;
    }
    const formatted = esc(data.answer).replace(/\n/g, '<br/>');
    await botMsg(`<strong>✨ Gemini AI:</strong><br/>${formatted}`, 200);
  } catch (err) {
    setTyping(false);
    await botMsg(`⚠️ Failed to reach Gemini backend. Make sure the Flask server is running.`, 150);
  }
}

function getPersonalisedTips(elig,foir,score,emp,hs) {
  const tips=[];
  if(foir>0.5) tips.push('Reduce existing debts to bring your FOIR below 50% — this is the single biggest factor lenders check.');
  if(score<700) tips.push('Pay credit card bills fully on time for 6 months — this alone can lift your score by 50–80 points.');
  if(score<650) tips.push('A secured loan against Fixed Deposit or gold is easier to get with low scores and helps rebuild credit.');
  if(elig!=='approved') tips.push('Adding a co-applicant (spouse, parent) with income > ₹30k and good score greatly improves approval odds.');
  if(emp==='freelancer') tips.push('File consistent ITR for 2+ years — lenders treat this as income proof for self-employed applicants.');
  if(hs<60) tips.push('Use the ⚡ Prepayment Simulator to see how extra payments can save significant interest over time.');
  if(session.loanAmount>session.income*60) tips.push('Reducing the loan amount by 20% would significantly lower your EMI burden.');
  tips.push('Always compare at least 3 lenders before finalising — interest rates can vary by 2–4% for the same profile.');
  return tips.slice(0,5);
}

/* ─── Export ─────────────────────────────────────────────────── */
function exportReport() {
  if (!session.result) { toast('Complete assessment first!','warning'); return; }
  const {r,emi,totalInt,totalPay,foir,eligibility,band,hs}=session.result;
  const lines=[
    '╔══════════════════════════════════════════════╗',
    '       LOANBOT AI v2.0 — LOAN ELIGIBILITY REPORT',
    `       Generated : ${new Date().toLocaleString('en-IN')}`,
    '╚══════════════════════════════════════════════╝','',
    '── APPLICANT PROFILE ──────────────────────────',
    `Monthly Income   : ${fmt(session.income)}`,
    `Employment       : ${EMPLOYMENT[session.employment]?.label}`,
    `Existing EMIs    : ${fmt(session.existingEMI)}`,
    `Credit Score     : ${session.creditScore} (${band.label})`,
    `Health Score     : ${hs}/100`,'',
    '── LOAN DETAILS ───────────────────────────────',
    `Loan Amount      : ${fmtL(session.loanAmount)}`,
    `Purpose          : ${PURPOSES[session.loanPurpose]?.label}`,
    `Tenure           : ${session.tenure} months`,
    `Interest Rate    : ${r.toFixed(2)}% p.a.`,'',
    '── COMPUTED RESULTS ───────────────────────────',
    `Monthly EMI      : ${fmt(Math.round(emi))}`,
    `Total Interest   : ${fmtL(Math.round(totalInt))}`,
    `Total Repayment  : ${fmtL(Math.round(totalPay))}`,
    `FOIR (Post-Loan) : ${(foir*100).toFixed(1)}%`,'',
    `── ELIGIBILITY    : ${eligibility.toUpperCase()} ──────────────`,'',
  ];
  if (session.indianBanks?.banks?.length) {
    lines.push('── INDIAN BANK RATES (GEMINI AI) ──────────────');
    session.indianBanks.banks.forEach(b => {
      lines.push(`${b.bank_name} (${b.bank_type}) : ${Number(b.estimated_rate).toFixed(2)}% p.a. | EMI ${fmt(Math.round(b.monthly_emi || 0))} | ${b.approval_chance}`);
    });
    lines.push('');
  }
  lines.push(
    '⚠️  Educational estimate only. Not a formal sanction.',
    '    Actual approval subject to lender norms & verification.'
  );
  const blob=new Blob([lines.join('\n')],{type:'text/plain'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a'); a.href=url; a.download=`LoanBot_${Date.now()}.txt`; a.click();
  URL.revokeObjectURL(url); toast('Report downloaded!','success');
}

/* ─── Modal UIs ─────────────────────────────────────────────── */
const UI = {
  indianBanks() {
    if (!session.result) return;
    const el = document.getElementById('indianBankCard');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    fetchIndianBankRates(false);
  },
  async geminiKey() {
    const pill = $('geminiStatusPill');
    pill.className = 'gemini-status-pill';
    pill.textContent = 'Checking status…';
    $('geminiApiKeyInput').value = '';
    $('geminiKeyModal').style.display = 'flex';
    try {
      const res = await fetch(apiUrl('/api/gemini-status'));
      const data = await res.json();
      if (data.configured) {
        pill.className = 'gemini-status-pill ok';
        pill.textContent = `✅ Connected (${data.model || 'gemini-3.5-flash-lite'})`;
      } else {
        pill.className = 'gemini-status-pill missing';
        pill.textContent = '⚠️ API key not configured';
      }
    } catch {
      pill.className = 'gemini-status-pill missing';
      pill.textContent = '⚠️ Could not reach Flask server';
    }
  },
  amort() {
    if (!session.result) return;
    const {r}=session.result;
    const {html,data,totalInt}=buildAmort(session.loanAmount,r,session.tenure);
    $('amortTableWrap').innerHTML=html;
    $('amortSummaryPills').innerHTML=
      `<div class="amort-pill" style="color:var(--a3)">${fmt(Math.round(session.result.emi))}/mo</div>
       <div class="amort-pill" style="color:var(--warn)">${fmtL(Math.round(totalInt))} interest</div>
       <div class="amort-pill">${session.tenure} months</div>`;
    $('amortModal').style.display='flex';
    setTimeout(()=>drawAmortChart($('amortChart'),data),80);
  },
  compare() {
    if (!session.result) return;
    const indian = session.indianBanks?.banks;
    const opts = (indian && indian.length)
      ? indian.slice(0, 4).map((b, idx) => ({
          name: `🏦 ${b.bank_name}`,
          rate: Number(b.estimated_rate),
          rec: idx === 0,
          sub: `${b.bank_type} · ${b.approval_chance}`,
        }))
      : [
          {name:'🏛️ Public Bank',  rate:session.result.r-0.5,  rec:false},
          {name:'🏦 Private Bank', rate:session.result.r,       rec:true},
          {name:'💳 NBFC',         rate:session.result.r+1.5,  rec:false},
          {name:'🤝 Credit Union', rate:session.result.r+0.25, rec:false},
        ].filter(o=>o.rate>0);
    $('compareGrid').innerHTML='';
    opts.forEach((o,i)=>{
      const emi=calcEMI(session.loanAmount,o.rate,session.tenure);
      const ti=emi*session.tenure-session.loanAmount;
      const col=document.createElement('div');
      col.className=`compare-col${o.rec?' recommended':''}`;
      col.style.animationDelay=`${i*.1}s`;
      col.innerHTML=`
        <div class="compare-title">${esc(o.name)}${o.rec?'<span class="compare-badge">Best</span>':''}</div>
        ${o.sub?`<div style="font-size:.66rem;color:var(--t2)">${esc(o.sub)}</div>`:''}
        <div class="compare-row"><div class="compare-row-label">Interest Rate</div><div class="compare-row-val" style="color:var(--a1)">${o.rate.toFixed(2)}%</div></div>
        <div class="compare-row"><div class="compare-row-label">Monthly EMI</div><div class="compare-row-val" style="color:var(--a3)">${fmt(Math.round(emi))}</div></div>
        <div class="compare-row"><div class="compare-row-label">Total Interest</div><div class="compare-row-val" style="color:var(--err)">${fmtL(Math.round(ti))}</div></div>
        <div class="compare-row"><div class="compare-row-label">Total Payout</div><div class="compare-row-val">${fmtL(Math.round(emi*session.tenure))}</div></div>`;
      $('compareGrid').appendChild(col);
    });
    $('compareModal').style.display='flex';
  },
  score() {
    const sc=session.creditScore||700;
    const band=CREDIT_BANDS.find(b=>sc>=b.min&&sc<=b.max)||CREDIT_BANDS[CREDIT_BANDS.length-1];
    $('scoreGaugeWrap').innerHTML=buildGauge(sc)+`<div style="font-size:.8rem;font-weight:700;color:${band.color};margin-top:6px">${band.label}</div>`;
    $('scoreTips').innerHTML=band.tips.map(t=>`<div class="score-tip"><span class="score-tip-icon">💡</span>${t}</div>`).join('');
    $('scoreModal').style.display='flex';
  },
  health() {
    if (!session.result) return;
    const {foir,hs}=session.result;
    const color=hs>=70?'var(--a3)':hs>=50?'var(--warn)':'var(--err)';
    const radarM=[
      {label:'Income',value:Math.min(session.income/200000,1),color:'#68d391'},
      {label:'FOIR', value:Math.max(0,1-foir/0.65),color:'#63b3ed'},
      {label:'Credit',value:(session.creditScore-300)/600,color:'#9f7aea'},
      {label:'Stability',value:['salaried','govt'].includes(session.employment)?1:.6,color:'#f6ad55'},
      {label:'Loan%',value:Math.max(0,1-session.loanAmount/(session.income*120)),color:'#76e4f7'},
    ];
    const metrics=[
      {label:'Income Stability', pct:Math.min(session.income/150000*100,100), c:'#68d391'},
      {label:'FOIR', pct:Math.max(0,100-foir/0.65*100), c:foir>0.5?'#fc8181':'#68d391'},
      {label:'Credit Score', pct:((session.creditScore-300)/600)*100, c:'#9f7aea'},
      {label:'Employment', pct:['salaried','govt'].includes(session.employment)?90:60, c:'#63b3ed'},
    ];
    $('healthBody').innerHTML=`
      <div class="health-score-circle">
        <div class="health-score-num" style="color:${color}">${hs}</div>
        <div class="health-score-label">Financial Health Score (out of 100)</div>
      </div>
      <div class="radar-wrap">${buildRadar(radarM)}</div>
      ${metrics.map(m=>`
        <div class="health-metric">
          <div class="health-metric-label"><span>${m.label}</span><span style="color:${m.c};font-weight:700">${Math.round(m.pct)}%</span></div>
          <div class="health-bar-track"><div class="health-bar-fill" style="width:${m.pct}%;background:${m.c}"></div></div>
        </div>`).join('')}`;
    $('healthModal').style.display='flex';
  },
  prepay() {
    if (!session.result) return;
    const {r,emi}=session.result;
    const updatePrepay=()=>{
      const extra=+($('prepayAmt')?.value||0);
      const months=[];
      let bal=session.loanAmount, m=0;
      const mr=r/12/100;
      while(bal>0.01&&m<session.tenure*2){
        const iP=bal*mr, prP=(emi+extra)-iP;
        bal-=prP; m++;
        if(bal<=0) break;
      }
      const origInt=session.result.totalInt;
      const newInt=emi*m-session.loanAmount+(extra*m);
      const saved=origInt-Math.max(newInt,0);
      const emiSaved=session.tenure-m;
      $('prepayResult').innerHTML=`
        <div class="prepay-row"><span class="prepay-label">Original Tenure</span><span class="prepay-val">${session.tenure} months</span></div>
        <div class="prepay-row"><span class="prepay-label">New Tenure</span><span class="prepay-val" style="color:var(--a3)">${m} months</span></div>
        <div class="prepay-row"><span class="prepay-label">Months Saved</span><span class="prepay-val" style="color:var(--a1)">${Math.max(emiSaved,0)} months</span></div>
        <div class="prepay-row"><span class="prepay-label">Original Interest</span><span class="prepay-val">${fmtL(Math.round(origInt))}</span></div>
        <div class="prepay-saving">💰 Interest Saved: ~${fmtL(Math.max(Math.round(saved),0))}</div>`;
    };
    $('prepayBody').innerHTML=`
      <p style="font-size:.82rem;color:var(--text2)">See how extra monthly payments reduce your interest burden and tenure.</p>
      <div class="prepay-slider-wrap">
        <label>Extra monthly payment <span id="prepayDisp">${fmt(0)}</span></label>
        <input type="range" class="prepay-slider" id="prepayAmt" min="0" max="${Math.round(emi*2)}" step="500" value="0"/>
      </div>
      <div class="prepay-result" id="prepayResult"></div>`;
    updatePrepay();
    $('prepayAmt').oninput=()=>{ $('prepayDisp').textContent=fmt(+$('prepayAmt').value); updatePrepay(); };
    $('prepayModal').style.display='flex';
  },
};

/* ─── Help Modal ─────────────────────────────────────────────── */
function showHelp() {
  $('helpBody').innerHTML=`
    <div class="help-item"><div class="help-icon">🎤</div><div class="help-text"><h4>Voice Input</h4><p>Click the mic button and speak your answer — it's transcribed automatically.</p></div></div>
    <div class="help-item"><div class="help-icon">🎚️</div><div class="help-text"><h4>Interactive Sliders</h4><p>Drag sliders for loan amount and tenure — EMI updates live in the ticker above.</p></div></div>
    <div class="help-item"><div class="help-icon">⚖️</div><div class="help-text"><h4>Compare Lenders</h4><p>After results, tap Compare to see rates from public banks, private banks and NBFCs.</p></div></div>
    <div class="help-item"><div class="help-icon">⚡</div><div class="help-text"><h4>Prepayment Sim</h4><p>See how paying extra each month saves interest and reduces your tenure.</p></div></div>
    <div class="help-item"><div class="help-icon">📥</div><div class="help-text"><h4>Export Report</h4><p>Download a full text report of your session for personal records.</p></div></div>
    <div class="help-item"><div class="help-icon">🌙 ☀️ 🌈</div><div class="help-text"><h4>Themes</h4><p>Cycle through Dark → Light → Neon themes using the moon/sun button.</p></div></div>`;
  $('helpModal').style.display='flex';
}

/* ═══════════════════════════════════════════════════════════════
   DISPATCHER
   ═══════════════════════════════════════════════════════════════ */
async function dispatch(raw) {
  const input = raw.trim();
  if (!input) return;

  userInput.value=''; userInput.disabled=true; sendBtn.disabled=true;
  charCounter.textContent=''; setChips([]);
  userMsg(input);

  // Global commands
  if (/^(restart|start over|reset|new)$/i.test(input)) {
    await botMsg('🔄 Restarting…',300,true); setTimeout(startConversation,500);
    userInput.disabled=false; sendBtn.disabled=false; return;
  }
  if (/^export$/i.test(input)) { exportReport(); userInput.disabled=false; sendBtn.disabled=false; return; }
  if (/^exit$/i.test(input)) { await botMsg(`👋 Thanks for using LoanBot AI! Refresh to restart.`,500,true); return; }

  // State router
  const s=session.state;
  if (s !== 'DONE' && isOffTopicArithmetic(input)) {
    await botMsg(`🏦 I am <strong>LoanBot AI</strong>, so I only answer loan-related questions! Please enter your answer for the current loan step.`, 350, true);
    setChips(lastChips);
    userInput.disabled=false; sendBtn.disabled=false; userInput.focus(); return;
  }
  if (s==='INCOME')     await handleIncome(input);
  else if (s==='INCOME_LOW') {
    if (input==='yes_low') { session.income=session.pendingIncome; delete session.pendingIncome; await goToEMI(); }
    else await botMsg('👋 Okay! Come back when income grows. All the best! 🌟',500,true);
  }
  else if (s==='EMI')   await handleEMI(input);
  else if (s==='EMI_WARN') {
    if (input==='emi_force') { session.existingEMI=session.pendingEMI; delete session.pendingEMI; await goToEmployment(); }
    else { showHint('Please enter a lower existing EMI amount'); session.state='EMI'; await botMsg('Enter a different existing EMI amount:',400,true); }
  }
  else if (s==='EMPLOYMENT') await handleEmployment(input);
  else if (s==='CREDIT')     await handleCredit(input);
  else if (s==='LOAN_AMT')   await handleLoanAmt(input);
  else if (s==='PURPOSE')    await handlePurpose(input);
  else if (s==='TENURE')     await handleTenure(input);
  else if (s==='DONE') {
    if (input === 'bank_rates') {
      await fetchIndianBankRates(true);
    } else {
      await askGeminiFollowUp(input);
    }
    setChips([
      {label:'🇮🇳 Refresh Bank Rates',value:'bank_rates'},
      {label:'🔄 Start Over',value:'restart'},
      {label:'📥 Export',value:'export'}
    ]);
  }
  else await startConversation();

  userInput.disabled=false; sendBtn.disabled=false; userInput.focus();
}

/* ═══════════════════════════════════════════════════════════════
   EVENTS
   ═══════════════════════════════════════════════════════════════ */
sendBtn.onclick = () => dispatch(userInput.value);
userInput.onkeydown = e => { if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();dispatch(userInput.value);} };

userInput.oninput = () => {
  const len=userInput.value.length;
  charCounter.textContent = len>20?`${len}/250`:'';
  charCounter.className = `char-counter${len>220?' danger':len>180?' warn':''}`;
  // Live number hint
  if (session.state==='INCOME'||session.state==='EMI'||session.state==='LOAN_AMT') {
    const v=parseAmount(userInput.value);
    if (!isNaN(v)&&v>0) showHint(`= ${fmtL(v)}`);
  }
};

/* Theme toggle — cycle Dark → Light → Neon */
const themes=['dark','light','neon'];
let themeIdx=0;
const themeIcons=['🌙','☀️','🌈'];
$('themeToggleBtn').onclick = () => {
  themeIdx=(themeIdx+1)%3;
  document.documentElement.setAttribute('data-theme',themes[themeIdx]);
  $('themeToggleBtn').textContent=themeIcons[(themeIdx+1)%3];
  window.dispatchEvent(new Event('themechange'));
  toast(`${themes[themeIdx].charAt(0).toUpperCase()+themes[themeIdx].slice(1)} mode`,'info',1800);
};

let soundOn=true;
$('soundBtn').onclick = () => { soundOn=SFX.toggle(); $('soundBtn').textContent=soundOn?'🔊':'🔇'; toast(`Sound ${soundOn?'on':'off'}`,'info',1500); };

$('restartBtn').onclick = () => { if(confirm('Start over? Session will be lost.')) startConversation(); };
$('exportBtn').onclick  = exportReport;
$('geminiKeyBtn').onclick = () => UI.geminiKey();
$('helpBtn').onclick    = showHelp;

$('saveGeminiKeyBtn').onclick = async () => {
  const apiKey = $('geminiApiKeyInput').value.trim();
  if (!apiKey) { toast('Please paste your Gemini API key', 'warning'); return; }
  const btn = $('saveGeminiKeyBtn');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    const res = await fetch(apiUrl('/api/gemini-key'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      toast(data.error || 'Failed to save key', 'error');
    } else {
      closeModal('geminiKeyModal');
      toast('✨ Gemini API key saved!', 'success');
      if (session.result) await fetchIndianBankRates(false);
    }
  } catch {
    toast('Network error saving key', 'error');
  } finally {
    btn.disabled = false; btn.textContent = '💾 Save & Fetch Bank Rates';
  }
};

$('fullscreenBtn').onclick = () => {
  document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(()=>{});
  toast(document.fullscreenElement?'Exited fullscreen':'Fullscreen on','info',1500);
};

/* Voice */
const Voice=(()=>{
  let rec=null, active=false;
  const sup='SpeechRecognition' in window||'webkitSpeechRecognition' in window;
  return {
    toggle(onResult,onEnd) {
      if (!sup){toast('Voice not supported','error');return;}
      if(active){rec?.stop();active=false;onEnd?.();return;}
      const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
      rec=new SR(); rec.lang='en-IN'; rec.interimResults=false;
      rec.onresult=e=>{userInput.value=e.results[0][0].transcript;active=false;onEnd?.();};
      rec.onerror=()=>{active=false;onEnd?.();toast('Voice error','error');};
      rec.onend=()=>{active=false;onEnd?.();};
      rec.start(); active=true; toast('🎤 Listening…','info',2000);
    },
    isActive:()=>active
  };
})();

$('voiceBtn').onclick = () => {
  Voice.toggle(null,()=>$('voiceBtn').classList.remove('listening'));
  if(Voice.isActive()) $('voiceBtn').classList.add('listening');
  else $('voiceBtn').classList.remove('listening');
};

/* Side Panel */
$('sidePanelToggle').onclick = () => $('sidePanel').classList.toggle('open');
$('panelClose').onclick      = () => $('sidePanel').classList.remove('open');

/* Modals */
const closeModal = id => $(id).style.display='none';
$('compareClose').onclick=''; $('compareClose').onclick=()=>closeModal('compareModal');
$('amortClose').onclick   =()=>closeModal('amortModal');
$('scoreClose').onclick   =()=>closeModal('scoreModal');
$('healthClose').onclick  =()=>closeModal('healthModal');
$('prepayClose').onclick  =()=>closeModal('prepayModal');
$('geminiKeyClose').onclick=()=>closeModal('geminiKeyModal');
$('helpClose').onclick    =()=>closeModal('helpModal');

['compareModal','amortModal','scoreModal','healthModal','prepayModal','geminiKeyModal','helpModal'].forEach(id=>{
  $(id).onclick=e=>{if(e.target===$(id)) closeModal(id);};
});

$('amortSearch').oninput=()=>{
  const m=parseInt($('amortSearch').value);
  document.querySelectorAll('#amortTableWrap tr[data-month]').forEach(r=>{
    r.style.display=(!m||+r.dataset.month===m)?'':'none';
    if(+r.dataset.month===m) r.scrollIntoView({behavior:'smooth',block:'center'});
  });
  if(!$('amortSearch').value) document.querySelectorAll('#amortTableWrap tr[data-month]').forEach(r=>r.style.display='');
};

document.onkeydown=e=>{
  if(e.key==='Escape') ['compareModal','amortModal','scoreModal','healthModal','prepayModal','geminiKeyModal','helpModal'].forEach(id=>closeModal(id));
};

/* Expose for inline onclick */
window.UI=UI;

/* ══ BOOT ══ */
document.addEventListener('DOMContentLoaded', startConversation);
