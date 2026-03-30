"""Small-Cap Trading Platform - FastAPI Backend
Port 9180 | Own small-caps.db | Sim-backed signals
"""
import io
import os
import re
import json
from datetime import datetime, date, timedelta
from typing import Optional

import pandas as pd
from fastapi import FastAPI, HTTPException, UploadFile, File, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, FileResponse
from fastapi.staticfiles import StaticFiles

from database import get_db, init_db, DB_PATH
from config import (
    PRICE_CAP, EXCLUDED_SYMBOLS, TIER1_SIGNALS, ANTI_SIGNALS, BEARISH_WARNINGS,
    LONG_EDGE_WEIGHTS, DAYTRADE_WEIGHTS,
    SWING_BUCKETS, INTEL_PATTERNS, REGIME_THRESHOLDS,
    FLOW_ANOMALY_THRESHOLDS, FLOW_DEEP_TF, FLOW_ALL_TF,
)
from signals import (
    detect_all_tier1, get_context_tags, get_warnings,
    detect_bearish_warnings, compute_long_edge,
    compute_daytrade_score, compute_regime, get_daytrade_signal,
    compute_trends, detect_trend_signals, detect_trend_warnings,
    compute_trend_summary,
    detect_bomb, detect_jackpot_patterns,
    _v,
)
from metrics import (
    compute_raw_metrics, compute_ratios, compute_scores,
    classify, aggregate_uw, aggregate_et, compute_mc_score,
)

app = FastAPI(title="Small-Cap Trading Platform", version="1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"],
                   allow_headers=["*"], allow_credentials=True)

FRONTEND_DIR = os.path.join(os.path.dirname(__file__), "..", "frontend")

init_db()


# ============================================================
# Helpers
# ============================================================

def today_str():
    return date.today().isoformat()


# Fields the UI actually uses per page
SCAN_FIELDS = {
    "symbol", "price", "pct_change", "long_edge", "combined_score", "signal", "price_band",
    "suggested_hold", "avg_signal_edge",
    "premium_imbalance", "delta_conviction", "volume_spike",
    "uw_whale_count", "ppd_ratio", "dpg_ratio", "premium_significance",
    "sigma2_pct_change", "long_score", "short_score", "play_type", "time_bucket",
    "mc_score", "uw_score", "et_score",
    "signals", "context_tags", "warnings", "bearish_warnings",
    "trend_summary", "trend_signals", "trend_warnings", "trends",
    "signal_count", "warning_count",
    "is_bomb", "jackpot_pattern",
}

DAYTRADE_FIELDS = {
    "symbol", "price", "pct_change", "daytrade_score", "signal",
    "premium_imbalance", "delta_conviction", "volume_spike",
    "sigma2_pct_change", "combined_score",
    "call_premium", "put_premium", "mc_call_premium", "mc_put_premium",
    "signals", "warnings", "hold_period", "regime",
    "snapshot_time", "upload_date",
    "target", "stop",
}

SWING_FIELDS = SCAN_FIELDS | {
    "bucket", "hold_period", "delta_sum", "flow_pct", "sigma2", "upload_date",
}


def trim_response(item, fields):
    """Return only the fields the UI needs."""
    return {k: v for k, v in item.items() if k in fields}


def compute_daytrade_levels(row):
    """Compute target and stop for a day trade based on volatility (sigma2) and signal direction."""
    price = _v(row, "price", 0)
    if price <= 0:
        return None, None
    # sigma2_pct_change is stored as percent (e.g. 7.0 = 7%), convert to fraction
    sigma2 = abs(_v(row, "sigma2_pct_change", 0)) / 100.0
    if sigma2 < 0.02:
        sigma2 = 0.05  # default 5% if missing/tiny
    # Risk = 0.5x sigma, reward = 1x sigma (2:1 R:R), capped at 10%
    risk_pct = min(max(sigma2 * 0.5, 0.02), 0.10)
    reward_pct = risk_pct * 2
    signal = _v(row, "signal", "").upper()
    if "PUT" in signal or "SHORT" in signal or "BEARISH" in signal:
        target = round(price * (1 - reward_pct), 2)
        stop = round(price * (1 + risk_pct), 2)
    else:
        target = round(price * (1 + reward_pct), 2)
        stop = round(price * (1 - risk_pct), 2)
    return target, stop


def parse_num(val):
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return None
    if isinstance(val, str):
        s = val.strip().replace(",", "").replace("$", "").replace("%", "")
        if not s or s.upper() in ("N/A", "NA", "-"):
            return None
        try:
            return float(s)
        except ValueError:
            return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def validate_upload_date(upload_date):
    if upload_date:
        try:
            datetime.strptime(upload_date, "%Y-%m-%d")
            return upload_date
        except ValueError:
            raise HTTPException(400, "Date must be YYYY-MM-DD")
    # Fall back to latest date with data, not today (which may be a non-trading day)
    conn = get_db()
    row = conn.execute("SELECT MAX(upload_date) as d FROM combined_daily").fetchone()
    conn.close()
    if row and row["d"]:
        return row["d"]
    return today_str()


def row_to_dict(row):
    if row is None:
        return None
    return dict(row)


def get_history(conn, symbol, upload_date, days=15):
    """Get up to N days of data for a symbol (newest first). Single query."""
    rows = conn.execute("""
        SELECT * FROM combined_daily
        WHERE symbol = ? AND upload_date <= ?
        ORDER BY upload_date DESC LIMIT ?
    """, (symbol, upload_date, days)).fetchall()
    return rows


def get_yesterday_data(conn, symbol, upload_date):
    """Get previous day's data for a symbol."""
    row = conn.execute("""
        SELECT * FROM combined_daily
        WHERE symbol = ? AND upload_date < ?
        ORDER BY upload_date DESC LIMIT 1
    """, (symbol, upload_date)).fetchone()
    return row


def get_3day_data(conn, symbol, upload_date):
    """Get last 3 days of data for a symbol (newest first)."""
    return get_history(conn, symbol, upload_date, 3)


def get_uw_trades(conn, symbol, upload_date):
    """Get UW trades for a symbol on a date."""
    return conn.execute("""
        SELECT * FROM unusual_whales
        WHERE symbol = ? AND upload_date = ?
    """, (symbol, upload_date)).fetchall()


def enrich_row(conn, row, regime=None):
    """Add signals, tags, warnings, edge scores, and trends to a row."""
    d = row_to_dict(row)
    if not d:
        return None
    symbol = d["symbol"]
    upload_date = d["upload_date"]

    # Get 15-day history once, slice for shorter windows
    history_15d = get_history(conn, symbol, upload_date, 15)
    yesterday = get_yesterday_data(conn, symbol, upload_date)
    rows_3d = history_15d[:3] if len(history_15d) >= 3 else history_15d
    uw_rows = get_uw_trades(conn, symbol, upload_date)

    # Tier 1
    d["signals"] = detect_all_tier1(row, yesterday or row, rows_3d, uw_rows)

    # Bomb detection
    bomb = detect_bomb(row, uw_rows)
    if bomb:
        d["signals"].append(bomb)
    d["is_bomb"] = bomb is not None

    # Jackpot pattern detection
    jackpot_matches = detect_jackpot_patterns(row, uw_rows)
    d["signals"].extend(jackpot_matches)
    d["jackpot_pattern"] = jackpot_matches[0]["signal"] if jackpot_matches else None

    # Tier 2
    d["context_tags"] = get_context_tags(row, uw_rows, regime, yesterday)

    # Tier 3
    d["warnings"] = get_warnings(row, regime, yesterday)

    # Tier 4: Bearish = AVOID warnings (not short trades)
    d["bearish_warnings"] = detect_bearish_warnings(row)

    # Multi-day trends
    trends = compute_trends(history_15d)
    d["trends"] = trends
    d["trend_signals"] = detect_trend_signals(trends, row)
    d["trend_warnings"] = detect_trend_warnings(trends, row)
    d["trend_summary"] = compute_trend_summary(trends)

    # Edge score (LONG only)
    d["long_edge"] = compute_long_edge(row, d["signals"], d["context_tags"])

    # Trend boost/penalty to long_edge
    d["long_edge"] += len(d["trend_signals"]) * 5
    d["long_edge"] -= len(d["trend_warnings"]) * 5
    d["long_edge"] = round(max(0, min(100, d["long_edge"])), 1)

    # Suggested hold
    if d["signals"]:
        holds = [s.get("hold", "5D") for s in d["signals"]]
        d["suggested_hold"] = holds[0]
    else:
        d["suggested_hold"] = "5D"

    # Price band
    price = _v(row, "price", 0)
    if 10 <= price <= 20:
        d["price_band"] = "SWEET"
    elif 5 <= price < 10:
        d["price_band"] = "MICRO"
    elif price < 5:
        d["price_band"] = "PENNY"
    else:
        d["price_band"] = "HIGH"

    # Signal count for ranking
    d["signal_count"] = len(d["signals"]) + len(d["trend_signals"])
    d["warning_count"] = len(d["warnings"]) + len(d["trend_warnings"])

    # Weighted edge estimate (avg of active signals' edges, including trend signals)
    all_signals = d["signals"] + d["trend_signals"]
    if all_signals:
        edges = []
        for s in all_signals:
            e = s.get("edge_5d", 0)
            if not e:
                # Trend signals store edge as string like "+12.3%"
                edge_str = s.get("edge", "")
                if isinstance(edge_str, str):
                    try:
                        e = float(edge_str.replace("%", "").replace("+", ""))
                    except (ValueError, AttributeError):
                        e = 0
            edges.append(e)
        d["avg_signal_edge"] = round(sum(edges) / len(edges), 2) if edges else 0
    else:
        d["avg_signal_edge"] = 0

    return d


# ============================================================
# Frontend Routes
# ============================================================

@app.get("/", response_class=HTMLResponse)
async def serve_index():
    path = os.path.join(FRONTEND_DIR, "index.html")
    if os.path.exists(path):
        return FileResponse(path, media_type="text/html")
    return HTMLResponse("<h1>Small-Cap Platform</h1><p>Frontend not found</p>")


@app.get("/daytrades", response_class=HTMLResponse)
async def serve_daytrades():
    path = os.path.join(FRONTEND_DIR, "daytrades.html")
    if os.path.exists(path):
        return FileResponse(path, media_type="text/html")
    raise HTTPException(404, "daytrades.html not found")


@app.get("/trades", response_class=HTMLResponse)
async def serve_trades():
    path = os.path.join(FRONTEND_DIR, "trades.html")
    if os.path.exists(path):
        return FileResponse(path, media_type="text/html")
    raise HTTPException(404, "trades.html not found")


@app.get("/upload", response_class=HTMLResponse)
async def serve_upload():
    path = os.path.join(FRONTEND_DIR, "upload.html")
    if os.path.exists(path):
        return FileResponse(path, media_type="text/html")
    raise HTTPException(404, "upload.html not found")


@app.get("/simulations", response_class=HTMLResponse)
async def serve_simulations():
    path = os.path.join(FRONTEND_DIR, "simulations.html")
    if os.path.exists(path):
        return FileResponse(path, media_type="text/html")
    raise HTTPException(404, "simulations.html not found")


# ============================================================
# Scanner Endpoints (index.html)
# ============================================================

@app.get("/api/scan")
async def scan_signals(upload_date: Optional[str] = None):
    """Tier 1-3 signals for today, ranked by edge."""
    date_val = upload_date or today_str()
    conn = get_db()

    rows = conn.execute("""
        SELECT * FROM combined_daily
        WHERE upload_date = ? AND price > 0 AND price < ?
        ORDER BY combined_score DESC
    """, (date_val, PRICE_CAP)).fetchall()

    if not rows:
        # Try latest available date
        latest = conn.execute("""
            SELECT DISTINCT upload_date FROM combined_daily
            WHERE price > 0 AND price < ?
            ORDER BY upload_date DESC LIMIT 1
        """, (PRICE_CAP,)).fetchone()
        if latest:
            date_val = latest["upload_date"]
            rows = conn.execute("""
                SELECT * FROM combined_daily
                WHERE upload_date = ? AND price > 0 AND price < ?
                ORDER BY combined_score DESC
            """, (date_val, PRICE_CAP)).fetchall()

    regime = compute_regime(rows)

    # Compute market breadth for divergence detection
    all_rows = conn.execute("""
        SELECT * FROM combined_daily WHERE upload_date = ?
    """, (date_val,)).fetchall()
    if all_rows:
        market_bullish = sum(1 for r in all_rows
                             if (_v(r, "mc_call_premium", 0) - _v(r, "mc_put_premium", 0)) > 0)
        regime["market_breadth"] = round(market_bullish / len(all_rows) * 100, 1)
        regime["sc_breadth"] = regime["breadth"]
        if regime["market_breadth"] - regime["breadth"] > 15:
            regime["divergence"] = "SC lagging market"
        elif regime["breadth"] - regime["market_breadth"] > 15:
            regime["divergence"] = "SC leading market"
        else:
            regime["divergence"] = "In sync"

    results = []
    for r in rows:
        if r["symbol"] in EXCLUDED_SYMBOLS:
            continue
        enriched = enrich_row(conn, r, regime)
        if enriched and (enriched["signal_count"] > 0 or enriched["warning_count"] > 0):
            results.append(enriched)

    # Sort by signal count * avg edge, descending
    results.sort(key=lambda x: x["signal_count"] * max(x["avg_signal_edge"], 1), reverse=True)

    # Trim response to only fields the UI needs
    trimmed = [trim_response(item, SCAN_FIELDS) for item in results]

    conn.close()
    return {
        "date": date_val,
        "regime": regime,
        "count": len(trimmed),
        "signals": trimmed,
        "signal_stats": TIER1_SIGNALS,
    }


