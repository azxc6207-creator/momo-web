// 牌局：計分、連莊、換莊、復原、換座位、統計。由 mahjong_core.py 的 Game 一對一移植。
// JSON 欄位名稱、順序與 Python 版相同，舊存檔／備份可互相讀取。
import { WINDS, makeRules } from "./rules.js";

const mod4 = (n) => ((n % 4) + 4) % 4;
const int = (v) => Math.trunc(Number(v));
const clone = (o) => JSON.parse(JSON.stringify(o));
const range4 = [0, 1, 2, 3];

export const STAT_KEYS = ["zimo", "zimo_amt", "ron", "ron_amt", "discard", "discard_amt",
  "zimo_paid", "zimo_paid_amt", "adjust", "net"];

export class Game {
  constructor({ players, rules, dealer = 0, streak = 0, wind_round = 0, dealer_turns = 0, hand_no = 1,
    scores = null, history = [], no = 1, created = "", jiang = 1 }) {
    if (!Array.isArray(players) || players.length !== 4) throw new Error("需要 4 位玩家");
    this.players = players;
    this.rules = makeRules(rules || {});
    this.dealer = dealer;
    this.streak = streak;
    this.wind_round = wind_round;     // 圈風：0 東 … 3 北
    this.dealer_turns = dealer_turns; // 本圈已輪過幾位莊家：0~3
    this.hand_no = hand_no;
    this.scores = scores === null ? [0, 0, 0, 0] : scores;
    this.history = history;
    this.no = no;                     // 牌局編號
    this.created = created;           // 建立日期（YYYY-MM-DD）
    this.jiang = jiang;               // 第幾將
  }

  // ---------- 狀態 ----------
  seatWind(i) { return WINDS[mod4(i - this.dealer)]; }
  roundLabel() { return `${WINDS[this.wind_round]}圈${WINDS[this.dealer_turns]}風`; }
  effectiveStreak() {
    const cap = this.rules.streak_cap;
    return cap && cap > 0 ? Math.min(this.streak, cap) : this.streak;
  }
  dealerBonusTai() { return this.rules.dealer_tai + this.effectiveStreak() * this.rules.streak_tai; }

  // ---------- 結算 ----------
  calcWin(winner, kind, handTai, discarder = null, amountOverride = null) {
    const override = new Map(Object.entries(amountOverride || {}).map(([k, v]) => [int(k), int(v)]));
    let payers;
    if (kind === "自摸") {
      payers = range4.filter((i) => i !== winner);
    } else if (kind === "放槍") {
      if (discarder === null || discarder === undefined || discarder === winner) {
        throw new Error("放槍需指定放槍者，且不能是胡牌者");
      }
      payers = [discarder];
    } else {
      throw new Error("kind 必須是 自摸 或 放槍");
    }
    const payments = [];
    for (const p of payers) {
      const involved = this.dealer === winner || this.dealer === p;
      const tai = handTai + (involved ? this.dealerBonusTai() : 0);
      let amount = this.rules.base + tai * this.rules.tai_value;
      const manual = override.has(p);
      if (manual) {
        if (override.get(p) < 0) throw new Error("手動金額不能是負數");
        amount = override.get(p);
      }
      payments.push({ payer: p, tai, amount, dealer_involved: involved, manual });
    }
    const deltas = [0, 0, 0, 0];
    for (const pay of payments) {
      deltas[pay.payer] -= pay.amount;
      deltas[winner] += pay.amount;
    }
    return { payments, deltas };
  }

  // ---------- 換莊 ----------
  _rotate() {
    this.dealer = (this.dealer + 1) % 4;
    this.streak = 0;
    this.dealer_turns += 1;
    if (this.dealer_turns >= 4) {
      this.dealer_turns = 0;
      this.wind_round = (this.wind_round + 1) % 4;
      if (this.wind_round === 0) this.jiang += 1;
    }
  }

  _snapshot() {
    return { dealer: this.dealer, streak: this.streak, wind_round: this.wind_round,
      dealer_turns: this.dealer_turns, hand_no: this.hand_no, jiang: this.jiang };
  }

