"""Small-Cap Signal Detection Engine
Tier 1-4 signal detection, context tags, warnings, and ranking.
All thresholds from 8+ simulation scripts across 729 records.
"""
from datetime import datetime
from config import (
    TIER1_SIGNALS, ANTI_SIGNALS, BEARISH_WARNINGS,
    LONG_EDGE_WEIGHTS, DAYTRADE_WEIGHTS,
    OPTIMAL_BANDS, CONTEXT_TAGS, REGIME_THRESHOLDS,
    TREND_WINDOWS, TREND_SIGNALS, TREND_ANTI_SIGNALS,
    BOMB_THRESHOLDS, JACKPOT_PATTERNS,
)


def _v(row, key, default=0):
    """Safe value extraction from sqlite3.Row or dict."""
    try:
        val = row[key]
        if val is None:
            return default
        # NaN check: float('nan') != float('nan')
        if isinstance(val, float) and val != val:
            return default
        return val
    except (KeyError, IndexError):
        return default


# ============================================================
# TIER 1: Primary Signals
# ============================================================

def detect_volume_collapse(today, yesterday):
    """vol_today / vol_yesterday < 0.3 -> +17.73% 5D"""
    vol_today = _v(today, "mc_volume", 0)
    vol_yest = _v(yesterday, "mc_volume", 0)
    if vol_yest > 0 and vol_today > 0:
        ratio = vol_today / vol_yest
        if ratio < TIER1_SIGNALS["VOLUME_COLLAPSE"]["vol_ratio"]:
            return {"signal": "VOLUME_COLLAPSE", "ratio": round(ratio, 3),
                    **TIER1_SIGNALS["VOLUME_COLLAPSE"]}
    return None


def detect_low_voi(uw_rows):
    """UW volume/open_interest < 0.3 -> +17.64% 5D"""
    if not uw_rows:
        return None
    total_vol = sum(_v(r, "volume", 0) for r in uw_rows)
    total_oi = sum(_v(r, "open_interest", 0) for r in uw_rows)
    if total_oi > 0:
        ratio = total_vol / total_oi
        if ratio < TIER1_SIGNALS["LOW_VOI"]["threshold"]:
            return {"signal": "LOW_VOI", "ratio": round(ratio, 3),
                    **TIER1_SIGNALS["LOW_VOI"]}
    return None


def detect_dc_falling_3d(rows_3d):
    """DC today < DC-1 < DC-2 -> +15.70% 5D. rows_3d = [today, d-1, d-2]"""
    if len(rows_3d) < 3:
        return None
    dc = [_v(r, "delta_conviction", 0) for r in rows_3d]
    if dc[0] < dc[1] < dc[2] and dc[0] > 0:
        return {"signal": "DC_FALLING_3D", "dc_values": [round(d, 3) for d in dc],
                **TIER1_SIGNALS["DC_FALLING_3D"]}
    return None


def detect_reversal(row):
    """vol<0.5x + DC>0.4 + score<30 -> +12.28% 5D"""
    cfg = TIER1_SIGNALS["REVERSAL"]
    vol = _v(row, "volume_spike", 1)
    dc = _v(row, "delta_conviction", 0)
    score = _v(row, "combined_score", 50)
    if vol < cfg["max_vol"] and dc > cfg["min_dc"] and score < cfg["max_score"]:
        return {"signal": "REVERSAL", "vol": round(vol, 2), "dc": round(dc, 3),
                "score": round(score, 1), **cfg}
    return None


def detect_ignored(row):
    """mc_score<10 AND uw_score<10 -> +10.56% 5D"""
    cfg = TIER1_SIGNALS["IGNORED"]
    mc = _v(row, "mc_score", 50)
    uw = _v(row, "uw_score", 50)
    if mc < cfg["max_mc"] and uw < cfg["max_uw"]:
        return {"signal": "IGNORED", "mc_score": round(mc, 1),
                "uw_score": round(uw, 1), **cfg}
    return None