@app.get("/api/regime")
async def get_regime(upload_date: Optional[str] = None):
    """Regime + SC breadth + divergence."""
    date_val = upload_date or today_str()
    conn = get_db()

    rows = conn.execute("""
        SELECT * FROM combined_daily
        WHERE upload_date = ? AND price > 0 AND price < ?
    """, (date_val, PRICE_CAP)).fetchall()

    if not rows:
        latest = conn.execute("""
            SELECT DISTINCT upload_date FROM combined_daily
            WHERE price > 0 AND price < ?
            ORDER BY upload_date DESC LIMIT 1
        """, (PRICE_CAP,)).fetchone()
        if latest:
            date_val = latest["upload_date"]
            rows = conn.execute("""
                SELECT * FROM combined_daily WHERE upload_date = ? AND price < ?
            """, (date_val, PRICE_CAP)).fetchall()

    regime = compute_regime(rows)

    # Also get overall market breadth for divergence
    all_rows = conn.execute("""
        SELECT * FROM combined_daily WHERE upload_date = ?
    """, (date_val,)).fetchall()
    if all_rows:
        market_bullish = sum(1 for r in all_rows
                             if (_v(r, "mc_call_premium", 0) - _v(r, "mc_put_premium", 0)) > 0)
        regime["market_breadth"] = round(market_bullish / len(all_rows) * 100, 1)
        regime["sc_breadth"] = regime["breadth"]
        if regime["market_breadth"] - regime["breadth"] > 15:
            regime["divergence"] = "SC lagging market"
        elif regime["breadth"] - regime["market_breadth"] > 15:
            regime["divergence"] = "SC leading market"
        else:
            regime["divergence"] = "In sync"

    conn.close()
    return {"date": date_val, **regime}


@app.get("/api/history/{symbol}")
async def symbol_history(symbol: str, days: int = 30):
    """Signal history for a symbol (no price cap filter).
    Includes raw MC, UW, and ET source data per date when available.
    """
    sym = symbol.upper()
    conn = get_db()
    rows = conn.execute("""
        SELECT * FROM combined_daily
        WHERE symbol = ?
        ORDER BY upload_date DESC LIMIT ?
    """, (sym, days)).fetchall()

    # Batch-fetch all source data for this symbol across all dates
    dates = [r["upload_date"] for r in rows]
    if dates:
        placeholders = ",".join("?" for _ in dates)

        mc_by_date = {}
        mc_rows = conn.execute(f"""
            SELECT * FROM market_cap WHERE symbol = ? AND upload_date IN ({placeholders})
        """, (sym, *dates)).fetchall()
        for m in mc_rows:
            mc_by_date[m["upload_date"]] = row_to_dict(m)

        uw_by_date = {}
        uw_all = conn.execute(f"""
            SELECT * FROM unusual_whales WHERE symbol = ? AND upload_date IN ({placeholders})
            ORDER BY premium DESC
        """, (sym, *dates)).fetchall()
        for u in uw_all:
            uw_by_date.setdefault(u["upload_date"], []).append(row_to_dict(u))

        et_by_date = {}
        et_all = conn.execute(f"""
            SELECT * FROM etrade WHERE symbol = ? AND upload_date IN ({placeholders})
            ORDER BY option_dollar_volume DESC
        """, (sym, *dates)).fetchall()
        for e in et_all:
            et_by_date.setdefault(e["upload_date"], []).append(row_to_dict(e))
    else:
        mc_by_date = {}
        uw_by_date = {}
        et_by_date = {}

    history = []
    for r in rows:
        upload_date = r["upload_date"]
        d = row_to_dict(r)

        uw_trades = get_uw_trades(conn, sym, upload_date)
        d["signals"] = detect_all_tier1(
            r,
            get_yesterday_data(conn, sym, upload_date) or r,
            get_3day_data(conn, sym, upload_date),
            uw_trades,
        )
        d["warnings"] = get_warnings(r)
        d["bearish_warnings"] = detect_bearish_warnings(r)

        # Source availability flags
        has_mc = 1 if _v(r, "mc_score", 0) > 0 or _v(r, "mc_call_premium", 0) > 0 or _v(r, "mc_put_premium", 0) > 0 else 0
        has_uw = 1 if _v(r, "uw_score", 0) > 0 or _v(r, "uw_whale_count", 0) > 0 else 0
        has_et = 1 if _v(r, "et_score", 0) > 0 or _v(r, "et_total_option_volume", 0) > 0 else 0
        d["has_mc"] = has_mc
        d["has_uw"] = has_uw
        d["has_et"] = has_et
        d["sources_count"] = has_mc + has_uw + has_et

        # Key UW/ET summary fields
        d["uw_whale_count"] = _v(r, "uw_whale_count", 0)
        d["uw_bullish_pct"] = _v(r, "uw_bullish_pct", 0)
        d["uw_total_premium"] = _v(r, "uw_total_premium", 0)
        d["et_total_option_volume"] = _v(r, "et_total_option_volume", 0)
        d["et_total_dollar_volume"] = _v(r, "et_total_dollar_volume", 0)

        # Raw source data per date (included when available)
        d["mc_data"] = mc_by_date.get(upload_date)
        d["uw_trades"] = uw_by_date.get(upload_date, [])
        d["et_trades"] = et_by_date.get(upload_date, [])

        history.append(d)

    conn.close()
    return {"symbol": sym, "days": len(history), "history": history}


@app.get("/api/trends/{symbol}")
async def symbol_trends(symbol: str, upload_date: Optional[str] = None):
    """Full multi-day trend analysis for a symbol."""
    sym = symbol.upper()
    conn = get_db()

    date_val = upload_date or today_str()
    # Get latest date if no data for requested date
    check = conn.execute(
        "SELECT 1 FROM combined_daily WHERE symbol = ? AND upload_date = ?",
        (sym, date_val)
    ).fetchone()
    if not check:
        latest = conn.execute(
            "SELECT upload_date FROM combined_daily WHERE symbol = ? ORDER BY upload_date DESC LIMIT 1",
            (sym,)
        ).fetchone()
        if latest:
            date_val = latest["upload_date"]

    history = get_history(conn, sym, date_val, 15)
    if not history:
        conn.close()
        raise HTTPException(404, f"No data for {sym}")

    trends = compute_trends(history)
    trend_signals = detect_trend_signals(trends, history[0])
    trend_warnings = detect_trend_warnings(trends, history[0])
    summary = compute_trend_summary(trends)

    # Build history with basic metrics for charting
    hist_out = []
    for r in history:
        hist_out.append({
            "date": r["upload_date"],
            "price": _v(r, "price", 0),
            "dc": round(_v(r, "delta_conviction", 0), 3),
            "pi": round(_v(r, "premium_imbalance", 0), 3),
            "vol": round(_v(r, "volume_spike", 1), 2),
            "score": round(_v(r, "combined_score", 0), 1),
            "whales": _v(r, "uw_whale_count", 0),
            "signal": _v(r, "signal", ""),
        })

    conn.close()
    return {
        "symbol": sym,
        "date": date_val,
        "days_available": len(history),
        "trends": trends,
        "trend_signals": trend_signals,
        "trend_warnings": trend_warnings,
        "trend_summary": summary,
        "history": hist_out,
    }


@app.get("/api/stats")
async def signal_stats():
    """Backtest performance per signal type."""
    return {"signal_stats": TIER1_SIGNALS, "bearish_warnings": BEARISH_WARNINGS,
            "anti_signals": ANTI_SIGNALS}


# ============================================================
# Day Trade Endpoints (daytrades.html)
# ============================================================

@app.get("/day-trades")
async def get_day_trades(upload_date: Optional[str] = None, snapshot_time: Optional[str] = None):
    """Today's small-cap day trades, scored & ranked."""
    date_val = upload_date or today_str()
    conn = get_db()

    # Check morning_flow first
    if snapshot_time:
        mf_rows = conn.execute("""
            SELECT * FROM morning_flow
            WHERE upload_date = ? AND snapshot_time = ?
            ORDER BY daytrade_score DESC
        """, (date_val, snapshot_time)).fetchall()
    else:
        mf_rows = conn.execute("""
            SELECT * FROM morning_flow
            WHERE upload_date = ?
            ORDER BY daytrade_score DESC
        """, (date_val,)).fetchall()

    if mf_rows:
        results = []
        for r in mf_rows:
            if r["symbol"] in EXCLUDED_SYMBOLS:
                continue
            d = row_to_dict(r)
            d["target"], d["stop"] = compute_daytrade_levels(d)
            results.append(trim_response(d, DAYTRADE_FIELDS))
        conn.close()
        return {"date": date_val, "count": len(results), "trades": results, "source": "morning_flow"}

    # Fall back to combined_daily
    rows = conn.execute("""
        SELECT * FROM combined_daily
        WHERE upload_date = ? AND price > 0 AND price < ?
        ORDER BY combined_score DESC
    """, (date_val, PRICE_CAP)).fetchall()

    if not rows:
        latest = conn.execute("""
            SELECT DISTINCT upload_date FROM combined_daily
            WHERE price > 0 AND price < ?
            ORDER BY upload_date DESC LIMIT 1
        """, (PRICE_CAP,)).fetchone()
        if latest:
            date_val = latest["upload_date"]
            rows = conn.execute("""
                SELECT * FROM combined_daily WHERE upload_date = ? AND price < ?
            """, (date_val, PRICE_CAP)).fetchall()

    regime = compute_regime(rows)
    results = []
    for r in rows:
        if r["symbol"] in EXCLUDED_SYMBOLS:
            continue
        yesterday = get_yesterday_data(conn, r["symbol"], date_val)
        rows_3d = get_3day_data(conn, r["symbol"], date_val)
        uw_rows = get_uw_trades(conn, r["symbol"], date_val)

        signals = detect_all_tier1(r, yesterday or r, rows_3d, uw_rows)
        warnings = get_warnings(r, regime, yesterday)

        d = row_to_dict(r)
        d["daytrade_score"] = compute_daytrade_score(r, signals)
        d["signal"] = get_daytrade_signal(r, signals)
        d["signals"] = signals
        d["warnings"] = warnings
        d["regime"] = regime["regime"]

        # Hold period suggestion
        d["hold_period"] = "1D" if any(s.get("hold") == "1D" for s in signals) else "1-3D"
        d["target"], d["stop"] = compute_daytrade_levels(d)
        results.append(d)

    results.sort(key=lambda x: x["daytrade_score"], reverse=True)
    trimmed = [trim_response(item, DAYTRADE_FIELDS) for item in results]
    conn.close()
    return {"date": date_val, "regime": regime, "count": len(trimmed), "trades": trimmed}


@app.post("/upload/morning")
async def upload_morning(file: UploadFile = File(...), upload_date: Optional[str] = None):
    """Upload morning MarketCap CSV, filtered to <$30."""
    try:
        contents = await file.read()
        df = pd.read_csv(io.BytesIO(contents), engine="python", on_bad_lines="skip")

        col_map = {
            'Symbol': 'symbol', 'Last': 'last_price', '% Change from Open': 'pct_change_open',
            'Call Premium': 'call_premium', 'Put Premium': 'put_premium',
            'Cumulative Call Delta': 'call_delta', 'Cumulative Put Delta': 'put_delta',
            'Cumulative Call Gamma': 'call_gamma', 'Cumulative Put Gamma': 'put_gamma',
            'Sigma 2 Percentage Change': 'sigma2_pct_change',
            'Volume': 'volume', 'Average Volume': 'avg_volume',
        }
        df = df.rename(columns=col_map)
        df['symbol'] = df['symbol'].astype(str).str.strip().str.upper()

        # Filter to small caps
        if 'last_price' in df.columns:
            df['last_price'] = df['last_price'].apply(parse_num)
            df = df[df['last_price'].notna() & (df['last_price'] > 0) & (df['last_price'] < PRICE_CAP)]

        date_val = validate_upload_date(upload_date)
        now_time = datetime.now().strftime("%H:%M")
        conn = get_db()

        count = 0
        for _, row in df.iterrows():
            sym = row.get('symbol')
            if not sym:
                continue
            cp = parse_num(row.get('call_premium')) or 0
            pp = parse_num(row.get('put_premium')) or 0
            cd = parse_num(row.get('call_delta')) or 0
            pd_val = parse_num(row.get('put_delta')) or 0
            cg = parse_num(row.get('call_gamma')) or 0
            pg = parse_num(row.get('put_gamma')) or 0
            vol = parse_num(row.get('volume')) or 0
            avg_vol = parse_num(row.get('avg_volume')) or 1
            raw = compute_raw_metrics(cp, pp, cd, pd_val, cg, pg, vol, avg_vol)

            conn.execute("""
                INSERT OR REPLACE INTO morning_flow
                (upload_date, snapshot_time, symbol, price, call_premium, put_premium,
                 call_delta, put_delta, call_gamma, put_gamma, volume, avg_volume,
                 sigma2_pct_change, premium_imbalance, delta_conviction, volume_spike,
                 daytrade_score, signal)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """, (
                date_val, now_time, sym, parse_num(row.get('last_price')),
                cp, pp, cd, pd_val, cg, pg,
                vol, avg_vol, parse_num(row.get('sigma2_pct_change')),
                raw["pi"], raw["dc"], raw["volume_spike"],
                0, ""  # score/signal computed below
            ))
            count += 1

        conn.commit()

        # Now compute scores for all morning rows
        mf_rows = conn.execute("""
            SELECT * FROM morning_flow WHERE upload_date = ? AND snapshot_time = ?
        """, (date_val, now_time)).fetchall()

        for mf in mf_rows:
            # Get historical data for signal detection
            yesterday = get_yesterday_data(conn, mf["symbol"], date_val)
            rows_3d = get_3day_data(conn, mf["symbol"], date_val)
            uw_rows = get_uw_trades(conn, mf["symbol"], date_val)
            signals = detect_all_tier1(mf, yesterday or mf, rows_3d, uw_rows)
            dt_score = compute_daytrade_score(mf, signals)
            dt_signal = get_daytrade_signal(mf, signals)
            conn.execute("""
                UPDATE morning_flow SET daytrade_score = ?, signal = ?
                WHERE upload_date = ? AND snapshot_time = ? AND symbol = ?
            """, (dt_score, dt_signal, date_val, now_time, mf["symbol"]))

        conn.commit()
        conn.close()
        return {"status": "success", "rows": count, "date": date_val, "time": now_time}
    except Exception as e:
        raise HTTPException(500, str(e))


