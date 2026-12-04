// iPad: masa tenisi kalibrasyonu için resimli talimat (boks panelini kullanır: renderCalPanel item.kit).
// Figür ARKADAN görünür; telefon = raket. Kırmızı yüz forehand, siyah yüz backhand.

const SHORT = { fh: 'Forehand', bh: 'Backhand' };
const TIPS = {
  fh: 'Raket gövdenin sağında (solaksan solunda). Kolunu geriden öne, ekranın ortasına doğru savur. Telefonu elinde çevirme.',
  bh: 'Raket gövdenin önünde, dirsek önde. Bileğini dışa doğru açarak ekranın ortasına savur. Telefonu elinde çevirme: diğer yüzü kendiliğinden vurur.',
};

function paddle(x, y, rot, face) {
  return `<g transform="translate(${x} ${y}) rotate(${rot})">
    <rect x="-3" y="0" width="6" height="16" rx="2" class="ppgrip"/>
    <ellipse cx="0" cy="-12" rx="13" ry="15" class="${face === 'fh' ? 'ppred' : 'ppblack'}"/>
  </g>`;
}

/** Bir adımın resmi (arkadan). hand: 'R' | 'L' */
export function ppFigure(step, hand = 'R') {
  const m = hand === 'L' ? -1 : 1;
  const X = (x) => 100 + (x - 100) * m;
  const sh = [X(123), 70];
  // [dirsek, el, raket açısı] başlangıç ve bitiş
  const P = step === 'fh'
    ? { a: [[X(150), 100], [X(168), 92], 25 * m], b: [[X(118), 84], [X(92), 52], -30 * m] }
    : { a: [[X(118), 96], [X(84), 98], -60 * m], b: [[X(128), 80], [X(140), 50], 20 * m] };
  const arm = (k, cls) => {
    const [e, h, r] = P[k];
    return `<g class="anim ${cls}"><path d="M${sh[0]} ${sh[1]} L${e[0]} ${e[1]} L${h[0]} ${h[1]}" class="limb"/>${paddle(h[0], h[1], r, step)}</g>`;
  };
  const a = P.a[1], b = P.b[1];
  const other = [X(77), 70];
  return `<svg viewBox="0 -22 200 262" class="calfig" aria-hidden="true">
    <defs><marker id="pah" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="ahead"/></marker></defs>
    <rect x="40" y="-14" width="120" height="20" rx="3" class="pptable"/>
    <text x="100" y="-24" class="lbl">ekran / masa</text>
    <ellipse cx="100" cy="226" rx="52" ry="7" class="shadow"/>
    <path d="M88 142 L76 222 M112 142 L124 222" class="limb leg"/>
    <path d="M66 224 L84 224 M116 224 L134 224" class="limb foot"/>
    <path d="M77 70 Q100 60 123 70 L112 142 L88 142 Z" class="torso"/>
    <circle cx="100" cy="42" r="19" class="headc"/>
    <path d="M${other[0]} ${other[1]} L${X(62)} 104 L${X(78)} 120" class="limb"/>
    ${arm('a', 'a1')}${arm('b', 'a2')}
    <path d="M${a[0]} ${a[1] - 18} Q${(a[0] + b[0]) / 2} ${Math.min(a[1], b[1]) - 46} ${b[0]} ${b[1] - 30}" class="arrow" marker-end="url(#pah)"/>
  </svg>`;
}

export const PP_KIT = { steps: ['fh', 'bh'], short: SHORT, tips: TIPS, figure: ppFigure, note: 'Figür arkadan görünür. Telefon = raket: kırmızı yüz forehand, siyah yüz backhand.' };