def detect_first_whale(today, yesterday):
    """Whale today + no whale yesterday -> +7.26% 5D"""
    wh_today = _v(today, "uw_whale_count", 0)
    wh_yest = _v(yesterday, "uw_whale_count", 0)
    if wh_today >= 1 and wh_yest == 0:
        return {"signal": "FIRST_WHALE", "whales_today": wh_today,
                **TIER1_SIGNALS["FIRST_WHALE"]}
    return None


def detect_single_big_bet(uw_rows):
    """1 UW trade + prem>$100K -> +7.28% 5D"""
    if not uw_rows:
        return None
    cfg = TIER1_SIGNALS["SINGLE_BIG_BET"]
    big_trades = [r for r in uw_rows if _v(r, "premium", 0) >= cfg["min_prem"]]
    if len(big_trades) == 1:
        prem = _v(big_trades[0], "premium", 0)
        return {"signal": "SINGLE_BIG_BET", "premium": round(prem),
                **cfg}
    return None


def detect_balanced_gamma(row):
    """Call gamma 50-70% of total -> +25.88% 5D"""
    cfg = TIER1_SIGNALS["BALANCED_GAMMA"]
    cg = abs(_v(row, "mc_call_gamma", 0))
    pg = abs(_v(row, "mc_put_gamma", 0))
    total = cg + pg
    if total > 0:
        ratio = cg / total
        if cfg["low"] <= ratio <= cfg["high"]:
            return {"signal": "BALANCED_GAMMA", "call_gamma_pct": round(ratio, 3),
                    **cfg}
    return None


def detect_all_tier1(row, yesterday, rows_3d, uw_rows):
    """Run all Tier 1 detectors. Returns list of signal dicts."""
    signals = []
    for fn, args in [
        (detect_volume_collapse, (row, yesterday)),
        (detect_dc_falling_3d, (rows_3d,)),
        (detect_reversal, (row,)),
        (detect_ignored, (row,)),
        (detect_first_whale, (row, yesterday)),
        (detect_balanced_gamma, (row,)),
    ]:
        result = fn(*args)
        if result:
            signals.append(result)

    # UW-dependent signals
    for fn, args in [
        (detect_low_voi, (uw_rows,)),
        (detect_single_big_bet, (uw_rows,)),
    ]:
        result = fn(*args)
        if result:
            signals.append(result)

    return signals


# ============================================================
# Bomb Detection (explosive drop risk)
# ============================================================

def detect_bomb(row, uw_rows):
    """Detect BOMB pattern: low whale count + high volume/PI signals explosive move.
    Returns signal dict or None.
    """
    cfg = BOMB_THRESHOLDS
    whales = len(uw_rows) if uw_rows else 0
    vol = _v(row, "volume_spike", 1)
    pi = _v(row, "premium_imbalance", 0)
    score = _v(row, "combined_score", 0)

    if whales >= cfg["max_whales"]:
        return None

    triggered = False
    detail_parts = []

    # Extreme volume bypasses all
    if vol >= cfg["extreme_vol"]:
        triggered = True
        detail_parts.append(f"Vol {vol:.1f}x (extreme)")

    # Volume + PI
    vp = cfg["vol_pi"]
    if vol >= vp["min_vol"] and pi > vp["min_pi"]:
        triggered = True
        detail_parts.append(f"Vol {vol:.1f}x + PI {pi:.2f}")

    # Score + PI
    sp = cfg["score_pi"]
    if score >= sp["min_score"] and pi > sp["min_pi"]:
        triggered = True
        detail_parts.append(f"Score {score:.0f} + PI {pi:.2f}")

    if not triggered:
        return None

    return {
        "signal": "BOMB",
        "detail": "; ".join(detail_parts),
        "whales": whales,
        "edge_5d": -10.0,
        "hold": "5D",
        "description": "Explosive drop risk: low whales + high volume/PI",
    }


# ============================================================
# Jackpot Pattern Detection (MOONSHOT, NEAR_MOONSHOT, BREWING_MOON)
# ============================================================

