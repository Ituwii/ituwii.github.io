// iPad: boks kalibrasyonu talimat paneli. Telefon adımı bildirir (bxcalstep), iPad büyük resimle gösterir.
// Figür ARKADAN görünür: oyuncu ekrandakini aynen taklit eder (sol = sol, ayna karışıklığı yok).

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STEPS = ['high', 'low', 'left', 'right', 'down', 'jab', 'hook', 'upper'];
const SHORT = { high: 'Gard', low: 'Alçak gard', left: 'Sola eğil', right: 'Sağa eğil', down: 'Kol aşağı', jab: 'Düz', hook: 'Kroşe', upper: 'Aparkat' };
const TIPS = {
  high: 'Yumruğun çenende, dirsek aşağıda. Telefon yumruğunun içinde.',
  low: 'Yumruğu karnının önüne indir; dirsekler gövdeye yakın.',
  left: 'Ayaklar yerinde; gövdeni ve kafanı SOLA eğ. Gard yukarıda kalsın.',
  right: 'Ayaklar yerinde; gövdeni ve kafanı SAĞA eğ. Gard yukarıda kalsın.',
  down: 'Kolunu tamamen gevşet, yanına sarkıt.',
  jab: 'Garddan ekrana doğru dümdüz uzat, hemen garda geri çek.',
  hook: 'Dirsek bükük, kol yerle paralel: yandan yatay bir yay çiz.',
  upper: 'Yumruğu biraz indir, sonra aşağıdan yukarı çeneye doğru kaldır.',
};

/* ----------------------------------------------------------- figür (SVG) */

// Arkadan görünüş: oyuncunun SAĞ kolu ekranın SAĞINDA.
const P = {
  head: [100, 42], neck: [100, 62], hip: [100, 142],
  sh: { R: [123, 70], L: [77, 70] },
  hipS: { R: [112, 142], L: [88, 142] },
};
// kol pozları: [dirsek, eldiven] (sağ kol için; sol kol x aynalanır: 200 - x)
const ARM = {
  high: [[132, 108], [113, 56]],
  low: [[130, 112], [110, 120]],
  down: [[128, 106], [130, 142]],
  open: [[134, 108], [122, 84]],
  jabOut: [[118, 70], [106, 54]],
  hookStart: [[150, 92], [150, 66]],
  hookEnd: [[128, 72], [96, 62]],
  upStart: [[128, 112], [116, 126]],
  upEnd: [[122, 92], [106, 50]],
};
const mx = ([x, y], side) => (side === 'R' ? [x, y] : [200 - x, y]);

function arm(side, pose, phone, extra = '') {
  const [e, g] = ARM[pose];
  const s = P.sh[side], el = mx(e, side), gl = mx(g, side);
  const small = pose === 'jabOut';
  const r = small ? 8 : 12;
  return `<g class="arm ${extra}">
    <path d="M${s[0]} ${s[1]} L${el[0]} ${el[1]} L${gl[0]} ${gl[1]}" class="limb"/>
    <circle cx="${gl[0]}" cy="${gl[1]}" r="${r}" class="glove ${phone ? 'ph' : ''}"/>
    ${phone ? `<rect x="${gl[0] - (small ? 3 : 4)}" y="${gl[1] - (small ? 5 : 7)}" width="${small ? 6 : 8}" height="${small ? 10 : 14}" rx="2" class="phone"/>` : ''}
  </g>`;
}

function body(lean, arms) {
  const rot = lean === 'left' ? -17 : lean === 'right' ? 17 : 0;
  return `<g transform="rotate(${rot} ${P.hip[0]} ${P.hip[1]})">
    <path d="M${P.sh.L[0]} ${P.sh.L[1]} Q100 60 ${P.sh.R[0]} ${P.sh.R[1]} L${P.hipS.R[0]} ${P.hipS.R[1]} L${P.hipS.L[0]} ${P.hipS.L[1]} Z" class="torso"/>
    <circle cx="${P.head[0]}" cy="${P.head[1]}" r="19" class="headc"/>
    ${arms}
  </g>`;
}

const legs = `<path d="M${P.hipS.L[0]} ${P.hipS.L[1]} L80 222 M${P.hipS.R[0]} ${P.hipS.R[1]} L120 222" class="limb leg"/>
  <path d="M70 224 L88 224 M112 224 L130 224" class="limb foot"/>`;