  // ---------- 登記 ----------
  applyWin(winner, kind, handTai, discarder = null, items = null, amountOverride = null) {
    const result = this.calcWin(winner, kind, handTai, discarder, amountOverride);
    const entry = {
      type: "win", hand_no: this.hand_no, label: this.roundLabel(), jiang: this.jiang,
      dealer: this.dealer, streak: this.streak, winner, kind,
      discarder: discarder === undefined ? null : discarder,
      hand_tai: handTai, items: items || [],
      payments: result.payments, deltas: result.deltas, before: this._snapshot(),
    };
    for (let i = 0; i < 4; i++) this.scores[i] += result.deltas[i];
    if (winner === this.dealer) this.streak += 1;
    else this._rotate();
    this.hand_no += 1;
    this.history.push(entry);
    return entry;
  }

  applyDraw() {
    const entry = {
      type: "draw", hand_no: this.hand_no, label: this.roundLabel(), jiang: this.jiang,
      dealer: this.dealer, streak: this.streak, deltas: [0, 0, 0, 0], before: this._snapshot(),
    };
    if (this.rules.draw_keep_dealer) {
      if (this.rules.draw_count_streak) this.streak += 1;
    } else {
      this._rotate();
    }
    this.hand_no += 1;
    this.history.push(entry);
    return entry;
  }

  /** 手動調整積分（不影響莊家、連莊與局數，可用復原取消）。 */
  applyAdjust(deltas, note = "") {
    const d = deltas.map(int);
    if (d.length !== 4) throw new Error("需要 4 位玩家的調整值");
    if (!d.some((x) => x !== 0)) throw new Error("調整值全為 0");
    const entry = {
      type: "adjust", hand_no: this.hand_no, label: this.roundLabel(), jiang: this.jiang,
      dealer: this.dealer, streak: this.streak, deltas: d, note, before: this._snapshot(),
    };
    for (let i = 0; i < 4; i++) this.scores[i] += d[i];
    this.history.push(entry);
    return entry;
  }

  /** 換座位。order[k] = 新的第 k 個座位原本是哪一位玩家（舊座位編號）。 */
  reseat(order) {
    if (JSON.stringify([...order].sort((a, b) => a - b)) !== "[0,1,2,3]") {
      throw new Error("座位必須是 4 位不同的玩家");
    }
    const inv = {};
    order.forEach((old, nw) => { inv[old] = nw; });
    const permute = (seq) => order.map((old) => seq[old]);
    this.players = permute(this.players);
    this.scores = permute(this.scores);
    this.dealer = inv[this.dealer];
    for (const h of this.history) {
      h.dealer = inv[h.dealer];
      h.deltas = permute(h.deltas);
      h.before.dealer = inv[h.before.dealer];
      if (h.winner !== undefined && h.winner !== null) h.winner = inv[h.winner];
      if (h.discarder !== undefined && h.discarder !== null) h.discarder = inv[h.discarder];
      for (const pay of h.payments || []) pay.payer = inv[pay.payer];
    }
  }

  /** 直接指定莊家（座位編號）與連莊數；圈風、局數不變。 */
  setDealer(i, streak = 0) {
    if (![0, 1, 2, 3].includes(i)) throw new Error("座位編號必須是 0~3");
    this.dealer = i;
    this.streak = Math.max(0, int(streak));
  }

  undo() {
    if (!this.history.length) return false;
    const entry = this.history.pop();
    for (let i = 0; i < 4; i++) this.scores[i] -= entry.deltas[i];
    const b = entry.before;
    this.dealer = b.dealer;
    this.streak = b.streak;
    this.wind_round = b.wind_round;
    this.dealer_turns = b.dealer_turns;
    this.hand_no = b.hand_no;
    this.jiang = b.jiang === undefined ? this.jiang : b.jiang; // 舊存檔沒有這個欄位
    return true;
  }

  // ---------- 統計 ----------
  _inScope(h, jiang) { return jiang === null || jiang === undefined || (h.jiang === undefined ? 1 : h.jiang) === jiang; }

