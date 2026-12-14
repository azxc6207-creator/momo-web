"""用舊版 Python 核心（mahjong_core.py）產生對照資料，給 JS 版逐項比對。

用法：python3 tests/gen_fixtures.py /path/to/momo   （momo = 舊版 Python 專案資料夾）
只使用合成資料（虛構玩家名稱、隨機操作），不含任何個人資料。
"""
import json
import random
import sys

sys.path.insert(0, sys.argv[1])
from mahjong_core import (DEFAULT_TAI_TABLE, Game, Rules, aggregate_players, check_conflicts,  # noqa: E402
                          compute_hand_tai, settlement)

rng = random.Random(20261214)
NAMES = ["鼠爸", "鼠媽", "熊寶", "鼠寶", "阿強", "小明", "A'B", "李 華", "王　五", "🀄麻"]
TABLE = {r["名稱"]: r["台數"] for r in DEFAULT_TAI_TABLE}


def snap(g):
    return {"scores": list(g.scores), "dealer": g.dealer, "streak": g.streak, "wind_round": g.wind_round,
            "dealer_turns": g.dealer_turns, "hand_no": g.hand_no, "jiang": g.jiang,
            "label": g.round_label(), "players": list(g.players), "hist": len(g.history)}


def random_rules():
    return {"base": rng.choice([0, 25, 50, 100, 300]), "tai_value": rng.choice([5, 10, 20, 50]),
            "dealer_tai": rng.choice([0, 1, 2]), "streak_tai": rng.choice([0, 1, 2]),
            "streak_cap": rng.choice([0, 0, 3, 5]), "draw_keep_dealer": rng.random() < 0.7,
            "draw_count_streak": rng.random() < 0.6}


def random_op():
    r = rng.random()
    if r < 0.55:
        kind = rng.choice(["自摸", "放槍", "放槍", "亂寫"] if rng.random() < 0.05 else ["自摸", "放槍"])
        winner = rng.randrange(4)
        disc = rng.randrange(4) if (kind != "自摸" or rng.random() < 0.3) else None
        if kind == "放槍" and rng.random() < 0.05:
            disc = winner
        override = None
        if rng.random() < 0.15:
            override = {str(rng.randrange(4)): rng.choice([-10, 0, 50, 777, 1234])}
        return {"op": "win", "winner": winner, "kind": kind, "hand_tai": rng.randrange(0, 25),
                "discarder": disc, "items": rng.sample(list(TABLE), rng.randrange(0, 4)),
                "override": override}
    if r < 0.70:
        return {"op": "draw"}
    if r < 0.78:
        return {"op": "adjust", "deltas": [rng.choice([0, 0, -100, 50, 300, 7]) for _ in range(4)],
                "note": rng.choice(["", "罰款", "補差額 ✓"])}
    if r < 0.86:
        order = list(range(4))
        rng.shuffle(order)
        if rng.random() < 0.05:
            order = [0, 0, 1, 2]
        return {"op": "reseat", "order": order}
    if r < 0.91:
        return {"op": "set_dealer", "i": rng.choice([0, 1, 2, 3, 3, 4]), "streak": rng.choice([0, 1, 4, -2])}
    return {"op": "undo"}


def apply(g, op):
    name = op["op"]
    if name == "win":
        g.apply_win(op["winner"], op["kind"], op["hand_tai"], op["discarder"], op["items"], op["override"])
    elif name == "draw":
        g.apply_draw()
    elif name == "adjust":
        g.apply_adjust(op["deltas"], op["note"])
    elif name == "reseat":
        g.reseat(op["order"])
    elif name == "set_dealer":
        g.set_dealer(op["i"], op["streak"])
    elif name == "undo":
        return g.undo()


def build_game(idx):
    players = rng.sample(NAMES, 4)
    rules = random_rules()
    g = Game(players=players, rules=Rules(**rules), no=idx + 1, created="2026-01-01")
    ops = []
    for _ in range(rng.randrange(5, 90)):
        op = random_op()
        try:
            res = apply(g, op)
            err = None
        except ValueError as e:
            res, err = None, str(e)
        ops.append({"op": op, "error": err, "result": res, "after": snap(g)})
    jiangs = sorted({h.get("jiang", 1) for h in g.history} | {None}, key=lambda x: (x is not None, x or 0))
    expected = {
        "json": json.loads(g.to_json()),
        "stats": {str(j): g.stats(j) for j in jiangs},
        "scope_scores": {str(j): g.scope_scores(j) for j in jiangs},
        "hands": {str(j): g.hands_played(j) for j in jiangs},
        "trend": {str(j): g.trend(j) for j in jiangs},
        "history_rows": g.history_rows(),
        "settlement": settlement(g.scores),
        "seat_winds": [g.seat_wind(i) for i in range(4)],
        "bonus": [g.effective_streak(), g.dealer_bonus_tai()],
    }
    return {"players": players, "rules": rules, "no": idx + 1, "ops": ops, "expected": expected}, g


games, objs = [], []
for i in range(50):
    data, g = build_game(i)
    games.append(data)
    objs.append(g)

# 跨牌局合併統計：每次隨機挑幾場
aggs = []
for _ in range(25):
    pick = rng.sample(range(len(objs)), rng.randrange(1, 6))
    aggs.append({"games": pick, "expected": aggregate_players([objs[k] for k in pick])})

# 台數與提示
tai_cases = []
names = list(TABLE) + ["不存在的牌型"]
for _ in range(300):
    sel = rng.sample(names, rng.randrange(0, 6))
    kind = rng.choice(["自摸", "放槍"])
    extra = rng.choice([0, 0, 1, 3])
    table = dict(TABLE) if rng.random() < 0.9 else {k: v for k, v in TABLE.items() if k != "自摸"}
    total, breakdown = compute_hand_tai(table, sel, kind, extra)
    tai_cases.append({"table": table, "sel": sel, "kind": kind, "extra": extra,
                      "total": total, "breakdown": breakdown, "conflicts": check_conflicts(sel, kind)})

# 最少轉帳
settle_cases = []
for _ in range(300):
    scores = [rng.randrange(-500, 500) for _ in range(4)]
    if rng.random() < 0.5:
        scores[3] = -sum(scores[:3])
    settle_cases.append({"scores": scores, "expected": settlement(scores)})

# 舊存檔相容：缺 jiang、缺 before.jiang 的 JSON
legacy = json.loads(json.dumps(games[0]["expected"]["json"]))
for h in legacy["history"]:
    h.pop("jiang", None)
    h["before"].pop("jiang", None)
legacy.pop("jiang", None)
lg = Game.from_json(json.dumps(legacy))
legacy_case = {"input": legacy, "stats": lg.stats(), "stats_j1": lg.stats(1), "scores_j1": lg.scope_scores(1)}
lg.undo()
legacy_case["after_undo"] = json.loads(lg.to_json())

out = {"games": games, "aggregates": aggs, "tai": tai_cases, "settlement": settle_cases, "legacy": legacy_case,
       "default_tai_table": DEFAULT_TAI_TABLE}
path = "tests/fixtures/core-parity.json"
with open(path, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
n_ops = sum(len(g["ops"]) for g in games)
n_err = sum(1 for g in games for o in g["ops"] if o["error"])
print(f"games={len(games)} ops={n_ops} errors={n_err} -> {path}")