/** Bir adımın resmi. hand: telefonun olduğu el ('R' | 'L') */
export function calFigure(step, hand = 'R') {
  const ph = hand === 'L' ? 'L' : 'R', other = ph === 'R' ? 'L' : 'R';
  let inner = '', arrows = '';
  const both = (pose) => arm(ph, pose, true) + arm(other, pose, false);
  switch (step) {
    case 'high': case 'low': case 'down':
      inner = body(null, both(step));
      break;
    case 'left': case 'right': {
      inner = `<g class="ghost">${body(null, both('high'))}</g>` + body(step, both('high'));
      const d = step === 'left' ? -1 : 1;
      arrows = `<path d="M${100 + d * 8} -6 Q${100 + d * 60} -14 ${100 + d * 72} 22" class="arrow" marker-end="url(#ah)"/>`;
      break;
    }
    case 'jab':
      inner = body(null, arm(other, 'high', false) + `<g class="anim a1">${arm(ph, 'high', true)}</g><g class="anim a2">${arm(ph, 'jabOut', true)}</g>`);
      arrows = `<path d="M${ph === 'R' ? 140 : 60} 70 L${ph === 'R' ? 116 : 84} 30" class="arrow" marker-end="url(#ah)"/><text x="100" y="0" class="lbl">ekrana doğru</text>`;
      break;
    case 'hook': {
      inner = body(null, arm(other, 'high', false) + `<g class="anim a1">${arm(ph, 'hookStart', true)}</g><g class="anim a2">${arm(ph, 'hookEnd', true)}</g>`);
      const a = mx([172, 52], ph), b = mx([96, 4], ph);
      arrows = `<path d="M${a[0]} ${a[1]} Q${mx([158, -2], ph)[0]} -2 ${b[0]} ${b[1]}" class="arrow" marker-end="url(#ah)"/>`;
      break;
    }
    case 'upper': {
      inner = body(null, arm(other, 'high', false) + `<g class="anim a1">${arm(ph, 'upStart', true)}</g><g class="anim a2">${arm(ph, 'upEnd', true)}</g>`);
      const a = mx([138, 140], ph), b = mx([124, 52], ph);
      arrows = `<path d="M${a[0]} ${a[1]} Q${mx([148, 90], ph)[0]} 90 ${b[0]} ${b[1]}" class="arrow" marker-end="url(#ah)"/>`;
      break;
    }
  }
  return `<svg viewBox="0 -22 200 262" class="calfig" aria-hidden="true">
    <defs><marker id="ah" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="ahead"/></marker></defs>
    <ellipse cx="100" cy="226" rx="52" ry="7" class="shadow"/>
    ${legs}${inner}${arrows}
  </svg>`;
}

/* ------------------------------------------------------------------ panel */

/**
 * Kalibrasyon yapan telefonların panelini çizer.
 * items: [{ cid, name, color, hand, step: {idx,n,id,kind,title,text,count,need,hold,error}, done }]
 */
const BOX_KIT = { steps: STEPS, short: SHORT, tips: TIPS, figure: (id, hand) => calFigure(id, hand), note: 'Figür arkadan görünür: sen de aynı tarafa yap. Yeşil eldiven = telefonun.' };

/** item.kit verilirse başka bir oyunun adımları/figürleri kullanılır (masa tenisi: js/host/ppcal.js) */
export function renderCalPanel(el, items) {
  if (!items.length) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  el.classList.remove('hidden');
  el.classList.toggle('multi', items.length > 1);
  // aynı adımdaysa resmi yeniden çizme (animasyon baştan başlamasın)
  const keep = new Map([...el.querySelectorAll('.calcard')].map((c) => [c.dataset.key, c]));
  const html = items.map((it) => {
    const st = it.step || {};
    const kit = it.kit || BOX_KIT;
    const key = `${it.cid}|${it.done ? 'done' : st.id}|${it.hand}`;
    const prog = it.done ? 1 : st.kind === 'punch' || st.kind === 'swing' ? (st.count || 0) / (st.need || 3) : st.hold || 0;
    const dots = kit.steps.map((s, i) => `<i class="${it.done || i < st.idx ? 'done' : i === st.idx ? 'cur' : ''}" title="${kit.short[s]}"></i>`).join('');
    const fig = it.done ? '<div class="calok">✅</div>' : kit.figure(st.id, it.hand);
    const status = it.done ? 'Kalibrasyon tamam! Hazırsın.'
      : st.kind === 'punch' || st.kind === 'swing' ? `Algılanan: ${st.count || 0} / ${st.need || 3}`
        : (st.hold || 0) > 0 ? 'Böyle kal… sabit dur' : 'Bu duruşa geç ve sabit dur';
    return { key, html: `<div class="calcard card" data-key="${esc(key)}">
      <div class="calhead"><i style="background:${it.color}"></i><b>${esc(it.name)}</b><span>${it.hand === 'L' ? 'sol el' : 'sağ el'} · ${it.done ? '' : `adım ${(st.idx || 0) + 1}/${st.n || 8}`}</span></div>
      <div class="caldots">${dots}</div>
      <div class="calbody">
        <div class="calfigwrap" data-fig>${fig}${it.done ? '' : `<small>${esc(kit.note)}</small>`}</div>
        <div class="caltext">
          <h3>${it.done ? 'Hazır!' : esc(st.title || '')}</h3>
          <p class="calmain">${it.done ? 'Telefon ayarlarını kaydetti.' : esc(st.text || '')}</p>
          <p class="caltip">${it.done ? '' : esc(kit.tips[st.id] || '')}</p>
          <div class="calbar"><i style="width:${Math.round(prog * 100)}%"></i></div>
          <div class="calstatus">${status}</div>
          ${st.error && !it.done ? `<div class="calerr">⚠️ ${esc(st.error)}</div>` : ''}
        </div>
      </div>
    </div>` };
  });
  const wrap = document.createElement('div');
  wrap.innerHTML = `<div class="calgrid">${html.map((h) => h.html).join('')}</div>`;
  // resmi koru
  for (const c of wrap.querySelectorAll('.calcard')) {
    const old = keep.get(c.dataset.key);
    if (old) c.querySelector('[data-fig]').replaceWith(old.querySelector('[data-fig]'));
  }
  el.replaceChildren(...wrap.childNodes);
}

export { STEPS as CAL_STEP_IDS };
