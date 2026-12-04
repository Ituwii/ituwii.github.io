import { FORMATS } from './constants.js';

/**
 * Masa tenisi skoru: N sayı, 2 fark; servis her 2 sayıda (beraberlik bölgesinde her sayıda) değişir.
 * order: servis dönüş sırası (oyuncu indeksleri). Tekler [A, B]; çiftler [A1, B1, A2, B2]
 * (gerçek kural: A1→B1, B1→A2, A2→B2, B2→A1). Karşılayan = sıradaki.
 */
export class PPScore {
  constructor(format, teamNames, order) {
    this.fmt = FORMATS[format] || FORMATS.p11;
    this.names = teamNames;
    this.order = order;
    this.points = [0, 0];
    this.games = [0, 0];
    this.gameNo = 0;
    this.winner = null;
  }

  get target() { return this.fmt.points; }
  get pointNo() { return this.points[0] + this.points[1]; }
  get deuce() { return this.points[0] >= this.target - 1 && this.points[1] >= this.target - 1; }

  /** Kaçıncı servis dönüşünde olduğumuz */
  turn() {
    const k = this.pointNo, d = (this.target - 1) * 2;
    const t = k < d ? Math.floor(k / 2) : (this.target - 1) + (k - d);
    return t + this.gameNo; // her oyunda ilk servis bir sonrakine geçer
  }

  serverIndex() { const n = this.order.length; return this.order[this.turn() % n]; }
  receiverIndex() { const n = this.order.length; return this.order[(this.turn() + 1) % n]; }

  pointLabel(team) { return String(this.points[team]); }

  /** Sayıyı takıma ver. Döner: {team, gameWon, matchWon, call} */
  award(team) {
    if (this.winner != null) return { team, gameWon: false, matchWon: true, call: '' };
    this.points[team]++;
    const me = this.points[team], op = this.points[1 - team];
    let gameWon = false, matchWon = false, call;
    if (me >= this.target && me - op >= 2) {
      gameWon = true;
      this.games[team]++;
      if (this.games[team] >= this.fmt.gamesToWin) { matchWon = true; this.winner = team; }
      call = matchWon ? `Maç ${this.names[team]}!` : `Oyun ${this.names[team]}! (${this.games[0]}–${this.games[1]})`;
      if (!matchWon) { this.points = [0, 0]; this.gameNo++; }
    } else if (this.deuce && me === op) {
      call = `${me}–${op} · eşitlik`;
    } else if (me >= this.target - 1 && me > op) {
      call = me - op >= 1 && op >= this.target - 1 ? `Avantaj ${this.names[team]}` : `${this.points[0]}–${this.points[1]} · oyun sayısı`;
    } else {
      call = `${this.points[0]}–${this.points[1]}`;
    }
    return { team, gameWon, matchWon, call };
  }
}
