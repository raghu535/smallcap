"""Shared metric computation for Small-Cap Trading Platform.
Single source of truth for PI, DC, SMF, scoring, and aggregation.
"""


def compute_raw_metrics(cp, pp, cd, pd_val, cg, pg, vol, avg_vol):
    """Compute core metrics from raw premium/delta/gamma/volume values.
    Returns dict: {pi, dc, smf, volume_spike, net_prem, net_delta, net_gamma}
    """
    cp_abs = abs(cp)
    pp_abs = abs(pp)
    total_prem = cp_abs + pp_abs if (cp_abs + pp_abs) > 0 else 1
    pi = (cp_abs - pp_abs) / total_prem

    total_delta = abs(cd) + abs(pd_val) if (abs(cd) + abs(pd_val)) > 0 else 1
    dc = cd / total_delta

    smf = (cp_abs * cd) - (pp_abs * abs(pd_val))
    vs = vol / avg_vol if avg_vol > 0 else 1

    net_prem = cp_abs - pp_abs
    net_delta = cd + pd_val
    net_gamma = cg + pg

    return {
        "pi": round(pi, 4),
        "dc": round(dc, 4),
        "smf": round(smf, 2),
        "volume_spike": round(vs, 2),
        "net_prem": net_prem,
        "net_delta": net_delta,
        "net_gamma": net_gamma,
    }


def compute_ratios(raw, cg, pg, price, avg_vol):
    """Compute derived ratios from raw metrics.
    Returns dict: {ppd, dpg, prem_sig, gamma_delta_ratio, call_gamma_pct}
    """
    net_prem = raw["net_prem"]
    net_delta = raw["net_delta"]
    net_gamma = raw["net_gamma"]

    ppd = net_prem / net_delta if abs(net_delta) > 0.01 else 0
    dpg = net_delta / net_gamma if abs(net_gamma) > 0.01 else 0
    prem_sig = abs(net_prem) / (price * avg_vol) if (price * avg_vol) > 0 else 0
    gd_ratio = abs(net_gamma) / abs(net_delta) if abs(net_delta) > 0.01 else 0

    total_g = abs(cg) + abs(pg)
    call_gamma_pct = abs(cg) / total_g if total_g > 0 else 0

    return {
        "ppd": round(ppd, 2),
        "dpg": round(dpg, 2),
        "prem_sig": round(prem_sig, 6),
        "gamma_delta_ratio": round(gd_ratio, 4),
        "call_gamma_pct": round(call_gamma_pct, 3),
    }


def compute_scores(raw, ratios, sigma2, pi=None):
    """Compute V2 component and combined scores (0-100 scale).
    Uses decay curves instead of step functions. IV Context (15 pts) skipped,
    redistributed to Premium Significance (+5), Volume Context (+5), Sigma2 (+5).
    Returns dict: {ps, ppd, dpg, vol, s2, combined, long, short}
    """
    prem_sig = ratios["prem_sig"]
    ppd_abs = abs(ratios["ppd"])
    dpg_abs = abs(ratios["dpg"])
    vs = raw["volume_spike"]

    # Use PI for direction split (fall back to net_prem sign)
    if pi is None:
        pi = raw["pi"]

    # 1. Premium Significance (35 pts, up from 30)
    ps_score = min(35, prem_sig / 0.0066 * 35) if prem_sig > 0 else 0

    # 2. PPD Ratio (25 pts) - decay curve, sweet spot 2-10
    if 2 <= ppd_abs <= 10:
        ppd_score = 25
    elif ppd_abs < 2:
        ppd_score = 25 * (ppd_abs / 2)
    else:
        # Above 10: decay to 0 at ppd=50
        ppd_score = 25 * max(0, 1 - (ppd_abs - 10) / 40)

    # 3. DPG Ratio (15 pts) - decay curve, sweet spot 3-22
    if 3 <= dpg_abs <= 22:
        dpg_score = 15
    elif dpg_abs < 3:
        dpg_score = 15 * (dpg_abs / 3)
    else:
        # Above 22: decay to 0 at dpg=52
        dpg_score = 15 * max(0, 1 - (dpg_abs - 22) / 30)

    # 4. Volume Context (15 pts, up from 10) - INVERTED for small caps
    if vs < 0.8:
        vol_score = 15
    elif vs < 2.0:
        vol_score = 9
    elif vs < 3.0:
        vol_score = 4.5
    else:
        vol_score = 0

    # 5. Sigma2 (10 pts, up from 5) - proportional
    if sigma2 < 0:
        s2_score = 10
    elif 0 <= sigma2 <= 25:
        s2_score = 10 * (25 - sigma2) / 25
    else:
        s2_score = 0

    combined = ps_score + ppd_score + dpg_score + vol_score + s2_score

    # PI-based direction split (replaces net_prem binary logic)
    if pi > 0.05:
        long_score = combined
        short_score = 0
    elif pi < -0.05:
        long_score = 0
        short_score = combined
    else:
        long_score = combined * 0.5
        short_score = combined * 0.5

    return {
        "ps": round(ps_score, 1),
        "ppd": round(ppd_score, 1),
        "dpg": round(dpg_score, 1),
        "vol": round(vol_score, 1),
        "s2": round(s2_score, 1),
        "combined": round(combined, 1),
        "long": round(long_score, 1),
        "short": round(short_score, 1),
    }