def detect_jackpot_patterns(row, uw_rows):
    """Detect jackpot patterns based on PI, DC, whale count, and score.
    Returns list of matched pattern dicts.
    """
    pi = _v(row, "premium_imbalance", 0)
    dc = _v(row, "delta_conviction", 0)
    score = _v(row, "combined_score", 0)
    whales = len(uw_rows) if uw_rows else 0

    matches = []
    for name, cfg in JACKPOT_PATTERNS.items():
        if pi < cfg["min_pi"]:
            continue
        if dc < cfg["min_dc"]:
            continue
        if "max_whales" in cfg and whales > cfg["max_whales"]:
            continue
        # Score range check for BREWING_MOON
        if "min_score" in cfg and score < cfg["min_score"]:
            continue
        if "max_score" in cfg and score > cfg["max_score"]:
            continue

        matches.append({
            "signal": name,
            "detail": f"PI={pi:.2f} DC={dc:.2f} Whales={whales}",
            "win_rate": cfg["win_rate"],
            "hold": cfg["hold"],
            "edge_5d": cfg["win_rate"] * 0.15,  # Approximate edge from win rate
            "description": f"Jackpot pattern: {name.replace('_', ' ')}",
        })

    return matches


# ============================================================
# TIER 2: Context Tags
# ============================================================

def get_context_tags(row, uw_rows, regime, yesterday=None):
    """Return list of context tag strings with descriptions."""
    tags = []
    price = _v(row, "price", 0)
    whales = _v(row, "uw_whale_count", 0)
    pi = _v(row, "premium_imbalance", 0)
    sigma2 = _v(row, "sigma2_pct_change", 0)
    dc = _v(row, "delta_conviction", 0)
    score = _v(row, "combined_score", 0)
    mc_score = _v(row, "mc_score", 50)
    uw_score = _v(row, "uw_score", 50)
    play_type = _v(row, "play_type", "")
    time_bucket = _v(row, "time_bucket", "")
    bull_pct = _v(row, "uw_bullish_pct", 0)
    date_str = _v(row, "upload_date", "")

    # Price band
    if 10 <= price <= 20:
        tags.append({"tag": "PRICE_SWEET_SPOT", "detail": f"${price:.0f}", "edge": "+7-8%"})
    elif price < 5:
        tags.append({"tag": "PENNY", "detail": f"${price:.2f}", "edge": "+36.93% (volatile)"})

    # Monday
    try:
        dow = datetime.strptime(date_str, "%Y-%m-%d").weekday()
        if dow == 0:
            if whales >= 1:
                tags.append({"tag": "MONDAY_WHALE", "edge": "+17.07%"})
            else:
                tags.append({"tag": "MONDAY_BONUS", "edge": "+5.87%"})
    except (ValueError, TypeError):
        pass

    # Sigma2 negative
    if sigma2 and sigma2 < 0:
        tags.append({"tag": "INST_OUTFLOW", "detail": f"{sigma2:.1f}%", "edge": "+7.16%"})

    # Score sweet spot
    if 40 <= score <= 50:
        tags.append({"tag": "SCORE_SWEET_SPOT", "detail": f"{score:.0f}", "edge": "+3.6%, 57% win"})

    # Play type / time bucket
    if play_type == "ACCUMULATION":
        tags.append({"tag": "ACCUMULATION_PLAY", "edge": "+7.99%"})
    if time_bucket == "LONG":
        tags.append({"tag": "LONG_BUCKET", "edge": "+12.11%"})

    # Single whale + bullish
    if whales == 1 and bull_pct and bull_pct > 50:
        tags.append({"tag": "SINGLE_WHALE_BULL", "edge": "+8.2%"})

    # Whale discovery (whale after quiet)
    if yesterday and whales >= 1 and _v(yesterday, "uw_whale_count", 0) == 0:
        tags.append({"tag": "WHALE_DISCOVERY", "edge": "+12.55%"})

    # Near-whale: 0 whales + PI > 0.5
    if whales == 0 and pi > 0.5:
        tags.append({"tag": "NEAR_WHALE", "detail": f"PI={pi:.2f}", "edge": "+7.24%"})

    # Patient whale (long DTE)
    if uw_rows:
        avg_dte = sum(_v(r, "dte", 0) for r in uw_rows) / len(uw_rows) if uw_rows else 0
        if 31 <= avg_dte <= 60:
            tags.append({"tag": "PATIENT_WHALE", "detail": f"DTE={avg_dte:.0f}", "edge": "+6.96%"})

    # Breadth divergence (SC breadth << market breadth)
    if regime and regime.get("sc_breadth") is not None and regime.get("market_breadth") is not None:
        diff = regime["market_breadth"] - regime["sc_breadth"]
        if diff > 15:
            tags.append({"tag": "BREADTH_DIV", "detail": f"Gap={diff:.0f}%", "edge": "+10.89%"})

    # Ignored + brewing (both scores < 10 + DC > 0.5)
    if mc_score < 10 and uw_score < 10 and dc > 0.5:
        tags.append({"tag": "IGNORED_BREWING", "edge": "+10.56%"})

    return tags