  scopeScores(jiang = null) {
    if (jiang === null) return [...this.scores];
    const out = [0, 0, 0, 0];
    for (const h of this.history) {
      if (this._inScope(h, jiang)) for (let i = 0; i < 4; i++) out[i] += h.deltas[i];
    }
    return out;
  }

  handsPlayed(jiang = null) {
    return this.history.filter((h) => (h.type === "win" || h.type === "draw") && this._inScope(h, jiang)).length;
  }

  stats(jiang = null) {
    const res = range4.map(() => Object.fromEntries(STAT_KEYS.map((k) => [k, 0])));
    for (const h of this.history) {
      if (!this._inScope(h, jiang)) continue;
      for (let i = 0; i < 4; i++) res[i].net += h.deltas[i];
      if (h.type === "adjust") {
        for (let i = 0; i < 4; i++) res[i].adjust += h.deltas[i];
      } else if (h.type === "win") {
        const w = h.winner;
        const total = h.payments.reduce((s, p) => s + p.amount, 0);
        if (h.kind === "自摸") {
          res[w].zimo += 1;
          res[w].zimo_amt += total;
          for (const p of h.payments) {
            res[p.payer].zimo_paid += 1;
            res[p.payer].zimo_paid_amt += p.amount;
          }
        } else {
          res[w].ron += 1;
          res[w].ron_amt += total;
          const d = h.discarder;
          res[d].discard += 1;
          res[d].discard_amt += total;
        }
      }
    }
    const hands = this.handsPlayed(jiang);
    for (const r of res) {
      r.hands = hands;
      r.wins = r.zimo + r.ron;
    }
    return res;
  }

  trend(jiang = null) {
    let cur = [0, 0, 0, 0];
    const rows = [[...cur]];
    for (const h of this.history) {
      if (this._inScope(h, jiang)) {
        cur = cur.map((c, i) => c + h.deltas[i]);
        rows.push([...cur]);
      }
    }
    return rows;
  }

  historyRows() {
    return this.history.map((h) => {
      let result;
      if (h.type === "win") {
        const how = h.kind === "自摸" ? "自摸" : `${this.players[h.discarder]} 放槍`;
        const manual = h.payments.some((p) => p.manual) ? "，手動金額" : "";
        result = `${this.players[h.winner]} ${how}（牌型 ${h.hand_tai} 台${manual}）`;
      } else if (h.type === "adjust") {
        result = "手動調整積分" + (h.note ? `：${h.note}` : "");
      } else {
        result = "流局";
      }
      const row = { 把: h.hand_no, 局: h.label, 莊家: this.players[h.dealer], 連莊: h.streak, 結果: result };
      this.players.forEach((name, i) => { row[name] = h.deltas[i]; });
      return row;
    });
  }

  // ---------- 存讀檔 ----------
  toObject() {
    return { players: this.players, rules: this.rules, dealer: this.dealer, streak: this.streak,
      wind_round: this.wind_round, dealer_turns: this.dealer_turns, hand_no: this.hand_no,
      scores: this.scores, history: this.history, no: this.no, created: this.created, jiang: this.jiang };
  }
  toJSON() { return this.toObject(); }
  toJsonText(indent = 2) { return JSON.stringify(this.toObject(), null, indent === null ? undefined : indent); }

  static fromJsonText(text) { return Game.fromObject(JSON.parse(text)); }
  static fromObject(obj) { return new Game(clone(obj)); }
}

/** 把多場牌局依玩家名稱合併成累計戰績，依淨額由高到低排序。 */
export function aggregatePlayers(games) {
  const acc = new Map();
  for (const g of games) {
    if (g === null || g === undefined) continue;
    const st = g.stats(null);
    const draws = g.history.filter((h) => h.type === "draw").length;
    const hands = g.handsPlayed(null);
    g.players.forEach((name, i) => {
      if (!acc.has(name)) {
        acc.set(name, { name, games: 0, hands: 0, draws: 0, ...Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) });
      }
      const a = acc.get(name);
      a.games += 1;
      a.hands += hands;
      a.draws += draws;
      for (const k of STAT_KEYS) a[k] += st[i][k];
    });
  }
  return [...acc.values()].sort((a, b) => b.net - a.net);
}