def classify(scores, ratios):
    """Classify into time_bucket, play_type, signal.
    Returns dict: {time_bucket, play_type, signal}
    """
    combined = scores["combined"]
    long_score = scores["long"]
    short_score = scores["short"]
    ppd_abs = abs(ratios["ppd"])
    gd_ratio = ratios["gamma_delta_ratio"]

    # Time bucket
    if gd_ratio > 0.75:
        time_bucket = "0DTE"
    elif gd_ratio > 0.25:
        time_bucket = "SHORT"
    elif gd_ratio > 0.05:
        time_bucket = "MEDIUM"
    else:
        time_bucket = "LONG"

    # Play type
    if ppd_abs > 50:
        play_type = "JACKPOT"
    elif ppd_abs > 15:
        play_type = "MOMENTUM"
    elif ppd_abs > 2:
        play_type = "VALUE"
    else:
        play_type = "ACCUMULATION"

    # Signal
    if combined >= 60:
        signal = "EXHAUSTION"
    elif combined >= 50:
        signal = "FOMO"
    elif combined >= 40:
        signal = "AVOID"
    elif combined >= 25:
        signal = "NEUTRAL"
    elif combined >= 10:
        signal = "ACCUMULATION"
    else:
        signal = "QUIET"

    # Bearish override
    if short_score > long_score + 10 and combined >= 50:
        signal = "BEARISH"

    return {
        "time_bucket": time_bucket,
        "play_type": play_type,
        "signal": signal,
    }


def aggregate_uw(uw_trades):
    """Aggregate Unusual Whales trades for a symbol.
    Returns dict: {whale_count, total_prem, bull_pct, avg_dte, largest, uw_score,
                   bullish_count, bearish_count}
    """
    count = len(uw_trades)
    if count == 0:
        return {
            "whale_count": 0, "total_prem": 0, "bull_pct": 0,
            "avg_dte": 0, "largest": 0, "uw_score": 0,
            "bullish_count": 0, "bearish_count": 0,
        }

    total_prem = sum(_safe(t, "premium", 0) for t in uw_trades)
    bullish = sum(1 for t in uw_trades if _safe(t, "bearish_or_bullish", "") == "BULLISH")
    bearish = sum(1 for t in uw_trades if _safe(t, "bearish_or_bullish", "") == "BEARISH")
    bull_pct = (bullish / count * 100) if count > 0 else 0
    avg_dte = sum(_safe(t, "dte", 0) for t in uw_trades) / count
    largest = max((_safe(t, "premium", 0) for t in uw_trades), default=0)

    uw_score = min(35, count * 5 + (bull_pct / 100 * 10) + (total_prem / 500000 * 10))

    return {
        "whale_count": count,
        "total_prem": round(total_prem, 2),
        "bull_pct": round(bull_pct, 1),
        "avg_dte": round(avg_dte, 1),
        "largest": round(largest, 2),
        "uw_score": round(uw_score, 1),
        "bullish_count": bullish,
        "bearish_count": bearish,
    }


def aggregate_et(et_trades):
    """Aggregate E*Trade trades for a symbol.
    Returns dict: {max_cvr, total_dv, total_ov, et_score}
    """
    if not et_trades:
        return {"max_cvr": 0, "total_dv": 0, "total_ov": 0, "et_score": 0}

    def _cvr(t):
        cvr = _safe(t, "call_volume_ratio", 0)
        if cvr:
            return cvr
        ov = _safe(t, "option_volume", 0)
        aov = _safe(t, "avg_option_volume", 0)
        return round(ov / aov, 2) if aov > 0 else 0
    max_cvr = max((_cvr(t) for t in et_trades), default=0)
    total_dv = sum(_safe(t, "option_dollar_volume", 0) for t in et_trades)
    total_ov = sum(_safe(t, "option_volume", 0) for t in et_trades)
    et_score = min(15, max_cvr * 3 + (total_dv / 1000000 * 5))

    return {
        "max_cvr": round(max_cvr, 2),
        "total_dv": round(total_dv, 2),
        "total_ov": total_ov,
        "et_score": round(et_score, 1),
    }


def compute_mc_score(ps_score, ppd_score):
    """Compute MC score component."""
    return round(min(35, ps_score + ppd_score * 0.5), 1)


def _safe(row, key, default=0):
    """Safe value extraction from sqlite3.Row or dict."""
    try:
        val = row[key]
        if val is None:
            return default
        if isinstance(val, float) and val != val:
            return default
        return val
    except (KeyError, IndexError):
        return default