# ============================================================
# TIER 3: Anti-Signals (Warnings)
# ============================================================

def get_warnings(row, regime=None, yesterday=None):
    """Return list of warning dicts."""
    warnings = []
    score = _v(row, "combined_score", 0)
    vol = _v(row, "volume_spike", 1)
    pi = _v(row, "premium_imbalance", 0)
    whales = _v(row, "uw_whale_count", 0)
    price = _v(row, "price", 0)
    net_prem = _v(row, "mc_call_premium", 0) - _v(row, "mc_put_premium", 0)

    # Regime warning
    if regime and regime.get("regime") == "EXTREME_OVERSOLD":
        warnings.append({"warning": "OVERSOLD_TRAP", "detail": "SC OVERSOLD = TRAP",
                          "return": -8.29})

    # Score warnings
    if score >= 80:
        warnings.append({"warning": "EXTREME_SCORE", "detail": f"Score {score:.0f}",
                          "return": -13.62})
    elif score >= 60:
        warnings.append({"warning": "HIGH_SCORE", "detail": f"Score {score:.0f}",
                          "return": -8.21})

    # Volume explosion
    if vol >= 3.0:
        warnings.append({"warning": "VOLUME_EXPLOSION", "detail": f"Vol {vol:.1f}x",
                          "return": -10.01})

    # Panic flow
    if vol >= 1.5 and pi < -0.3:
        warnings.append({"warning": "PANIC_FLOW",
                          "detail": f"Vol {vol:.1f}x + PI {pi:.2f}",
                          "return": -15.59})

    # Whale swarm (2-3 whales = no edge)
    if 2 <= whales <= 3:
        warnings.append({"warning": "WHALE_SWARM", "detail": f"{whales} whales",
                          "return": 0.04})

    # Score chasing (score rose 20+ from yesterday)
    if yesterday:
        prev_score = _v(yesterday, "combined_score", 0)
        if prev_score > 0 and score - prev_score >= 20:
            warnings.append({"warning": "SCORE_CHASING",
                              "detail": f"+{score - prev_score:.0f} pts",
                              "return": -4.07})

    # Heavy put flow
    if net_prem < -200000:
        warnings.append({"warning": "HEAVY_PUT_FLOW",
                          "detail": f"NetPrem ${net_prem:,.0f}",
                          "return": -8.18})

    # Micro price band
    if 5 <= price < 10:
        warnings.append({"warning": "MICRO_PRICE", "detail": f"${price:.2f}",
                          "return": -5.09})

    return warnings


# ============================================================
# TIER 4: Bearish Warnings (AVOID signals - not short trades)
# ============================================================