# ============================================================
# Swing Trade Endpoints (trades.html)
# ============================================================

@app.get("/swing-trades")
async def get_swing_trades(
    upload_date: Optional[str] = None,
    bucket: Optional[str] = None,
):
    """Swing trades by bucket, ranked by long edge. LONG ONLY."""
    date_val = upload_date or today_str()
    conn = get_db()

    rows = conn.execute("""
        SELECT * FROM combined_daily
        WHERE upload_date = ? AND price > 0 AND price < ?
    """, (date_val, PRICE_CAP)).fetchall()

    if not rows:
        latest = conn.execute("""
            SELECT DISTINCT upload_date FROM combined_daily
            WHERE price > 0 AND price < ?
            ORDER BY upload_date DESC LIMIT 1
        """, (PRICE_CAP,)).fetchone()
        if latest:
            date_val = latest["upload_date"]
            rows = conn.execute("""
                SELECT * FROM combined_daily WHERE upload_date = ? AND price < ?
            """, (date_val, PRICE_CAP)).fetchall()

    regime = compute_regime(rows)
    results = {"SHORT": [], "MEDIUM": [], "LONG": []}

    for r in rows:
        if r["symbol"] in EXCLUDED_SYMBOLS:
            continue
        enriched = enrich_row(conn, r, regime)
        if not enriched:
            continue

        # Determine best bucket from time_bucket
        tb = _v(r, "time_bucket", "MEDIUM")
        if tb == "0DTE" or tb == "SHORT":
            bkt = "SHORT"
        elif tb == "LONG":
            bkt = "LONG"
        else:
            bkt = "MEDIUM"

        # Add swing-specific fields
        enriched["bucket"] = bkt
        enriched["hold_period"] = SWING_BUCKETS[bkt]["hold"]

        # Compute delta_sum (sum of recent DC values)
        hist = get_3day_data(conn, r["symbol"], date_val)
        dc_values = [_v(h, "delta_conviction", 0) for h in hist]
        enriched["delta_sum"] = round(sum(dc_values), 3)

        # Flow % (net premium direction consistency)
        if len(hist) >= 2:
            bullish_days = sum(1 for h in hist
                               if (_v(h, "mc_call_premium", 0) - _v(h, "mc_put_premium", 0)) > 0)
            enriched["flow_pct"] = round(bullish_days / len(hist) * 100, 0)
        else:
            enriched["flow_pct"] = 50

        enriched["sigma2"] = _v(r, "sigma2_pct_change", 0)

        results[bkt].append(enriched)

    # Sort each bucket by long edge (LONG ONLY)
    for bkt in results:
        results[bkt].sort(key=lambda x: x["long_edge"], reverse=True)

    if bucket and bucket in results:
        filtered = {bucket: results[bucket]}
    else:
        filtered = results

    # Trim response to only fields the UI needs
    trimmed = {k: [trim_response(item, SWING_FIELDS) for item in v] for k, v in filtered.items()}

    conn.close()
    return {
        "date": date_val,
        "regime": regime,
        "buckets": trimmed,
        "counts": {k: len(v) for k, v in results.items()},
    }


# ============================================================
# Journey Model (multi-day lifecycle tracking)
# ============================================================

def _build_journeys(conn, upload_date, lookback_days=20, max_symbols=140):
    """Track symbols across N days and classify into lifecycle categories."""
    from collections import defaultdict

    categories = {
        "building": [], "rebounding": [], "accumulating": [],
        "peaked": [], "fresh_fade": [], "faded": [],
        "washed_out": [], "flipped": [],
    }

    date_rows = conn.execute("""
        SELECT DISTINCT upload_date FROM combined_daily
        WHERE upload_date <= ?
        ORDER BY upload_date DESC LIMIT ?
    """, (upload_date, max(3, int(lookback_days)))).fetchall()
    dates = [r["upload_date"] for r in date_rows if r and r["upload_date"]]
    if not dates:
        return {**categories, "quiet_count": 0}

    top_rows = conn.execute("""
        SELECT symbol FROM combined_daily
        WHERE upload_date = ?
        ORDER BY ABS(combined_score - 35) DESC
        LIMIT ?
    """, (upload_date, max(20, int(max_symbols)))).fetchall()
    allowed = {r["symbol"] for r in top_rows if r and r["symbol"]} - EXCLUDED_SYMBOLS
    if not allowed:
        return {**categories, "quiet_count": 0}

    ph_dates = ",".join(["?"] * len(dates))
    ph_syms = ",".join(["?"] * len(allowed))
    hist_rows = conn.execute(f"""
        SELECT upload_date, symbol, price, combined_score, long_score, short_score,
               time_bucket, play_type, signal, premium_imbalance, delta_conviction, uw_whale_count
        FROM combined_daily
        WHERE upload_date IN ({ph_dates}) AND symbol IN ({ph_syms})
        ORDER BY symbol ASC, upload_date ASC
    """, dates + sorted(list(allowed))).fetchall()

    by_symbol = defaultdict(list)
    for r in hist_rows:
        by_symbol[r["symbol"]].append(r)

    def _dir(sig):
        s = (sig or "").upper()
        if s in ("FOMO", "EXHAUSTION", "ACCUMULATION"):
            return "UP"
        if s in ("AVOID",):
            return "DOWN"
        return "NEUTRAL"

    quiet_count = 0
    for sym, rows in by_symbol.items():
        if not rows:
            continue
        curr = rows[-1]
        current_score = float(curr["combined_score"] or 0.0)
        if current_score < 8:
            quiet_count += 1
            continue

        day_items = []
        peak_score = -1.0
        peak_date = curr["upload_date"]
        for r in rows:
            sc = float(r["combined_score"] or 0.0)
            if sc > peak_score:
                peak_score = sc
                peak_date = r["upload_date"]
            day_items.append({
                "date": r["upload_date"],
                "score": round(sc, 1),
                "pi": round(float(r["premium_imbalance"] or 0.0), 2),
                "dc": round(float(r["delta_conviction"] or 0.0), 2),
                "whales": int(r["uw_whale_count"] or 0),
                "signal": r["signal"],
                "price": float(r["price"] or 0.0),
            })

        prev = rows[-2] if len(rows) >= 2 else rows[-1]
        idx3 = max(0, len(rows) - 3)
        idx5 = max(0, len(rows) - 5)
        score3 = float(rows[idx3]["combined_score"] or 0.0)
        score5 = float(rows[idx5]["combined_score"] or 0.0)
        slope3 = (current_score - score3) / max(1.0, float(len(rows) - 1 if len(rows) < 3 else 2))
        slope5 = (current_score - score5) / max(1.0, float(min(len(rows) - 1, 4)))

        curr_dir = _dir(curr["signal"])
        prev_dir = _dir(prev["signal"])
        category = "building"

        if peak_score >= 70 and current_score < 20:
            category = "washed_out"
        elif len(rows) >= 2 and curr_dir != "NEUTRAL" and prev_dir != "NEUTRAL" and curr_dir != prev_dir:
            category = "flipped"
        elif current_score >= 70:
            category = "peaked" if slope3 >= 0 else "faded"
        elif current_score >= 50:
            category = "fresh_fade" if slope3 <= -6 else "building"
        elif current_score >= 30:
            if slope3 >= 4:
                category = "accumulating"
            elif (peak_score - current_score) >= 12 and slope3 > 0:
                category = "rebounding"
            elif slope5 <= -4:
                category = "faded"
            else:
                category = "building"
        else:
            category = "rebounding" if slope3 > 2 else "building"

        entry = {
            "symbol": sym,
            "price": float(curr["price"] or 0.0),
            "current_score": round(current_score, 1),
            "long_score": round(float(curr["long_score"] or 0.0), 1),
            "short_score": round(float(curr["short_score"] or 0.0), 1),
            "time_bucket": curr["time_bucket"],
            "play_type": curr["play_type"],
            "peak_score": round(peak_score, 1),
            "peak_date": peak_date,
            "days_tracked": len(rows),
            "category": category,
            "signal": curr["signal"],
            "days": day_items,
        }
        categories[category].append(entry)

    for k in list(categories.keys()):
        categories[k].sort(key=lambda x: (x.get("current_score", 0), x.get("peak_score", 0)), reverse=True)
        categories[k] = categories[k][:40]
    categories["quiet_count"] = quiet_count
    return categories


@app.get("/api/journeys")
async def get_journeys(upload_date: Optional[str] = None):
    """Multi-day journey lifecycle for all tracked symbols."""
    date_val = upload_date or today_str()
    conn = get_db()

    # Fall back to latest date if no data
    check = conn.execute(
        "SELECT 1 FROM combined_daily WHERE upload_date = ? LIMIT 1", (date_val,)
    ).fetchone()
    if not check:
        latest = conn.execute(
            "SELECT DISTINCT upload_date FROM combined_daily ORDER BY upload_date DESC LIMIT 1"
        ).fetchone()
        if latest:
            date_val = latest["upload_date"]

    journeys = _build_journeys(conn, date_val)
    conn.close()

    quiet_count = journeys.pop("quiet_count", 0)
    return {
        "date": date_val,
        "journeys": journeys,
        "quiet_count": quiet_count,
    }


# ============================================================
# Data Upload Endpoints
# ============================================================

@app.post("/upload/marketcap")
async def upload_marketcap(file: UploadFile = File(...), upload_date: Optional[str] = None):
    """Upload MC CSV, auto-filter price<$30, compute combined scores."""
    try:
        contents = await file.read()
        df = pd.read_csv(io.BytesIO(contents), engine="python", on_bad_lines="skip")

        col_map = {
            'Symbol': 'symbol', 'Last': 'last_price', '% Change from Open': 'pct_change_open',
            'Call Premium': 'call_premium', 'Put Premium': 'put_premium',
            'Cumulative Call Delta': 'call_delta', 'Cumulative Put Delta': 'put_delta',
            'Call Put Ratio': 'call_put_ratio',
            'Cumulative Call Gamma': 'call_gamma', 'Cumulative Put Gamma': 'put_gamma',
            'Sigma 2 Percentage Change': 'sigma2_pct_change',
            'Volume': 'volume', 'Average Volume': 'avg_volume',
        }
        df = df.rename(columns=col_map)
        if 'symbol' not in df.columns:
            raise HTTPException(400, "Missing 'Symbol' column")
        df['symbol'] = df['symbol'].astype(str).str.strip().str.upper()

        # Numeric parsing
        for col in ['last_price', 'call_premium', 'put_premium', 'call_delta', 'put_delta',
                     'call_gamma', 'put_gamma', 'sigma2_pct_change', 'volume', 'avg_volume',
                     'call_put_ratio', 'pct_change_open']:
            if col in df.columns:
                df[col] = df[col].apply(parse_num)

        # Filter to small caps
        if 'last_price' in df.columns:
            df = df[df['last_price'].notna() & (df['last_price'] > 0) & (df['last_price'] < PRICE_CAP)]

        date_val = validate_upload_date(upload_date)
        conn = get_db()
        conn.execute("DELETE FROM market_cap WHERE upload_date = ?", (date_val,))

        for _, row in df.iterrows():
            conn.execute("""
                INSERT OR IGNORE INTO market_cap
                (upload_date, symbol, last_price, pct_change_open, call_premium, put_premium,
                 call_delta, put_delta, call_put_ratio, call_gamma, put_gamma,
                 sigma2_pct_change, volume, avg_volume)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """, (
                date_val, row.get('symbol'), row.get('last_price'), row.get('pct_change_open'),
                row.get('call_premium'), row.get('put_premium'),
                row.get('call_delta'), row.get('put_delta'), row.get('call_put_ratio'),
                row.get('call_gamma'), row.get('put_gamma'),
                row.get('sigma2_pct_change'), row.get('volume'), row.get('avg_volume'),
            ))

        conn.commit()
        conn.close()
        compute_combined_scores(date_val)
        return {"status": "success", "source": "Market CAP", "rows": len(df), "date": date_val}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/upload/unusualwhales")
