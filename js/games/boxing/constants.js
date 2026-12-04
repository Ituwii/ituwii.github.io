// Boks sabitleri (docs/oyunlar/boks.md)

export const HP = 100;
export const ROUND_T = 60;          // sn
export const BREAK_T = 8;           // raunt arası
export const BREAK_MAX = 60;        // kalibrasyon için raunt arası en fazla bu kadar uzar
export const INTRO_T = 3;           // "GARD AL" süresi
export const BREAK_HEAL = 20;

/** Yumruğun oyundaki yol süresi (telefonda algılandıktan sonra hedefe varış) */
export const TRAVEL = { jab: 0.22, hook: 0.32, upper: 0.34 };
/** İsabetten sonra o elin toparlanma süresi */
export const RECOVER = { jab: 0.3, hook: 0.45, upper: 0.5 };
/** Yumruk atan boksör isabetten sonra bu kadar daha açık kalır */
export const OPEN_AFTER = 0.12;
export const DAMAGE = { jab: 5, hook: 8, upper: 11 };
export const BODY_DAMAGE = 0.8;

/** Kafaya yumrukta savunma çarpanı (alınan hasar). 0 = ıska (sıyrıldı) */
export const DEF_HEAD = {
  high: { jab: 0.1, hook: 0.45, upper: 1.0 },
  low: { jab: 1.1, hook: 1.1, upper: 0.3 },
  left: { jab: 0, hook: 0, upper: 1.0 },
  right: { jab: 0, hook: 0, upper: 1.0 },
  open: { jab: 1.0, hook: 1.0, upper: 1.0 },
  down: { jab: 1.25, hook: 1.25, upper: 1.25 },
};
/** Gövdeye yumrukta savunma çarpanı */
export const DEF_BODY = { high: 1.0, low: 0.15, left: 0.8, right: 0.8, open: 1.0, down: 1.25 };

export const COUNTER_WIN = 0.7;     // başarılı savunmadan sonra karşı yumruk penceresi
export const COUNTER_MULT = 1.5;
export const STUN_T = 0.5;          // temiz kroşe/aparkat sersemletir
export const RESOLVE_DELAY = 0.08;  // isabet, geç gelen poz mesajları için bu kadar bekleyip çözülür

export const KD_COUNT = 10;         // nakavt sayımı
export const GETUP_BASE = 6;        // kalkmak için gereken yumruk: 6 + 4 × (önceki düşüş)
export const GETUP_PER = 4;
export const TKO_KD = 3;            // maçta 3. düşüş = TKO
export const GETUP_HP = [40, 30, 20];

export const CPU_LEVEL = {
  easy: { react: 0.34, defend: 0.35, rate: 1.5, power: 0.65, combo: 0.15, read: 0.2, getup: 0.55 },
  normal: { react: 0.26, defend: 0.6, rate: 1.05, power: 0.8, combo: 0.3, read: 0.45, getup: 0.75 },
  hard: { react: 0.19, defend: 0.82, rate: 0.75, power: 0.95, combo: 0.45, read: 0.7, getup: 0.9 },
};

export const PUNCH_NAMES = { jab: 'Düz', hook: 'Kroşe', upper: 'Aparkat' };
export const POSE_NAMES = { high: 'Gard', low: 'Alçak gard', left: 'Sola eğil', right: 'Sağa eğil', down: 'Kol aşağı', open: 'Açık' };