def detect_bearish_warnings(row):
    """Detect bearish patterns as AVOID warnings for long trades."""
    avoids = []
    score = _v(row, "combined_score", 0)
    vol = _v(row, "volume_spike", 1)
    pi = _v(row, "premium_imbalance", 0)
    dc = _v(row, "delta_conviction", 0)
    long_s = _v(row, "long_score", 0)
    short_s = _v(row, "short_score", 0)

    cfg = BEARISH_WARNINGS
    if score >= cfg["HIGH_SCORE_VOL"]["min_score"] and vol >= cfg["HIGH_SCORE_VOL"]["min_vol"]:
        avoids.append({"warning": "BEARISH_SCORE_VOL", "detail": f"Sc={score:.0f} Vol={vol:.1f}x",
                        "avg_drop": cfg["HIGH_SCORE_VOL"]["avg_drop"]})

    if pi <= cfg["BEAR_PI_DC"]["max_pi"] and dc <= cfg["BEAR_PI_DC"]["max_dc"]:
        avoids.append({"warning": "BEARISH_FLOW", "detail": f"PI={pi:.2f} DC={dc:.2f}",
                        "avg_drop": cfg["BEAR_PI_DC"]["avg_drop"]})

    if short_s > long_s and score >= cfg["SHORT_DOMINANT"]["min_score"]:
        avoids.append({"warning": "BEARISH_DOMINANT",
                        "detail": f"Short={short_s:.0f} > Long={long_s:.0f}",
                        "avg_drop": cfg["SHORT_DOMINANT"]["avg_drop"]})

    if score >= cfg["EXHAUSTION_VOL"]["min_score"] and vol >= cfg["EXHAUSTION_VOL"]["min_vol"]:
        avoids.append({"warning": "EXHAUSTION_VOL", "detail": f"Sc={score:.0f} Vol={vol:.1f}x",
                        "avg_drop": cfg["EXHAUSTION_VOL"]["avg_drop"]})

    if score >= cfg["EXHAUSTION_PI"]["min_score"] and pi >= cfg["EXHAUSTION_PI"]["min_pi"]:
        avoids.append({"warning": "EXHAUSTION_PI", "detail": f"Sc={score:.0f} PI={pi:.2f}",
                        "avg_drop": cfg["EXHAUSTION_PI"]["avg_drop"]})

    return avoids


# ============================================================
# Ranking Functions
# ============================================================

def compute_long_edge(row, signals, context_tags):
    """Compute 0-100 long edge score using sim-backed weights."""
    score = 0.0

    # DC falling component (30%) - rewards moderate DC with falling pattern
    dc = _v(row, "delta_conviction", 0)
    # Moderate DC (0.3-0.7) scores highest; extreme values score low
    dc_score = max(0, min(100, dc * 100)) if dc > 0 else 0
    # Big boost if DC_FALLING_3D signal active (the actual "falling" detection)
    if any(s.get("signal") == "DC_FALLING_3D" for s in signals):
        dc_score = min(100, dc_score + 40)
    score += dc_score * LONG_EDGE_WEIGHTS["dc_falling"]

    # Volume collapse component (25%)
    vol = _v(row, "volume_spike", 1)
    vol_score = max(0, min(100, (1 - vol) * 200))  # Lower vol = higher score
    if any(s.get("signal") == "VOLUME_COLLAPSE" for s in signals):
        vol_score = min(100, vol_score + 40)
    score += vol_score * LONG_EDGE_WEIGHTS["vol_collapse"]

    # Delta sum component (20%) - conviction strength
    delta_sum_score = max(0, min(100, dc * 100))
    score += delta_sum_score * LONG_EDGE_WEIGHTS["delta_sum"]

    # Sigma2 component (15%)
    sigma2 = _v(row, "sigma2_pct_change", 0)
    # Negative sigma2 = institutional outflow = bullish for small caps
    sigma2_score = max(0, min(100, 50 - sigma2 * 2)) if sigma2 else 50
    score += sigma2_score * LONG_EDGE_WEIGHTS["sigma2"]

    # First whale component (10%)
    whale_score = 80 if any(s.get("signal") == "FIRST_WHALE" for s in signals) else 0
    score += whale_score * LONG_EDGE_WEIGHTS["first_whale"]

    # Bonus for context tags
    tag_names = [t["tag"] for t in context_tags]
    tag_bonus = len(tag_names) * 3
    score = min(100, score + tag_bonus)

    return round(score, 1)