async def upload_unusualwhales(file: UploadFile = File(...), upload_date: Optional[str] = None):
    """Upload UW CSV, auto-filter small caps."""
    try:
        contents = await file.read()
        df = pd.read_csv(io.BytesIO(contents), engine="python", on_bad_lines="skip")

        if 'underlying_symbol' not in df.columns:
            raise HTTPException(400, "Missing 'underlying_symbol' column")
        df['underlying_symbol'] = df['underlying_symbol'].astype(str).str.strip().str.upper()

        # Filter by price only (no market_cap cross-check)
        conn = get_db()
        date_val = validate_upload_date(upload_date)

        if 'price' in df.columns or 'underlying_price' in df.columns:
            price_col = 'underlying_price' if 'underlying_price' in df.columns else 'price'
            df[price_col] = df[price_col].apply(parse_num)
            df = df[df[price_col].notna() & (df[price_col] > 0) & (df[price_col] < PRICE_CAP)]

        conn.execute("DELETE FROM unusual_whales WHERE upload_date = ?", (date_val,))

        count = 0
        for _, row in df.iterrows():
            conn.execute("""
                INSERT INTO unusual_whales
                (upload_date, trade_date, trade_time, symbol, side, strike, option_type,
                 expiry, dte, premium, volume, open_interest, iv, delta, gamma, theta,
                 bearish_or_bullish, tags, bid_vol, ask_vol, theo, is_new, price, exchange)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """, (
                date_val, row.get('date'), row.get('time'), row.get('underlying_symbol'),
                row.get('side'), parse_num(row.get('strike')), row.get('type'),
                row.get('expiry'), parse_num(row.get('DTE')),
                parse_num(row.get('premium')), parse_num(row.get('volume')),
                parse_num(row.get('open_interest')), parse_num(row.get('implied_volatility')),
                parse_num(row.get('delta')), parse_num(row.get('gamma')),
                parse_num(row.get('theta')), row.get('bearish_or_bullish'),
                row.get('tags'), parse_num(row.get('bid_vol')),
                parse_num(row.get('ask_vol')), parse_num(row.get('theo')),
                row.get('is_new'), parse_num(row.get('underlying_price')),
                row.get('exchange'),
            ))
            count += 1

        conn.commit()
        conn.close()
        compute_combined_scores(date_val)
        return {"status": "success", "source": "Unusual Whales", "rows": count, "date": date_val}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/upload/etrade")
async def upload_etrade(file: UploadFile = File(...), upload_date: Optional[str] = None):
    """Upload ET CSV, auto-filter small caps."""
    try:
        contents = await file.read()
        df = pd.read_csv(io.BytesIO(contents), engine="python", on_bad_lines="skip")

        date_val = validate_upload_date(upload_date)
        conn = get_db()

        # Parse symbol from E*Trade format
        def parse_et_symbol(val):
            if val is None or (isinstance(val, float) and pd.isna(val)):
                return None
            s = str(val).strip().upper()
            # E*Trade option symbols: "FIGS--260320C00012500" -> strip dashes+contract
            if '--' in s:
                s = re.split(r'-{2,}', s)[0]
            # Also handle space-separated: "AAPL 250221C150" -> take first part
            parts = s.split()
            return parts[0] if parts else None

        conn.execute("DELETE FROM etrade WHERE upload_date = ?", (date_val,))

        count = 0
        for _, row in df.iterrows():
            sym = parse_et_symbol(row.get('Symbol'))
            if not sym:
                continue

            # Filter by price only (no market_cap cross-check)
            lp = parse_num(row.get('Last Price')) or parse_num(row.get('last_price'))
            if lp is not None and lp >= PRICE_CAP:
                continue

            conn.execute("""
                INSERT INTO etrade
                (upload_date, symbol, strike, option_type, expiry, bid, ask, last,
                 call_volume_ratio, option_volume, avg_option_volume,
                 option_dollar_volume, last_price)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
            """, (
                date_val, sym,
                parse_num(row.get('Strike Price') or row.get('Strike Price.1')),
                row.get('Option Type') or row.get('Option Type.1'),
                row.get('Expiration Date'),
                parse_num(row.get('Bid Price, Option')),
                parse_num(row.get('Ask Price, Option')),
                parse_num(row.get('Trade Price')),
                parse_num(row.get('Call Vol Ratio')),
                parse_num(row.get('Volume, Option')),
                parse_num(row.get('Avg Option Volume')),
                parse_num(row.get('Option Dollar Volume')),
                lp,
            ))
            count += 1

        conn.commit()
        conn.close()
        compute_combined_scores(date_val)
        return {"status": "success", "source": "E*Trade", "rows": count, "date": date_val}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, str(e))


# ============================================================
# Combined Score Computation
# ============================================================

def compute_combined_scores(date_val):
    """Compute combined scores for all small-cap symbols on a date."""
    conn = get_db()

    mc_rows = conn.execute("""
        SELECT * FROM market_cap WHERE upload_date = ? AND last_price > 0 AND last_price < ?
    """, (date_val, PRICE_CAP)).fetchall()

    for mc in mc_rows:
        sym = mc["symbol"]
        price = mc["last_price"] or 0
        cp = mc["call_premium"] or 0
        pp = mc["put_premium"] or 0
        cd = mc["call_delta"] or 0
        pd_val = mc["put_delta"] or 0
        cg = mc["call_gamma"] or 0
        pg = mc["put_gamma"] or 0
        vol = mc["volume"] or 0
        avg_vol = mc["avg_volume"] or 1
        sigma2 = mc["sigma2_pct_change"] or 0
        cpr = mc["call_put_ratio"] or 0

        # Use shared metrics module
        raw = compute_raw_metrics(cp, pp, cd, pd_val, cg, pg, vol, avg_vol)
        ratios = compute_ratios(raw, cg, pg, price, avg_vol)
        scores = compute_scores(raw, ratios, sigma2, pi=raw["pi"])
        cls = classify(scores, ratios)

        # UW aggregation
        uw_trades = conn.execute("""
            SELECT * FROM unusual_whales WHERE upload_date = ? AND symbol = ?
        """, (date_val, sym)).fetchall()
        uw = aggregate_uw(uw_trades)

        # ET aggregation
        et_trades = conn.execute("""
            SELECT * FROM etrade WHERE upload_date = ? AND symbol = ?
        """, (date_val, sym)).fetchall()
        et = aggregate_et(et_trades)

        mc_sc = compute_mc_score(scores["ps"], scores["ppd"])

        # Weighted combination: MC 35%, UW 35%, ET 20%, agreement bonus 10%
        mc_bullish = 1 if raw["pi"] > 0 else 0
        uw_bullish = 1 if uw["bull_pct"] > 50 else 0
        et_bullish = 1 if et["max_cvr"] > 1 else 0
        agreement_count = mc_bullish + uw_bullish + et_bullish
        sources_present = (1 if mc_sc > 0 else 0) + (1 if uw["uw_score"] > 0 else 0) + (1 if et["et_score"] > 0 else 0)
        agreement_bonus = (agreement_count / max(sources_present, 1)) * 10 if sources_present >= 2 else 0

        # Scale each source to its max contribution
        combined_score = round(mc_sc + uw["uw_score"] + et["et_score"] + agreement_bonus, 1)

        # Upsert combined_daily
        conn.execute("""
            INSERT OR REPLACE INTO combined_daily
            (upload_date, symbol, price, pct_change,
             mc_call_premium, mc_put_premium, mc_call_delta, mc_put_delta,
             mc_call_gamma, mc_put_gamma, mc_call_put_ratio, mc_volume, mc_avg_volume,
             premium_imbalance, delta_conviction, smart_money_flow, volume_spike,
             uw_total_premium, uw_whale_count, uw_bullish_count, uw_bearish_count,
             uw_bullish_pct, uw_avg_dte, uw_largest_trade,
             et_max_call_vol_ratio, et_total_dollar_volume, et_total_option_volume,
             mc_score, uw_score, et_score, combined_score,
             mc_bullish, uw_bullish, et_bullish,
             signal, long_score, short_score, time_bucket, play_type,
             premium_significance, ppd_ratio, dpg_ratio, sigma2_pct_change)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        """, (
            date_val, sym, price, mc["pct_change_open"],
            cp, pp, cd, pd_val, cg, pg, cpr, vol, avg_vol,
            raw["pi"], raw["dc"], raw["smf"], raw["volume_spike"],
            uw["total_prem"], uw["whale_count"], uw["bullish_count"], uw["bearish_count"],
            uw["bull_pct"], uw["avg_dte"], uw["largest"],
            et["max_cvr"], et["total_dv"], et["total_ov"],
            mc_sc, uw["uw_score"], et["et_score"], combined_score,
            mc_bullish, uw_bullish, et_bullish,
            cls["signal"],
            scores["long"], scores["short"],
            cls["time_bucket"], cls["play_type"],
            ratios["prem_sig"], ratios["ppd"], ratios["dpg"], sigma2,
        ))

    conn.commit()
    conn.close()


# ============================================================
# AI Intel Endpoint
# ============================================================

@app.get("/api/intel")
async def get_intel(upload_date: Optional[str] = None):
    """Simulation-backed intel patterns detected today."""
    date_val = upload_date or today_str()
    conn = get_db()

    rows = conn.execute("""
        SELECT * FROM combined_daily
        WHERE upload_date = ? AND price > 0 AND price < ?
    """, (date_val, PRICE_CAP)).fetchall()

    if not rows:
        latest = conn.execute("""
            SELECT DISTINCT upload_date FROM combined_daily
            WHERE price > 0 AND price < ?
            ORDER BY upload_date DESC LIMIT 1
        """, (PRICE_CAP,)).fetchone()
        if latest:
            date_val = latest["upload_date"]
            rows = conn.execute("""
                SELECT * FROM combined_daily WHERE upload_date = ? AND price < ?
            """, (date_val, PRICE_CAP)).fetchall()

    detected = []
    for r in rows:
        sym = r["symbol"]
        price = _v(r, "price", 0)
        pct = _v(r, "pct_change", 0)
        dc = _v(r, "delta_conviction", 0)
        vol = _v(r, "volume_spike", 1)
        pi = _v(r, "premium_imbalance", 0)
        mc_score = _v(r, "mc_score", 50)
        uw_score = _v(r, "uw_score", 50)
        cg = abs(_v(r, "mc_call_gamma", 0))
        pg = abs(_v(r, "mc_put_gamma", 0))

        # Stealth Accumulation
        if pct and pct < 0 and dc > 0.4 and vol < 0.5:
            detected.append({
                "pattern": "STEALTH_ACCUMULATION", "symbol": sym, "price": price,
                **INTEL_PATTERNS["STEALTH_ACCUMULATION"],
                "metrics": {"pct_change": pct, "dc": dc, "vol": vol}
            })

        # Volume Fakeout (need yesterday)
        yesterday = get_yesterday_data(conn, sym, date_val)
        if yesterday:
            yv = _v(yesterday, "volume_spike", 1)
            if yv > 2.0 and vol < 0.5:
                detected.append({
                    "pattern": "VOLUME_FAKEOUT", "symbol": sym, "price": price,
                    **INTEL_PATTERNS["VOLUME_FAKEOUT"],
                    "metrics": {"yesterday_vol": yv, "today_vol": vol}
                })

        # Whale Discovery
        if yesterday:
            wh_today = _v(r, "uw_whale_count", 0)
            wh_yest = _v(yesterday, "uw_whale_count", 0)
            if wh_today >= 1 and wh_yest == 0:
                detected.append({
                    "pattern": "WHALE_DISCOVERY", "symbol": sym, "price": price,
                    **INTEL_PATTERNS["WHALE_DISCOVERY"],
                    "metrics": {"whales_today": wh_today}
                })

        # Monday Setup
        try:
            dow = datetime.strptime(date_val, "%Y-%m-%d").weekday()
            if dow == 0 and _v(r, "uw_whale_count", 0) >= 1:
                detected.append({
                    "pattern": "MONDAY_SETUP", "symbol": sym, "price": price,
                    **INTEL_PATTERNS["MONDAY_SETUP"],
                    "metrics": {"whales": _v(r, "uw_whale_count", 0)}
                })
        except (ValueError, TypeError):
            pass

        # Gamma Balance
        total_g = cg + pg
        if total_g > 0:
            ratio = cg / total_g
            if 0.5 <= ratio <= 0.7:
                detected.append({
                    "pattern": "GAMMA_BALANCE", "symbol": sym, "price": price,
                    **INTEL_PATTERNS["GAMMA_BALANCE"],
                    "metrics": {"call_gamma_pct": round(ratio, 3)}
                })

        # Ignored Brewing
        if mc_score < 10 and uw_score < 10 and dc > 0.5:
            detected.append({
                "pattern": "IGNORED_BREWING", "symbol": sym, "price": price,
                **INTEL_PATTERNS["IGNORED_BREWING"],
                "metrics": {"mc_score": mc_score, "uw_score": uw_score, "dc": dc}
            })

    conn.close()
    return {"date": date_val, "count": len(detected), "intel": detected}


# ============================================================
# Simulation Results Endpoints
# ============================================================

def load_sim_results(filename):
    """Load pre-computed simulation results from _smallcap_*_results.txt"""
    results_dir = os.path.join(os.path.dirname(__file__),
                                "..", "..", "options-pro-with-patterns-diagnostics", "backend")
    filepath = os.path.join(results_dir, filename)
    if not os.path.exists(filepath):
        return {"error": f"Results file not found: {filename}", "data": []}

    try:
        with open(filepath, "r", encoding="utf-8", errors="replace") as f:
            content = f.read()
        # Parse text tables into structured data
        sections = parse_results_file(content)
        return {"file": filename, "sections": sections}
    except Exception as e:
        return {"error": str(e), "data": []}


