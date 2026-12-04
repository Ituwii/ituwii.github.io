// Masa tenisi ölçüleri (metre). x: yan, y: yukarı (zemin 0), z: masa boyu. File z=0'da.
// Takım 0 kameraya yakın taraf (z > 0), takım 1 uzak taraf (z < 0). Tenis ile aynı düzen.
export const HALF_L = 1.37;      // masa yarı boyu
export const HALF_W = 0.7625;    // masa yarı eni
export const TABLE_H = 0.76;     // masa yüksekliği
export const NET_H = 0.1525;     // file yüksekliği (masa üstünden)
export const NET_OUT = 0.1525;   // file direklerinin masadan taşması
export const BALL_R = 0.02;
export const G = 9.81;
export const STEP = 1 / 240;

export const teamSign = (t) => (t === 0 ? 1 : -1);  // takımın kendi yarı sahası (z işareti)
export const rightSign = (t) => (t === 0 ? 1 : -1); // takımın baktığı yöne göre sağ (+x / -x)

export const FORMATS = {
  p6: { label: '6 sayı', points: 6, gamesToWin: 1 },
  p11: { label: '11 sayı', points: 11, gamesToWin: 1 },
  bo3: { label: '3 oyundan 2 (11 sayı)', points: 11, gamesToWin: 2 },
};

export const DIFFICULTY = {
  easy: { label: 'Kolay', skill: 0.3 },
  normal: { label: 'Orta', skill: 0.6 },
  hard: { label: 'Zor', skill: 0.88 },
};

// Raket açısı toleransı (derece). Bu kadarlık sapma topu etkilemez.
export const FACE_LEVELS = {
  easy: { label: 'Kolay', tol: 25 },
  normal: { label: 'Orta', tol: 15 },
  hard: { label: 'Gerçekçi', tol: 8 },
};
export const FACE_GAIN = 0.55;   // toleransın dışındaki her derece kalkış açısını bu kadar değiştirir
export const FACE_IN = 18;       // gelen falso (±1) için ideal açı kayması (°): topspin gelirse kapat
export const FACE_OWN = 12;      // kendi falson (±1) için: topspin atarken kapat, keserken aç

/** Gelen falso ve kendi vuruşuna göre ideal raket açısı (°, + açık). */
export const idealFace = (spinIn, spinOwn) => -FACE_IN * spinIn - FACE_OWN * spinOwn;