def compute_daytrade_score(row, signals):
    """Compute 0-100 day trade score using small-cap weights."""
    score = 0.0

    # PI strength (25%)
    pi = _v(row, "premium_imbalance", 0)
    pi_score = max(0, min(100, abs(pi) * 100))
    score += pi_score * DAYTRADE_WEIGHTS["pi_strength"]

    # Volume context (25%) - INVERTED: low vol = high score
    vol = _v(row, "volume_spike", 1)
    vol_score = max(0, min(100, (2 - vol) * 50))
    score += vol_score * DAYTRADE_WEIGHTS["vol_context"]

    # DC falling bonus (20%)
    dc_bonus = 80 if any(s.get("signal") == "DC_FALLING_3D" for s in signals) else 0
    dc = _v(row, "delta_conviction", 0)
    if dc > 0.5:
        dc_bonus = max(dc_bonus, 50)
    score += dc_bonus * DAYTRADE_WEIGHTS["dc_falling"]

    # Divergence (15%)
    pct = _v(row, "pct_change", 0)
    div_score = 0
    if pct and pi:
        if (pct < 0 and pi > 0.3) or (pct > 0 and pi < -0.3):
            div_score = 80
    score += div_score * DAYTRADE_WEIGHTS["divergence"]

    # Whale fresh entry (15%)
    whale_score = 70 if any(s.get("signal") == "FIRST_WHALE" for s in signals) else 0
    score += whale_score * DAYTRADE_WEIGHTS["whale_fresh"]

    return round(score, 1)


def compute_regime(rows):
    """Compute small-cap market regime from today's data."""
    if not rows:
        return {"regime": "UNKNOWN", "breadth": 0, "count": 0}

    bullish = sum(1 for r in rows
                  if (_v(r, "mc_call_premium", 0) - _v(r, "mc_put_premium", 0)) > 0)
    breadth = (bullish / len(rows) * 100) if rows else 0

    regime = "NEUTRAL"
    for name, cfg in REGIME_THRESHOLDS.items():
        if breadth <= cfg["max_breadth"]:
            regime = name
            break

    return {
        "regime": regime,
        "breadth": round(breadth, 1),
        "count": len(rows),
        "bullish_count": bullish,
        "long_weight": REGIME_THRESHOLDS.get(regime, {}).get("long_wt", 0.7),
        "short_weight": REGIME_THRESHOLDS.get(regime, {}).get("short_wt", 0.7),
    }


def get_daytrade_signal(row, signals):
    """Map day trade to long-only signal: STRONG_CALL / CALL / NEUTRAL / AVOID.
    Works with both combined_daily rows and morning_flow rows (which lack score fields).
    """
    pi = _v(row, "premium_imbalance", 0)
    dc = _v(row, "delta_conviction", 0)
    vol = _v(row, "volume_spike", 1)
    warnings = get_warnings(row)
    bearish = detect_bearish_warnings(row)

    # AVOID: strong bearish flow or multiple bearish warnings
    if pi < -0.5 and dc < 0.3:
        return "AVOID"
    if len(bearish) >= 2:
        return "AVOID"
    if pi < -0.3 and vol >= 1.5:
        return "AVOID"

    # STRONG_CALL: strong bullish PI + good DC + no warnings
    if pi > 0.5 and dc > 0.5 and not warnings:
        return "STRONG_CALL"
    if pi > 0.3 and dc > 0.4 and len(signals) >= 2:
        return "STRONG_CALL"

    # CALL: positive flow
    if pi > 0.2 and dc > 0.3:
        return "CALL"
    if pi > 0 and dc > 0.5:
        return "CALL"

    return "NEUTRAL"


# ============================================================
# Multi-Day Trend Analysis
# ============================================================