def parse_results_file(content):
    """Parse a results text file into sections with tables."""
    sections = []
    current_section = None
    current_rows = []
    header = None

    for line in content.split("\n"):
        line = line.rstrip()

        # Section headers (lines starting with === or ---)
        if line.startswith("===") or line.startswith("---"):
            if current_section and (current_rows or header):
                sections.append({
                    "title": current_section,
                    "header": header,
                    "rows": current_rows,
                })
                current_rows = []
                header = None
            continue

        # Detect section title (ALL CAPS or numbered)
        if line and (line.isupper() or re.match(r'^\d+\.', line)):
            if current_section and (current_rows or header):
                sections.append({
                    "title": current_section,
                    "header": header,
                    "rows": current_rows,
                })
                current_rows = []
                header = None
            current_section = line.strip()
            continue

        # Detect table rows (contain | or tabs)
        if "|" in line:
            cells = [c.strip() for c in line.split("|") if c.strip()]
            if cells:
                if header is None:
                    header = cells
                else:
                    # Skip separator rows
                    if not all(c.replace("-", "").replace(":", "") == "" for c in cells):
                        current_rows.append(cells)
        elif "\t" in line:
            cells = [c.strip() for c in line.split("\t") if c.strip()]
            if cells:
                if header is None:
                    header = cells
                else:
                    current_rows.append(cells)

    # Last section
    if current_section and (current_rows or header):
        sections.append({
            "title": current_section,
            "header": header,
            "rows": current_rows,
        })

    return sections


@app.get("/api/sim/backtest")
async def sim_backtest():
    return load_sim_results("_smallcap_results.txt")


@app.get("/api/sim/timeframes")
async def sim_timeframes():
    return load_sim_results("_smallcap_timeframes_results.txt")


@app.get("/api/sim/gamma")
async def sim_gamma():
    return load_sim_results("_smallcap_gamma_deep_results.txt")


@app.get("/api/sim/whale-exec")
async def sim_whale_exec():
    return load_sim_results("_smallcap_whale_execution_results.txt")


@app.get("/api/sim/multiday")
async def sim_multiday():
    return load_sim_results("_smallcap_multiday_results.txt")


@app.get("/api/sim/dte")
async def sim_dte():
    return load_sim_results("_smallcap_dte_results.txt")


@app.get("/api/sim/divergence")
async def sim_divergence():
    return load_sim_results("_smallcap_divergence_results.txt")


@app.get("/api/sim/regime")
async def sim_regime():
    return load_sim_results("_smallcap_regime_sector_results.txt")


# ============================================================
# Data Management Endpoints
# ============================================================

@app.delete("/api/data/{source}")
async def delete_data(source: str, upload_date: str = Query(...)):
    """Delete data for a source on a given date."""
    valid_sources = {
        "marketcap": "market_cap",
        "unusualwhales": "unusual_whales",
        "etrade": "etrade",
        "morning": "morning_flow",
    }
    if source not in valid_sources:
        raise HTTPException(400, f"Invalid source. Must be one of: {', '.join(valid_sources.keys())}")

    date_val = validate_upload_date(upload_date)
    table = valid_sources[source]
    conn = get_db()

    result = conn.execute(f"DELETE FROM {table} WHERE upload_date = ?", (date_val,))
    rows_deleted = result.rowcount

    # If marketcap deleted, also remove derived combined_daily
    if source == "marketcap":
        cd_result = conn.execute("DELETE FROM combined_daily WHERE upload_date = ?", (date_val,))
        rows_deleted += cd_result.rowcount

    conn.commit()
    conn.close()
    return {"status": "deleted", "source": source, "date": date_val, "rows_deleted": rows_deleted}


@app.post("/api/upload-preview/marketcap")
async def upload_preview_marketcap(file: UploadFile = File(...)):
    """Preview a Market CAP CSV without writing to DB."""
    try:
        contents = await file.read()
        df = pd.read_csv(io.BytesIO(contents), engine="python", on_bad_lines="skip")

        col_map = {
            'Symbol': 'symbol', 'Last': 'last_price', '% Change from Open': 'pct_change_open',
            'Call Premium': 'call_premium', 'Put Premium': 'put_premium',
            'Cumulative Call Delta': 'call_delta', 'Cumulative Put Delta': 'put_delta',
            'Call Put Ratio': 'call_put_ratio',
            'Cumulative Call Gamma': 'call_gamma', 'Cumulative Put Gamma': 'put_gamma',
            'Sigma 2 Percentage Change': 'sigma2_pct_change',
            'Volume': 'volume', 'Average Volume': 'avg_volume',
        }
        df = df.rename(columns=col_map)
        if 'symbol' not in df.columns:
            raise HTTPException(400, "Missing 'Symbol' column")
        df['symbol'] = df['symbol'].astype(str).str.strip().str.upper()

        total_rows = len(df)

        for col in ['last_price', 'call_premium', 'put_premium', 'call_delta', 'put_delta',
                     'call_gamma', 'put_gamma', 'sigma2_pct_change', 'volume', 'avg_volume',
                     'call_put_ratio', 'pct_change_open']:
            if col in df.columns:
                df[col] = df[col].apply(parse_num)

        if 'last_price' in df.columns:
            df = df[df['last_price'].notna() & (df['last_price'] > 0) & (df['last_price'] < PRICE_CAP)]

        filtered_count = len(df)
        columns = list(df.columns)
        sample = df.head(5).fillna("").to_dict(orient="records")

        return {
            "columns": columns,
            "total_rows": total_rows,
            "filtered_count": filtered_count,
            "sample": sample,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, str(e))


@app.get("/api/dates")
async def list_dates():
    """List all distinct dates in combined_daily with row counts."""
    conn = get_db()
    rows = conn.execute("""
        SELECT upload_date, COUNT(*) as count
        FROM combined_daily
        GROUP BY upload_date
        ORDER BY upload_date DESC
    """).fetchall()
    conn.close()
    return {"dates": [{"date": r["upload_date"], "count": r["count"]} for r in rows]}


@app.get("/api/upload-history")
async def upload_history():
    """Get upload history showing distinct dates and row counts per source."""
    conn = get_db()
    history = []

    sources = [
        ("Market CAP", "market_cap", "marketcap"),
        ("Unusual Whales", "unusual_whales", "unusualwhales"),
        ("E*Trade", "etrade", "etrade"),
        ("Morning Flow", "morning_flow", "morning"),
    ]
    for source, table, key in sources:
        rows = conn.execute(f"""
            SELECT upload_date, COUNT(*) as row_count
            FROM {table}
            GROUP BY upload_date
            ORDER BY upload_date DESC
            LIMIT 30
        """).fetchall()
        for r in rows:
            history.append({
                "source": source,
                "source_key": key,
                "date": r["upload_date"],
                "rows": r["row_count"],
            })

    history.sort(key=lambda x: x["date"], reverse=True)
    conn.close()
    return {"history": history}


@app.get("/api/morning-snapshots")
async def morning_snapshots(upload_date: Optional[str] = None):
    """Get distinct snapshot times and counts for a date."""
    date_val = upload_date or today_str()
    conn = get_db()
    rows = conn.execute("""
        SELECT snapshot_time, COUNT(*) as count
        FROM morning_flow
        WHERE upload_date = ?
        GROUP BY snapshot_time
        ORDER BY snapshot_time
    """, (date_val,)).fetchall()
    conn.close()
    return {
        "date": date_val,
        "snapshots": [{"time": r["snapshot_time"], "count": r["count"]} for r in rows],
    }


# ============================================================
# Symbol Detail & E*Trade Endpoints
# ============================================================

def categorize_by_dte(rows):
    """Group UW trades into DTE buckets."""
    buckets = {"weeklies": [], "monthly": [], "quarterly": [], "leaps": []}
    for r in rows:
        d = row_to_dict(r)
        dte = d.get("dte") or 0
        if dte <= 7:
            buckets["weeklies"].append(d)
        elif dte <= 30:
            buckets["monthly"].append(d)
        elif dte <= 90:
            buckets["quarterly"].append(d)
        else:
            buckets["leaps"].append(d)
    return buckets


@app.get("/api/symbols/search")
async def symbol_search(q: str = Query("", min_length=1)):
    """Autocomplete symbol search from combined_daily."""
    conn = get_db()
    rows = conn.execute("""
        SELECT DISTINCT symbol FROM combined_daily
        WHERE symbol LIKE ? ORDER BY symbol LIMIT 20
    """, (q.upper() + "%",)).fetchall()
    conn.close()
    return {"symbols": [r["symbol"] for r in rows]}


@app.get("/api/symbol/{symbol}")
async def symbol_detail(symbol: str, upload_date: Optional[str] = None):
    """Full symbol detail: enriched data + raw MC + UW by DTE + ET strikes + history."""
    sym = symbol.upper()
    conn = get_db()
    date_val = upload_date or today_str()

    # Find latest date with data for this symbol
    check = conn.execute(
        "SELECT upload_date FROM combined_daily WHERE symbol = ? AND upload_date <= ? ORDER BY upload_date DESC LIMIT 1",
        (sym, date_val)
    ).fetchone()
    if not check:
        conn.close()
        raise HTTPException(404, f"No data for {sym}")
    date_val = check["upload_date"]

    # Enriched combined_daily row
    row = conn.execute(
        "SELECT * FROM combined_daily WHERE symbol = ? AND upload_date = ?",
        (sym, date_val)
    ).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, f"No data for {sym} on {date_val}")

    regime = compute_regime(conn.execute(
        "SELECT * FROM combined_daily WHERE upload_date = ? AND price > 0 AND price < ?",
        (date_val, PRICE_CAP)
    ).fetchall())
    enriched = enrich_row(conn, row, regime)

    # Source flags
    has_mc = 1 if _v(row, "mc_score", 0) > 0 or _v(row, "mc_call_premium", 0) > 0 or _v(row, "mc_put_premium", 0) > 0 else 0
    has_uw = 1 if _v(row, "uw_score", 0) > 0 or _v(row, "uw_whale_count", 0) > 0 else 0
    has_et = 1 if _v(row, "et_score", 0) > 0 or _v(row, "et_total_option_volume", 0) > 0 else 0
    enriched["has_mc"] = has_mc
    enriched["has_uw"] = has_uw
    enriched["has_et"] = has_et

    # Raw market_cap data
    mc_row = conn.execute(
        "SELECT * FROM market_cap WHERE symbol = ? AND upload_date = ?",
        (sym, date_val)
    ).fetchone()
    mc_data = row_to_dict(mc_row) if mc_row else None

    # UW trades grouped by DTE
    uw_rows = conn.execute(
        "SELECT * FROM unusual_whales WHERE symbol = ? AND upload_date = ? ORDER BY premium DESC",
        (sym, date_val)
    ).fetchall()
    uw_buckets = categorize_by_dte(uw_rows)
    uw_summary = {}
    for bkt_name, trades in uw_buckets.items():
        if trades:
            total_prem = sum((t.get("premium") or 0) for t in trades)
            bullish = sum(1 for t in trades if (t.get("bearish_or_bullish") or "").upper() == "BULLISH")
            uw_summary[bkt_name] = {
                "count": len(trades),
                "total_premium": total_prem,
                "bullish": bullish,
                "bearish": len(trades) - bullish,
            }

    # ET strikes
    et_rows = conn.execute(
        "SELECT * FROM etrade WHERE symbol = ? AND upload_date = ? ORDER BY option_dollar_volume DESC",
        (sym, date_val)
    ).fetchall()
    et_data = [row_to_dict(r) for r in et_rows]

    # 30-day history
    hist_rows = conn.execute("""
        SELECT * FROM combined_daily WHERE symbol = ? AND upload_date <= ?
        ORDER BY upload_date DESC LIMIT 30
    """, (sym, date_val)).fetchall()
    history = []
    for h in hist_rows:
        hd = row_to_dict(h)
        h_mc = 1 if _v(h, "mc_score", 0) > 0 or _v(h, "mc_call_premium", 0) > 0 else 0
        h_uw = 1 if _v(h, "uw_score", 0) > 0 or _v(h, "uw_whale_count", 0) > 0 else 0
        h_et = 1 if _v(h, "et_score", 0) > 0 or _v(h, "et_total_option_volume", 0) > 0 else 0
        history.append({
            "date": hd.get("upload_date"),
            "price": _v(h, "price", 0),
            "pct_change": _v(h, "pct_change", 0),
            "combined_score": _v(h, "combined_score", 0),
            "signal": _v(h, "signal", ""),
            "pi": round(_v(h, "premium_imbalance", 0), 3),
            "dc": round(_v(h, "delta_conviction", 0), 3),
            "volume_spike": round(_v(h, "volume_spike", 1), 2),
            "uw_whale_count": _v(h, "uw_whale_count", 0),
            "long_score": _v(h, "long_score", 0),
            "short_score": _v(h, "short_score", 0),
            "mc_score": round(_v(h, "mc_score", 0), 1),
            "uw_score": round(_v(h, "uw_score", 0), 1),
            "et_score": round(_v(h, "et_score", 0), 1),
            "uw_bullish_pct": round(_v(h, "uw_bullish_pct", 0), 0),
            "uw_total_premium": _v(h, "uw_total_premium", 0),
            "et_cvr": round(_v(h, "et_max_call_vol_ratio", 0), 1),
            "et_dollar_vol": _v(h, "et_total_dollar_volume", 0),
            "sigma2": round(_v(h, "sigma2_pct_change", 0), 1),
            "time_bucket": _v(h, "time_bucket", ""),
            "play_type": _v(h, "play_type", ""),
            "has_mc": h_mc, "has_uw": h_uw, "has_et": h_et,
            "sources": h_mc + h_uw + h_et,
        })

    conn.close()
    return {
        "date": date_val,
        "enriched": enriched,
        "mc": mc_data,
        "uw_buckets": uw_buckets,
        "uw_summary": uw_summary,
        "et_strikes": et_data,
        "history": history,
    }


@app.get("/api/symbol/{symbol}/flow-history")
async def symbol_flow_history(symbol: str, days: int = 15):
    """15-day flow with anomaly flags."""
    sym = symbol.upper()
    conn = get_db()

    rows = conn.execute("""
        SELECT * FROM combined_daily WHERE symbol = ?
        ORDER BY upload_date DESC LIMIT ?
    """, (sym, days + 1)).fetchall()

    if not rows:
        conn.close()
        raise HTTPException(404, f"No data for {sym}")

    flow = []
    for i, r in enumerate(rows[:-1] if len(rows) > 1 else rows):
        prev = rows[i + 1] if i + 1 < len(rows) else None
        pi = _v(r, "premium_imbalance", 0)
        dc = _v(r, "delta_conviction", 0)
        vol = _v(r, "volume_spike", 1)
        whales = _v(r, "uw_whale_count", 0)
        cp = _v(r, "mc_call_premium", 0)
        pp = _v(r, "mc_put_premium", 0)

        flags = []
        # SURGE: volume spike > 3x
        if vol > 3:
            flags.append("SURGE")
        # DRY: volume < 0.3x
        if vol < 0.3:
            flags.append("DRY")
        # FLIP: PI sign change from previous day (both must be significant)
        if prev:
            prev_pi = _v(prev, "premium_imbalance", 0)
            if pi * prev_pi < 0 and abs(pi) > 0.2 and abs(prev_pi) > 0.2:
                flags.append("FLIP")
            # DIVERGENCE: price up but PI/DC negative (or vice versa)
            pct = _v(r, "pct_change", 0) or 0
            if pct > 2 and pi < -0.2:
                flags.append("DIVERGENCE")
            elif pct < -2 and pi > 0.2:
                flags.append("DIVERGENCE")
        # PUT+: heavy put buying
        if pp > 0 and cp > 0 and pp / (cp + pp) > 0.7:
            flags.append("PUT+")

        flow.append({
            "date": r["upload_date"],
            "price": _v(r, "price", 0),
            "pct_change": _v(r, "pct_change", 0),
            "pi": round(pi, 3),
            "dc": round(dc, 3),
            "volume_spike": round(vol, 2),
            "whales": whales,
            "call_prem": round(cp, 0),
            "put_prem": round(pp, 0),
            "flags": flags,
        })

    conn.close()
    return {"symbol": sym, "days": len(flow), "flow": flow}


@app.get("/api/etrade/dates")
async def etrade_dates():
    """Distinct upload dates from etrade table."""
    conn = get_db()
    rows = conn.execute("""
        SELECT DISTINCT upload_date FROM etrade ORDER BY upload_date DESC
    """).fetchall()
    conn.close()
    return {"dates": [r["upload_date"] for r in rows]}


@app.get("/api/etrade/dashboard")
async def etrade_dashboard(date: Optional[str] = None):
    """Aggregated E*Trade data by symbol for a date."""
    conn = get_db()

    if date:
        date_val = date
    else:
        latest = conn.execute(
            "SELECT DISTINCT upload_date FROM etrade ORDER BY upload_date DESC LIMIT 1"
        ).fetchone()
        date_val = latest["upload_date"] if latest else None

    if not date_val:
        conn.close()
        return {"date": None, "symbols": [], "stats": {}}

    rows = conn.execute("""
        SELECT symbol, last_price,
               COUNT(*) as trades,
               SUM(COALESCE(option_volume, 0)) as total_opt_vol,
               SUM(COALESCE(option_dollar_volume, 0)) as total_dollar_vol,
               MAX(CASE WHEN COALESCE(avg_option_volume, 0) > 0 THEN CAST(option_volume AS REAL) / avg_option_volume ELSE COALESCE(call_volume_ratio, 0) END) as max_cvr,
               SUM(CASE WHEN UPPER(option_type) IN ('CALL', 'C') THEN 1 ELSE 0 END) as calls,
               SUM(CASE WHEN UPPER(option_type) IN ('PUT', 'P') THEN 1 ELSE 0 END) as puts
        FROM etrade WHERE upload_date = ?
        GROUP BY symbol
        ORDER BY total_dollar_vol DESC
    """, (date_val,)).fetchall()

    symbols = []
    total_vol = 0
    total_dv = 0
    cvr_sum = 0
    for r in rows:
        d = row_to_dict(r)
        symbols.append(d)
        total_vol += d.get("total_opt_vol") or 0
        total_dv += d.get("total_dollar_vol") or 0
        cvr_sum += d.get("max_cvr") or 0

    stats = {
        "symbol_count": len(symbols),
        "total_volume": total_vol,
        "total_dollar_volume": total_dv,
        "avg_cvr": round(cvr_sum / len(symbols), 2) if symbols else 0,
        "top_cvr": max((s.get("max_cvr") or 0) for s in symbols) if symbols else 0,
    }

    conn.close()
    return {"date": date_val, "symbols": symbols, "stats": stats}


@app.get("/api/etrade/history")
async def etrade_history(days: int = 30):
    """E*Trade symbol history across multiple upload dates.
    Shows recurring symbols with CVR/volume trends."""
    conn = get_db()

    # Get all dates
    all_dates = [r[0] for r in conn.execute(
        "SELECT DISTINCT upload_date FROM etrade ORDER BY upload_date DESC LIMIT ?", (days,)
    ).fetchall()]

    if not all_dates:
        conn.close()
        return {"dates": [], "symbols": []}

    placeholders = ",".join("?" * len(all_dates))
    rows = conn.execute(f"""
        SELECT upload_date, symbol, last_price,
               COUNT(*) as trades,
               SUM(COALESCE(option_volume, 0)) as total_opt_vol,
               SUM(COALESCE(option_dollar_volume, 0)) as total_dollar_vol,
               MAX(CASE WHEN COALESCE(avg_option_volume, 0) > 0
                   THEN CAST(option_volume AS REAL) / avg_option_volume
                   ELSE COALESCE(call_volume_ratio, 0) END) as max_cvr,
               SUM(CASE WHEN UPPER(option_type) IN ('CALL', 'C') THEN 1 ELSE 0 END) as calls,
               SUM(CASE WHEN UPPER(option_type) IN ('PUT', 'P') THEN 1 ELSE 0 END) as puts
        FROM etrade WHERE upload_date IN ({placeholders})
        GROUP BY upload_date, symbol
        ORDER BY symbol, upload_date
    """, all_dates).fetchall()
    conn.close()

    # Group by symbol, build history per date
    sym_map = {}
    for r in rows:
        d = row_to_dict(r)
        sym = d["symbol"]
        if sym not in sym_map:
            sym_map[sym] = {"symbol": sym, "appearances": 0, "history": []}
        sym_map[sym]["appearances"] += 1
        sym_map[sym]["history"].append({
            "date": d["upload_date"],
            "price": d["last_price"],
            "trades": d["trades"],
            "opt_vol": d["total_opt_vol"],
            "dollar_vol": d["total_dollar_vol"],
            "max_cvr": round(d["max_cvr"] or 0, 1),
            "calls": d["calls"],
            "puts": d["puts"],
        })

    # Sort by appearances desc, then by latest dollar volume
    symbols = sorted(sym_map.values(), key=lambda s: (
        -s["appearances"],
        -(s["history"][-1]["dollar_vol"] if s["history"] else 0)
    ))

    # Add summary stats
    for s in symbols:
        h = s["history"]
        s["latest_price"] = h[-1]["price"] if h else None
        s["latest_cvr"] = h[-1]["max_cvr"] if h else 0
        s["avg_cvr"] = round(sum(x["max_cvr"] for x in h) / len(h), 1) if h else 0
        s["total_dollar_vol"] = sum(x["dollar_vol"] for x in h)
        s["cvr_trend"] = [x["max_cvr"] for x in h]  # sparkline data

    return {"dates": sorted(all_dates), "symbols": symbols}


@app.get("/api/etrade/strikes")
async def etrade_strikes(symbol: str, date: Optional[str] = None):
    """Strike-level detail for a symbol on a date."""
    conn = get_db()
    date_val = date
    if not date_val:
        latest = conn.execute(
            "SELECT DISTINCT upload_date FROM etrade ORDER BY upload_date DESC LIMIT 1"
        ).fetchone()
        date_val = latest["upload_date"] if latest else None

    if not date_val:
        conn.close()
        return {"symbol": symbol.upper(), "date": None, "strikes": []}

    rows = conn.execute("""
        SELECT * FROM etrade WHERE symbol = ? AND upload_date = ?
        ORDER BY option_dollar_volume DESC
    """, (symbol.upper(), date_val)).fetchall()

    conn.close()
    return {
        "symbol": symbol.upper(),
        "date": date_val,
        "strikes": [row_to_dict(r) for r in rows],
    }


@app.get("/api/expiry-calendar")
async def expiry_calendar():
    """Upcoming expiry dates with whale/ET positioning, grouped by date."""
    conn = get_db()
    today = today_str()

    # UW trades with future expiries
    uw_rows = conn.execute("""
        SELECT symbol, expiry, premium, bearish_or_bullish, option_type, dte, strike, volume
        FROM unusual_whales
        WHERE expiry >= ? AND expiry IS NOT NULL AND expiry != ''
        ORDER BY expiry, premium DESC
    """, (today,)).fetchall()

    # ET trades with future expiries
    et_rows = conn.execute("""
        SELECT symbol, expiry, option_dollar_volume, option_volume, option_type,
               CASE WHEN COALESCE(avg_option_volume, 0) > 0 THEN CAST(option_volume AS REAL) / avg_option_volume ELSE COALESCE(call_volume_ratio, 0) END as call_volume_ratio,
               strike, last_price
        FROM etrade
        WHERE expiry >= ? AND expiry IS NOT NULL AND expiry != ''
        ORDER BY expiry, option_dollar_volume DESC
    """, (today,)).fetchall()

    conn.close()

    # Group by expiry date
    expiry_map = {}

    for r in uw_rows:
        exp = r["expiry"]
        if not exp:
            continue
        # Normalize date format
        try:
            if "/" in exp:
                dt = datetime.strptime(exp, "%m/%d/%Y")
                exp = dt.strftime("%Y-%m-%d")
            elif len(exp) == 10:
                datetime.strptime(exp, "%Y-%m-%d")
        except (ValueError, TypeError):
            continue

        if exp not in expiry_map:
            expiry_map[exp] = {"uw_symbols": {}, "et_symbols": {}, "uw_total_premium": 0, "et_total_dollar_vol": 0}

        sym = r["symbol"]
        prem = r["premium"] or 0
        bias = (r["bearish_or_bullish"] or "").upper()
        otype = (r["option_type"] or "").upper()

        if sym not in expiry_map[exp]["uw_symbols"]:
            expiry_map[exp]["uw_symbols"][sym] = {
                "symbol": sym, "total_premium": 0, "trades": 0,
                "calls": 0, "puts": 0, "bullish": 0, "bearish": 0,
            }
        entry = expiry_map[exp]["uw_symbols"][sym]
        entry["total_premium"] += prem
        entry["trades"] += 1
        if otype in ("CALL", "C"):
            entry["calls"] += 1
        elif otype in ("PUT", "P"):
            entry["puts"] += 1
        if bias == "BULLISH":
            entry["bullish"] += 1
        elif bias == "BEARISH":
            entry["bearish"] += 1
        expiry_map[exp]["uw_total_premium"] += prem

    for r in et_rows:
        exp = r["expiry"]
        if not exp:
            continue
        try:
            if "/" in exp:
                dt = datetime.strptime(exp, "%m/%d/%Y")
                exp = dt.strftime("%Y-%m-%d")
            elif len(exp) == 10:
                datetime.strptime(exp, "%Y-%m-%d")
        except (ValueError, TypeError):
            continue

        if exp not in expiry_map:
            expiry_map[exp] = {"uw_symbols": {}, "et_symbols": {}, "uw_total_premium": 0, "et_total_dollar_vol": 0}

        sym = r["symbol"]
        dv = r["option_dollar_volume"] or 0
        otype = (r["option_type"] or "").upper()

        if sym not in expiry_map[exp]["et_symbols"]:
            expiry_map[exp]["et_symbols"][sym] = {
                "symbol": sym, "total_dollar_vol": 0, "trades": 0,
                "calls": 0, "puts": 0, "max_cvr": 0,
            }
        entry = expiry_map[exp]["et_symbols"][sym]
        entry["total_dollar_vol"] += dv
        entry["trades"] += 1
        if otype in ("CALL", "C"):
            entry["calls"] += 1
        elif otype in ("PUT", "P"):
            entry["puts"] += 1
        cvr = r["call_volume_ratio"] or 0
        if cvr > entry["max_cvr"]:
            entry["max_cvr"] = cvr
        expiry_map[exp]["et_total_dollar_vol"] += dv

    # Build sorted output
    calendar = []
    for exp_date in sorted(expiry_map.keys()):
        bucket = expiry_map[exp_date]
        # Merge symbols from both sources
        all_syms = set(bucket["uw_symbols"].keys()) | set(bucket["et_symbols"].keys())

        # Sort by total premium + dollar vol
        sym_list = []
        for sym in all_syms:
            uw = bucket["uw_symbols"].get(sym)
            et = bucket["et_symbols"].get(sym)
            total_value = (uw["total_premium"] if uw else 0) + (et["total_dollar_vol"] if et else 0)
            sym_list.append({
                "symbol": sym,
                "uw": uw,
                "et": et,
                "total_value": total_value,
                "has_uw": uw is not None,
                "has_et": et is not None,
            })
        sym_list.sort(key=lambda x: x["total_value"], reverse=True)

        # Compute days until expiry
        try:
            dte = (datetime.strptime(exp_date, "%Y-%m-%d").date() - date.today()).days
        except (ValueError, TypeError):
            dte = 0

        calendar.append({
            "expiry": exp_date,
            "dte": dte,
            "symbol_count": len(sym_list),
            "uw_total_premium": round(bucket["uw_total_premium"], 0),
            "et_total_dollar_vol": round(bucket["et_total_dollar_vol"], 0),
            "symbols": sym_list[:20],  # Top 20 per date
            "overflow": max(0, len(sym_list) - 20),
        })

    return {"today": today, "expiry_count": len(calendar), "calendar": calendar}