def compute_trends(history_rows):
    """Compute metric slopes/changes across 3d/5d/15d windows.

    Args:
        history_rows: list of dicts, newest first (index 0 = today).

    Returns dict with dc_3d, vol_3d, score_3d, pi_3d, whales_3d, price_3d, etc.
    """
    days = len(history_rows)
    if days < 2:
        return {"days_available": days}

    trends = {"days_available": days}

    # Extract metric series (newest first)
    dc_vals = [_v(r, "delta_conviction", 0) for r in history_rows]
    vol_vals = [_v(r, "volume_spike", 1) for r in history_rows]
    score_vals = [_v(r, "combined_score", 0) for r in history_rows]
    pi_vals = [_v(r, "premium_imbalance", 0) for r in history_rows]
    whale_vals = [_v(r, "uw_whale_count", 0) for r in history_rows]
    price_vals = [_v(r, "price", 0) for r in history_rows]

    for window in TREND_WINDOWS:
        sfx = f"_{window}d"
        if days >= window:
            # Change = today - N days ago (newest - oldest in window)
            trends[f"dc{sfx}"] = round(dc_vals[0] - dc_vals[window - 1], 4)
            trends[f"vol{sfx}"] = round(vol_vals[0] - vol_vals[window - 1], 3)
            trends[f"score{sfx}"] = round(score_vals[0] - score_vals[window - 1], 1)
            trends[f"pi{sfx}"] = round(pi_vals[0] - pi_vals[window - 1], 4)
            trends[f"whales{sfx}"] = whale_vals[0] - whale_vals[window - 1]
            trends[f"price{sfx}"] = round(price_vals[0] - price_vals[window - 1], 2)
            # Also store the series for sparklines
            trends[f"dc_series_{window}d"] = [round(v, 3) for v in reversed(dc_vals[:window])]
            trends[f"vol_series_{window}d"] = [round(v, 2) for v in reversed(vol_vals[:window])]
            trends[f"score_series_{window}d"] = [round(v, 1) for v in reversed(score_vals[:window])]
        else:
            trends[f"dc{sfx}"] = None
            trends[f"vol{sfx}"] = None
            trends[f"score{sfx}"] = None
            trends[f"pi{sfx}"] = None
            trends[f"whales{sfx}"] = None
            trends[f"price{sfx}"] = None

    return trends


def detect_trend_signals(trends, current_row):
    """Detect bullish multi-day trend patterns. Returns list of signal dicts."""
    signals = []
    days = trends.get("days_available", 0)

    # STEALTH_BUILD: DC rising + vol falling over 5d
    dc_5d = trends.get("dc_5d")
    vol_5d = trends.get("vol_5d")
    if dc_5d is not None and vol_5d is not None:
        if dc_5d > 0.1 and vol_5d < -0.3:
            signals.append({
                "signal": "STEALTH_BUILD",
                "detail": f"DC +{dc_5d:.2f}, Vol {vol_5d:+.2f}",
                **TREND_SIGNALS["STEALTH_BUILD"],
            })

    # VOLUME_DRY_5D: Volume below 0.5x for 5+ days
    vol_series = trends.get("vol_series_5d", [])
    if len(vol_series) >= 5 and all(v < 0.5 for v in vol_series):
        signals.append({
            "signal": "VOLUME_DRY_5D",
            "detail": f"All 5d vol < 0.5x",
            **TREND_SIGNALS["VOLUME_DRY_5D"],
        })

    # WHALE_BUILDUP: Whale count increasing over 3d
    whales_3d = trends.get("whales_3d")
    if whales_3d is not None and whales_3d >= 2:
        signals.append({
            "signal": "WHALE_BUILDUP",
            "detail": f"Whales +{whales_3d} over 3d",
            **TREND_SIGNALS["WHALE_BUILDUP"],
        })

    # SCORE_COOLING: Score falling from 50+ to <30 over 5d
    score_5d = trends.get("score_5d")
    score_series = trends.get("score_series_5d", [])
    if score_5d is not None and len(score_series) >= 5:
        if score_series[0] >= 50 and score_series[-1] < 30:
            signals.append({
                "signal": "SCORE_COOLING",
                "detail": f"Score {score_series[0]:.0f} -> {score_series[-1]:.0f}",
                **TREND_SIGNALS["SCORE_COOLING"],
            })

    # FLOW_FLIP: PI flipped from negative to positive in 3d
    # Tightened: pi_3d > 0.5 AND current PI > 0.3 (was pi_3d > 0.3, any positive PI)
    pi_3d = trends.get("pi_3d")
    if pi_3d is not None and pi_3d > 0.5:
        current_pi = _v(current_row, "premium_imbalance", 0)
        if current_pi > 0.3:
            signals.append({
                "signal": "FLOW_FLIP",
                "detail": f"PI {pi_3d:+.2f} over 3d",
                **TREND_SIGNALS["FLOW_FLIP"],
            })

    # PRICE_DIVERGENCE: Price down but DC/PI rising over 5d
    price_5d = trends.get("price_5d")
    pi_5d = trends.get("pi_5d")
    if price_5d is not None and dc_5d is not None:
        if price_5d < -1.0 and dc_5d > 0.05 and (pi_5d or 0) > 0.1:
            signals.append({
                "signal": "PRICE_DIVERGENCE",
                "detail": f"Price {price_5d:+.1f} but DC +{dc_5d:.2f}",
                **TREND_SIGNALS["PRICE_DIVERGENCE"],
            })

    return signals