@app.get("/whale-tape")
async def whale_tape(
    min_premium: Optional[int] = None,
    limit: int = 100,
    upload_date: Optional[str] = None,
):
    """Recent whale trades from Unusual Whales — tape-style feed."""
    date_val = validate_upload_date(upload_date)
    conn = get_db()

    # Get recent whale trades, optionally filtered by premium
    params = []
    where_clauses = ["upload_date = ?"]
    params.append(date_val)

    if min_premium:
        where_clauses.append("premium >= ?")
        params.append(min_premium)

    where_str = " AND ".join(where_clauses)
    rows = conn.execute(f"""
        SELECT symbol, trade_time, option_type, strike, expiry, premium, volume,
               bearish_or_bullish, dte, side, delta, tags, upload_date
        FROM unusual_whales
        WHERE {where_str}
        ORDER BY premium DESC
        LIMIT ?
    """, params + [limit]).fetchall()

    trades = []
    total_premium = 0
    call_count = 0
    put_count = 0

    for r in rows:
        prem = r["premium"] or 0
        total_premium += prem
        otype = (r["option_type"] or "").upper()
        if otype in ("CALL", "C"):
            call_count += 1
        elif otype in ("PUT", "P"):
            put_count += 1

        # Determine side from bearish_or_bullish if side column is empty
        side_val = r["side"] or ""
        if not side_val:
            bias = (r["bearish_or_bullish"] or "").upper()
            if bias == "BULLISH":
                side_val = "ASK"
            elif bias == "BEARISH":
                side_val = "BID"

        trades.append({
            "symbol": r["symbol"],
            "time": r["trade_time"] or "--",
            "type": otype[0] if otype else "--",
            "option_type": otype.lower() if otype else "--",
            "strike": r["strike"],
            "expiry": r["expiry"],
            "premium": prem,
            "volume": r["volume"],
            "side": side_val or "--",
            "dte": r["dte"],
            "delta": r["delta"],
            "direction": r["bearish_or_bullish"],
            "tags": r["tags"],
        })

    conn.close()
    return {
        "date": date_val,
        "trades": trades,
        "summary": {
            "total_trades": len(trades),
            "total_premium": round(total_premium, 0),
            "call_count": call_count,
            "put_count": put_count,
        },
    }


@app.get("/calendar", response_class=HTMLResponse)
async def serve_calendar():
    path = os.path.join(FRONTEND_DIR, "calendar.html")
    if os.path.exists(path):
        return FileResponse(path, media_type="text/html")
    raise HTTPException(404, "calendar.html not found")


@app.get("/symbol", response_class=HTMLResponse)
async def serve_symbol():
    path = os.path.join(FRONTEND_DIR, "symbol.html")
    if os.path.exists(path):
        return FileResponse(path, media_type="text/html")
    raise HTTPException(404, "symbol.html not found")


@app.get("/etrade", response_class=HTMLResponse)
async def serve_etrade():
    path = os.path.join(FRONTEND_DIR, "etrade.html")
    if os.path.exists(path):
        return FileResponse(path, media_type="text/html")
    raise HTTPException(404, "etrade.html not found")


# ============================================================
# Flow Analysis
# ============================================================

def _detect_anomaly_flags(today_row, yesterday_row):
    """Compare two rows and detect anomaly flags using FLOW_ANOMALY_THRESHOLDS."""
    flags = []
    t, y = today_row, yesterday_row
    if not t or not y:
        return flags

    pi_t = _v(t, "premium_imbalance", 0)
    pi_y = _v(y, "premium_imbalance", 0)

    # PI_FLIP: sign changed
    if pi_t * pi_y < 0:
        flags.append("PI_FLIP")

    # PREM_SURGE: net premium changed by threshold
    net_t = _v(t, "mc_call_premium", 0) - _v(t, "mc_put_premium", 0)
    net_y = _v(y, "mc_call_premium", 0) - _v(y, "mc_put_premium", 0)
    if abs(net_t - net_y) >= FLOW_ANOMALY_THRESHOLDS["PREM_SURGE"]["min_change"]:
        flags.append("PREM_SURGE")

    # DELTA_SPIKE: delta conviction change
    dc_t = _v(t, "delta_conviction", 0)
    dc_y = _v(y, "delta_conviction", 0)
    if abs(dc_t - dc_y) >= FLOW_ANOMALY_THRESHOLDS["DELTA_SPIKE"]["min_change"]:
        flags.append("DELTA_SPIKE")

    # VOL_EXPLOSION: volume went from low to high
    vol_t = _v(t, "volume_spike", 0)
    vol_y = _v(y, "volume_spike", 0)
    th = FLOW_ANOMALY_THRESHOLDS["VOL_EXPLOSION"]
    if vol_y <= th["prev_max"] and vol_t >= th["curr_min"]:
        flags.append("VOL_EXPLOSION")

    # WHALE_SURGE: whales appeared
    wh_t = _v(t, "uw_whale_count", 0)
    if wh_t >= FLOW_ANOMALY_THRESHOLDS["WHALE_SURGE"]["min_count"]:
        flags.append("WHALE_SURGE")

    # WHALE_EXIT: whales left
    wh_y = _v(y, "uw_whale_count", 0)
    if wh_y >= FLOW_ANOMALY_THRESHOLDS["WHALE_EXIT"]["min_prev"] and wh_t < wh_y * 0.5:
        flags.append("WHALE_EXIT")

    # SENTIMENT_FLIP: bullish pct crossed thresholds
    bp_t = _v(t, "uw_bullish_pct", 50)
    bp_y = _v(y, "uw_bullish_pct", 50)
    th_s = FLOW_ANOMALY_THRESHOLDS["SENTIMENT_FLIP"]
    if (bp_y <= th_s["lower"] and bp_t >= th_s["upper"]) or (bp_y >= th_s["upper"] and bp_t <= th_s["lower"]):
        flags.append("SENTIMENT_FLIP")

    # SCORE_JUMP: combined score jump
    sc_t = _v(t, "combined_score", 0)
    sc_y = _v(y, "combined_score", 0)
    if abs(sc_t - sc_y) >= FLOW_ANOMALY_THRESHOLDS["SCORE_JUMP"]["min_change"]:
        flags.append("SCORE_JUMP")

    return flags


def _compute_multi_tf(conn, symbol, upload_date, windows_dict):
    """Compute multi-timeframe comparisons for a symbol."""
    max_days = max(windows_dict.values()) + 1
    rows = conn.execute("""
        SELECT * FROM combined_daily
        WHERE symbol = ? AND upload_date <= ?
        ORDER BY upload_date DESC LIMIT ?
    """, (symbol, upload_date, max_days)).fetchall()

    if not rows:
        return {}

    today = rows[0]
    result = {}
    for label, n_days in windows_dict.items():
        if len(rows) > n_days:
            past = rows[n_days]
            result[label] = {
                "pi": {"now": _v(today, "premium_imbalance", 0), "then": _v(past, "premium_imbalance", 0)},
                "dc": {"now": _v(today, "delta_conviction", 0), "then": _v(past, "delta_conviction", 0)},
                "score": {"now": _v(today, "combined_score", 0), "then": _v(past, "combined_score", 0)},
                "volume": {"now": _v(today, "volume_spike", 0), "then": _v(past, "volume_spike", 0)},
                "price": {"now": _v(today, "price", 0), "then": _v(past, "price", 0)},
                "net_prem": {
                    "now": _v(today, "mc_call_premium", 0) - _v(today, "mc_put_premium", 0),
                    "then": _v(past, "mc_call_premium", 0) - _v(past, "mc_put_premium", 0),
                },
            }
        else:
            result[label] = None
    return result


def _row_summary(row):
    """Extract a summary dict from a combined_daily row."""
    return {
        "pi": _v(row, "premium_imbalance", 0),
        "dc": _v(row, "delta_conviction", 0),
        "score": _v(row, "combined_score", 0),
        "whales": _v(row, "uw_whale_count", 0),
        "bull_pct": _v(row, "uw_bullish_pct", 0),
        "vol": _v(row, "volume_spike", 0),
        "net_prem": _v(row, "mc_call_premium", 0) - _v(row, "mc_put_premium", 0),
    }


@app.get("/api/flow/whatsnew")
async def flow_whatsnew(upload_date: Optional[str] = None):
    """Symbols with meaningful changes from yesterday."""
    date_val = validate_upload_date(upload_date)
    conn = get_db()

    rows = conn.execute("""
        SELECT * FROM combined_daily
        WHERE upload_date = ? AND price > 0 AND price < ?
    """, (date_val, PRICE_CAP)).fetchall()

    results = []
    for r in rows:
        sym = r["symbol"]
        if sym in EXCLUDED_SYMBOLS:
            continue
        yesterday = get_yesterday_data(conn, sym, date_val)
        if not yesterday:
            continue
        flags = _detect_anomaly_flags(r, yesterday)
        if flags:
            results.append({
                "symbol": sym,
                "price": _v(r, "price", 0),
                "pct_change": _v(r, "pct_change", 0),
                "flags": flags,
                "flag_count": len(flags),
                "today": _row_summary(r),
                "yesterday": _row_summary(yesterday),
            })

    # Sort: PI_FLIP first, then by flag_count DESC
    results.sort(key=lambda x: (0 if "PI_FLIP" in x["flags"] else 1, -x["flag_count"]))
    conn.close()
    return {"date": date_val, "count": len(results), "items": results}


@app.get("/api/flow/deep/{symbol}")
async def flow_deep(symbol: str, upload_date: Optional[str] = None):
    """Deep flow view for a single symbol — multi-TF, whale trades, anomalies, history."""
    symbol = symbol.upper()
    date_val = validate_upload_date(upload_date)
    conn = get_db()

    # Multi-TF grids
    tf_data = _compute_multi_tf(conn, symbol, date_val, FLOW_DEEP_TF)

    # Whale trades
    uw_rows = conn.execute("""
        SELECT * FROM unusual_whales
        WHERE symbol = ? AND upload_date = ?
    """, (symbol, date_val)).fetchall()
    whale_trades = []
    for w in uw_rows:
        side_raw = _v(w, "bearish_or_bullish", "-")
        whale_trades.append({
            "side": side_raw.lower() if isinstance(side_raw, str) else "-",
            "strike": _v(w, "strike", ""),
            "type": _v(w, "option_type", ""),
            "expiry": _v(w, "expiry", ""),
            "dte": _v(w, "dte", 0),
            "premium": _v(w, "premium", 0),
            "volume": _v(w, "volume", 0),
        })

    # E*Trade strikes
    et_rows = conn.execute("""
        SELECT * FROM etrade
        WHERE symbol = ? AND upload_date = ?
    """, (symbol, date_val)).fetchall()
    et_strikes = []
    for e in et_rows:
        et_strikes.append({
            "strike": _v(e, "strike", ""),
            "type": _v(e, "option_type", ""),
            "expiry": _v(e, "expiry", ""),
            "bid": _v(e, "bid", 0),
            "ask": _v(e, "ask", 0),
            "volume": _v(e, "option_volume", 0),
            "dollar_volume": _v(e, "option_dollar_volume", 0),
        })

    # Recent anomalies (last 15 days)
    history_rows = conn.execute("""
        SELECT * FROM combined_daily
        WHERE symbol = ? AND upload_date <= ?
        ORDER BY upload_date DESC LIMIT 16
    """, (symbol, date_val)).fetchall()
    recent_anomalies = []
    for i in range(len(history_rows) - 1):
        flags = _detect_anomaly_flags(history_rows[i], history_rows[i + 1])
        if flags:
            recent_anomalies.append({
                "date": history_rows[i]["upload_date"],
                "flags": flags,
            })

    # 30-day raw history
    raw_history = conn.execute("""
        SELECT * FROM combined_daily
        WHERE symbol = ? AND upload_date <= ?
        ORDER BY upload_date DESC LIMIT 30
    """, (symbol, date_val)).fetchall()
    history = [row_to_dict(r) for r in raw_history]

    conn.close()
    return {
        "symbol": symbol,
        "date": date_val,
        "timeframes": tf_data,
        "whale_trades": whale_trades,
        "et_strikes": et_strikes,
        "recent_anomalies": recent_anomalies,
        "history": history,
    }