def detect_trend_warnings(trends, current_row):
    """Detect bearish multi-day trend patterns. Returns list of warning dicts."""
    warnings = []

    # SCORE_SURGE: Score rose 20+ in 3d
    score_3d = trends.get("score_3d")
    if score_3d is not None and score_3d >= 20:
        warnings.append({
            "warning": "SCORE_SURGE",
            "detail": f"Score +{score_3d:.0f} in 3d",
            **TREND_ANTI_SIGNALS["SCORE_SURGE"],
        })

    # VOLUME_SURGE_3D: Volume 3x+ for 3 consecutive days
    vol_series = trends.get("vol_series_3d", [])
    if len(vol_series) >= 3 and all(v >= 3.0 for v in vol_series):
        warnings.append({
            "warning": "VOLUME_SURGE_3D",
            "detail": "Vol 3x+ for 3 days",
            **TREND_ANTI_SIGNALS["VOLUME_SURGE_3D"],
        })

    # DC_COLLAPSE: DC dropped from >0.5 to <0.2 in 5d
    dc_series = trends.get("dc_series_5d", [])
    if len(dc_series) >= 5:
        if dc_series[0] > 0.5 and dc_series[-1] < 0.2:
            warnings.append({
                "warning": "DC_COLLAPSE",
                "detail": f"DC {dc_series[0]:.2f} -> {dc_series[-1]:.2f}",
                **TREND_ANTI_SIGNALS["DC_COLLAPSE"],
            })

    return warnings


def compute_trend_summary(trends):
    """Overall trend summary: BUILDING / STABLE / FADING / DIVERGING."""
    if trends.get("days_available", 0) < 3:
        return "INSUFFICIENT"

    # Count bullish vs bearish 5d changes (fall back to 3d)
    dc_chg = trends.get("dc_5d") or trends.get("dc_3d") or 0
    vol_chg = trends.get("vol_5d") or trends.get("vol_3d") or 0
    score_chg = trends.get("score_5d") or trends.get("score_3d") or 0
    pi_chg = trends.get("pi_5d") or trends.get("pi_3d") or 0
    price_chg = trends.get("price_5d") or trends.get("price_3d") or 0

    # For small caps: building = DC rising, vol falling, score cooling
    bullish = 0
    bearish = 0

    if dc_chg > 0.05:
        bullish += 1
    elif dc_chg < -0.05:
        bearish += 1

    if vol_chg < -0.2:
        bullish += 1  # Volume drying up = bullish for SC
    elif vol_chg > 0.5:
        bearish += 1

    if pi_chg > 0.1:
        bullish += 1
    elif pi_chg < -0.1:
        bearish += 1

    # Price divergence check
    if price_chg < -1 and (dc_chg > 0 or pi_chg > 0):
        return "DIVERGING"

    if bullish >= 2 and bearish == 0:
        return "BUILDING"
    elif bearish >= 2 and bullish == 0:
        return "FADING"
    elif bullish >= 1 and bearish >= 1:
        return "MIXED"
    else:
        return "STABLE"