@app.get("/api/flow/anomalies")
async def flow_anomalies(upload_date: Optional[str] = None):
    """All anomalies with severity classification."""
    date_val = validate_upload_date(upload_date)
    conn = get_db()

    rows = conn.execute("""
        SELECT * FROM combined_daily
        WHERE upload_date = ? AND price > 0 AND price < ?
    """, (date_val, PRICE_CAP)).fetchall()

    results = []
    for r in rows:
        sym = r["symbol"]
        if sym in EXCLUDED_SYMBOLS:
            continue
        yesterday = get_yesterday_data(conn, sym, date_val)
        if not yesterday:
            continue
        flags = _detect_anomaly_flags(r, yesterday)
        if flags:
            severity = "HIGH" if (len(flags) >= 3 or ("PI_FLIP" in flags and len(flags) >= 2)) else "MED"
            results.append({
                "symbol": sym,
                "price": _v(r, "price", 0),
                "pct_change": _v(r, "pct_change", 0),
                "flags": flags,
                "flag_count": len(flags),
                "severity": severity,
                "pi": _v(r, "premium_imbalance", 0),
                "dc": _v(r, "delta_conviction", 0),
                "score": _v(r, "combined_score", 0),
                "whales": _v(r, "uw_whale_count", 0),
                "volume": _v(r, "volume_spike", 0),
            })

    results.sort(key=lambda x: (0 if x["severity"] == "HIGH" else 1, -x["flag_count"]))
    conn.close()
    return {"date": date_val, "count": len(results), "items": results}


@app.get("/api/flow/all")
async def flow_all(upload_date: Optional[str] = None):
    """All stocks with full data, signals, and multi-TF directions."""
    date_val = validate_upload_date(upload_date)
    conn = get_db()

    rows = conn.execute("""
        SELECT * FROM combined_daily
        WHERE upload_date = ? AND price > 0 AND price < ?
        ORDER BY combined_score DESC
    """, (date_val, PRICE_CAP)).fetchall()

    regime = compute_regime(rows)
    results = []
    for r in rows:
        sym = r["symbol"]
        if sym in EXCLUDED_SYMBOLS:
            continue
        d = row_to_dict(r)

        # Enrich with signals
        enriched = enrich_row(conn, r, regime)
        if enriched:
            d["signals"] = enriched.get("signals", [])
            d["is_bomb"] = enriched.get("is_bomb", False)
            d["jackpot_pattern"] = enriched.get("jackpot_pattern")
            d["long_edge"] = enriched.get("long_edge", 0)
            d["bearish_warnings"] = enriched.get("bearish_warnings", [])

        # Multi-TF directions
        tf_data = _compute_multi_tf(conn, sym, date_val, FLOW_ALL_TF)
        directions = {}
        for tf_label, tf_vals in tf_data.items():
            if tf_vals is None:
                directions[tf_label] = "-"
                continue
            pi_now = tf_vals["pi"]["now"]
            pi_then = tf_vals["pi"]["then"]
            pi_rising = pi_now > pi_then
            if pi_now > 0.2 and pi_rising:
                directions[tf_label] = "L!"
            elif pi_now > 0.2:
                directions[tf_label] = "L"
            elif pi_now > 0.05:
                directions[tf_label] = "l"
            elif pi_now < -0.2 and not pi_rising:
                directions[tf_label] = "S!"
            elif pi_now < -0.2:
                directions[tf_label] = "S"
            elif pi_now < -0.05:
                directions[tf_label] = "s"
            else:
                directions[tf_label] = "-"
        d["directions"] = directions

        # Whale summary
        d["whale_count"] = _v(r, "uw_whale_count", 0)
        d["bull_pct"] = _v(r, "uw_bullish_pct", 0)
        d["whale_dte"] = _v(r, "uw_avg_dte", 0)
        d["whale_prem"] = _v(r, "uw_total_premium", 0)

        # ET summary
        d["et_vol_ratio"] = _v(r, "et_max_call_vol_ratio", 0)

        # Anomaly flags
        yesterday = get_yesterday_data(conn, sym, date_val)
        d["flags"] = _detect_anomaly_flags(r, yesterday) if yesterday else []

        results.append(d)

    conn.close()
    return {"date": date_val, "regime": regime, "count": len(results), "items": results}


@app.get("/api/flow/leaderboard")
async def flow_leaderboard(period: str = "1W"):
    """Comprehensive leaderboard: every metric, every time period."""
    from datetime import datetime, timedelta
    conn = get_db()
    latest = conn.execute("SELECT MAX(upload_date) as d FROM combined_daily").fetchone()["d"]
    if not latest:
        conn.close()
        return {"latest_date": None, "items": []}

    today = datetime.strptime(latest, "%Y-%m-%d")
    period_map = {
        "1W": (today - timedelta(days=7)).strftime("%Y-%m-%d"),
        "2W": (today - timedelta(days=14)).strftime("%Y-%m-%d"),
        "1M": (today - timedelta(days=30)).strftime("%Y-%m-%d"),
        "YTD": f"{today.year}-01-01",
        "ALL": "2000-01-01",
    }
    start_date = period_map.get(period, period_map["1W"])
    excl = ",".join(f"'{s}'" for s in EXCLUDED_SYMBOLS) if EXCLUDED_SYMBOLS else "'__NONE__'"

    rows = conn.execute(f"""
        SELECT symbol,
               COUNT(*) as days,
               -- Price performance
               MIN(upload_date) as first_date,
               MAX(upload_date) as last_date,
               -- Net premium
               SUM(COALESCE(mc_call_premium,0) - COALESCE(mc_put_premium,0)) as net_premium,
               ROUND(AVG(COALESCE(mc_call_premium,0) - COALESCE(mc_put_premium,0)),0) as avg_net_premium,
               -- Call premium
               SUM(COALESCE(mc_call_premium,0)) as total_call_premium,
               -- Put premium
               SUM(COALESCE(mc_put_premium,0)) as total_put_premium,
               -- Net delta
               SUM(COALESCE(mc_call_delta,0) - COALESCE(mc_put_delta,0)) as net_delta,
               ROUND(AVG(COALESCE(mc_call_delta,0) - COALESCE(mc_put_delta,0)),0) as avg_net_delta,
               -- Total call delta / put delta
               SUM(COALESCE(mc_call_delta,0)) as total_call_delta,
               SUM(COALESCE(mc_put_delta,0)) as total_put_delta,
               -- Gamma
               SUM(COALESCE(mc_call_gamma,0)) as total_call_gamma,
               SUM(COALESCE(mc_put_gamma,0)) as total_put_gamma,
               SUM(COALESCE(mc_call_gamma,0) - COALESCE(mc_put_gamma,0)) as net_gamma,
               -- Volume
               SUM(COALESCE(mc_volume,0)) as total_volume,
               ROUND(AVG(COALESCE(volume_spike,0)),2) as avg_vol_spike,
               -- Scores
               ROUND(AVG(COALESCE(combined_score,0)),1) as avg_score,
               ROUND(AVG(COALESCE(premium_imbalance,0)),3) as avg_pi,
               ROUND(AVG(COALESCE(delta_conviction,0)),3) as avg_dc,
               -- Whales
               SUM(COALESCE(uw_whale_count,0)) as total_whales,
               SUM(COALESCE(uw_total_premium,0)) as total_whale_premium,
               ROUND(AVG(COALESCE(uw_bullish_pct,0)),1) as avg_bull_pct,
               -- ET
               SUM(COALESCE(et_total_dollar_volume,0)) as total_et_dollar_vol,
               ROUND(AVG(COALESCE(et_max_call_vol_ratio,0)),2) as avg_et_call_ratio,
               -- Smart money
               ROUND(AVG(COALESCE(smart_money_flow,0)),2) as avg_smart_money,
               -- Sigma2
               ROUND(AVG(COALESCE(sigma2_pct_change,0)),2) as avg_sigma2
        FROM combined_daily
        WHERE upload_date >= ? AND price > 0 AND price < ?
          AND symbol NOT IN ({excl})
        GROUP BY symbol
        HAVING days >= 1
        ORDER BY net_premium DESC
    """, (start_date, PRICE_CAP)).fetchall()

    # Get first and last price for each symbol to compute price return
    items = []
    for r in rows:
        sym = r["symbol"]
        first_row = conn.execute(
            "SELECT price FROM combined_daily WHERE symbol=? AND upload_date>=? AND price>0 ORDER BY upload_date ASC LIMIT 1",
            (sym, start_date)).fetchone()
        last_row = conn.execute(
            "SELECT price FROM combined_daily WHERE symbol=? AND upload_date>=? AND price>0 ORDER BY upload_date DESC LIMIT 1",
            (sym, start_date)).fetchone()
        price_start = first_row["price"] if first_row else 0
        price_end = last_row["price"] if last_row else 0
        price_return = ((price_end - price_start) / price_start * 100) if price_start > 0 else 0

        items.append({
            "symbol": sym,
            "days": r["days"],
            "price_start": round(price_start, 2),
            "price_end": round(price_end, 2),
            "price_return": round(price_return, 2),
            "net_premium": r["net_premium"] or 0,
            "avg_net_premium": r["avg_net_premium"] or 0,
            "total_call_premium": r["total_call_premium"] or 0,
            "total_put_premium": r["total_put_premium"] or 0,
            "net_delta": r["net_delta"] or 0,
            "avg_net_delta": r["avg_net_delta"] or 0,
            "total_call_delta": r["total_call_delta"] or 0,
            "total_put_delta": r["total_put_delta"] or 0,
            "net_gamma": r["net_gamma"] or 0,
            "total_call_gamma": r["total_call_gamma"] or 0,
            "total_put_gamma": r["total_put_gamma"] or 0,
            "total_volume": r["total_volume"] or 0,
            "avg_vol_spike": r["avg_vol_spike"] or 0,
            "avg_score": r["avg_score"] or 0,
            "avg_pi": r["avg_pi"] or 0,
            "avg_dc": r["avg_dc"] or 0,
            "total_whales": r["total_whales"] or 0,
            "total_whale_premium": r["total_whale_premium"] or 0,
            "avg_bull_pct": r["avg_bull_pct"] or 0,
            "total_et_dollar_vol": r["total_et_dollar_vol"] or 0,
            "avg_et_call_ratio": r["avg_et_call_ratio"] or 0,
            "avg_smart_money": r["avg_smart_money"] or 0,
            "avg_sigma2": r["avg_sigma2"] or 0,
        })

    # Sort by net_premium descending as default, client does re-sorting
    items.sort(key=lambda x: x.get("net_premium", 0) or 0, reverse=True)

    conn.close()
    return {"latest_date": latest, "period": period, "start_date": start_date, "count": len(items), "items": items}


@app.get("/flow", response_class=HTMLResponse)
async def serve_flow():
    path = os.path.join(FRONTEND_DIR, "flow.html")
    if os.path.exists(path):
        return FileResponse(path, media_type="text/html")
    raise HTTPException(404, "flow.html not found")


# ============================================================
# Health
# ============================================================

@app.get("/health")
async def health():
    conn = get_db()
    cd_count = conn.execute("SELECT COUNT(*) as n FROM combined_daily").fetchone()["n"]
    mc_count = conn.execute("SELECT COUNT(*) as n FROM market_cap").fetchone()["n"]
    uw_count = conn.execute("SELECT COUNT(*) as n FROM unusual_whales").fetchone()["n"]
    et_count = conn.execute("SELECT COUNT(*) as n FROM etrade").fetchone()["n"]
    dates = conn.execute("""
        SELECT DISTINCT upload_date FROM combined_daily
        ORDER BY upload_date DESC LIMIT 5
    """).fetchall()
    recent = [d["upload_date"] for d in dates]

    # Per-date breakdown for recent dates
    date_breakdown = []
    for dt in recent:
        cd = conn.execute("SELECT COUNT(*) as n FROM combined_daily WHERE upload_date = ?", (dt,)).fetchone()["n"]
        mc = conn.execute("SELECT COUNT(*) as n FROM market_cap WHERE upload_date = ?", (dt,)).fetchone()["n"]
        uw = conn.execute("SELECT COUNT(*) as n FROM unusual_whales WHERE upload_date = ?", (dt,)).fetchone()["n"]
        et = conn.execute("SELECT COUNT(*) as n FROM etrade WHERE upload_date = ?", (dt,)).fetchone()["n"]
        date_breakdown.append({"date": dt, "combined": cd, "mc": mc, "uw": uw, "et": et})

    # Distinct date counts
    mc_dates = conn.execute("SELECT COUNT(DISTINCT upload_date) as n FROM market_cap").fetchone()["n"]
    uw_dates = conn.execute("SELECT COUNT(DISTINCT upload_date) as n FROM unusual_whales").fetchone()["n"]
    et_dates = conn.execute("SELECT COUNT(DISTINCT upload_date) as n FROM etrade").fetchone()["n"]
    cd_dates = conn.execute("SELECT COUNT(DISTINCT upload_date) as n FROM combined_daily").fetchone()["n"]

    conn.close()
    return {
        "status": "ok",
        "db": DB_PATH,
        "combined_daily": cd_count,
        "market_cap": mc_count,
        "unusual_whales": uw_count,
        "etrade": et_count,
        "recent_dates": recent,
        "date_breakdown": date_breakdown,
        "days": {"combined": cd_dates, "mc": mc_dates, "uw": uw_dates, "et": et_dates},
    }
