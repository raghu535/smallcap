# Small-Cap Trading Platform — Claude Agent Guide

> **Port:** 9180 | **Backend:** `backend/app.py` (~2,250 lines) | **DB:** `backend/small-caps.db` (SQLite)
> **Start:** `cd backend && uvicorn app:app --host 0.0.0.0 --port 9180 --reload`
> **Price Cap:** $30 (only stocks under $30)

## REAL MONEY IS AT STAKE

This system feeds trade candidates to the Command Center and the orchestrator. Direction bugs here propagate downstream.

---

## Architecture

```
backend/
  app.py        — FastAPI routes, enrichment, API endpoints
  signals.py    — Signal detection engine (Tier 1-4, bombs, jackpots, regime)
  metrics.py    — Raw metric computation, scoring, classification
  config.py     — ALL thresholds and configuration constants
  database.py   — DB init and connection helper
frontend/
  *.html        — UI pages (trades, simulations, daytrades)
```

**Key design:** Thresholds live in `config.py`, detection logic in `signals.py`, scoring in `metrics.py`, routes in `app.py`. If you change a threshold, change it in `config.py` ONLY.

---

## CRITICAL: Direction Logic

### 1. Premium Imbalance (PI) Direction
- `PI > 0` = call premium > put premium = **BULLISH / LONG**
- `PI < 0` = put premium > call premium = **BEARISH / SHORT**
- Same convention as Options Flow PRO — NEVER invert

### 2. Regime From Breadth
Breadth = % of stocks where `mc_call_premium - mc_put_premium > 0` (net call premium positive).

```python
# config.py REGIME_THRESHOLDS
EXTREME_OVERSOLD: breadth ≤ 20  → long_wt=1.2, short_wt=0.0
OVERSOLD:         breadth ≤ 30  → long_wt=1.0, short_wt=0.3
NEUTRAL:          breadth ≤ 55  → long_wt=0.7, short_wt=0.7
OVERBOUGHT:       breadth ≤ 100 → long_wt=0.3, short_wt=1.0
```

**Note:** There is NO `EXTREME_OVERBOUGHT` threshold in config — anything above 55% breadth is OVERBOUGHT. The thresholds iterate in order and break on first match.

### 3. Day Trade Signal (`get_daytrade_signal()` in signals.py)
Long-only signals:
- `AVOID`: PI < -0.5 AND dc < 0.3, OR 2+ bearish warnings, OR PI < -0.3 AND vol ≥ 1.5
- `STRONG_CALL`: PI > 0.5 AND dc > 0.5 AND no warnings
- `CALL`: PI > 0.2 AND dc > 0.3
- `NEUTRAL`: everything else

**This is LONG-ONLY. There are no PUT/SHORT day trade signals.** The system does not generate short day trades for small caps.

### 4. Long Edge Score (`compute_long_edge()` in signals.py)
Weighted score combining: signal count, PI, delta conviction, volume dryness, whale presence, trend signals. Higher = better long entry.

### 5. Bomb Detection (`detect_bomb()` in signals.py)
A "bomb" is a volume spike with strong directional flow:
- Volume ≥ 2.0 AND PI ≥ 0.7 → bomb
- Score ≥ 60 AND PI ≥ 0.8 → bomb
- Volume ≥ 3.0 (extreme volume alone) → bomb
- Max 3 whales (more whales = already known, not a bomb)

### 6. Jackpot Patterns (`detect_jackpot_patterns()` in signals.py)
```
MOONSHOT:      PI ≥ 0.95, DC ≥ 0.92, 0 whales → 100% WR
NEAR_MOONSHOT: PI ≥ 0.95, DC ≥ 0.92, ≤2 whales → 89% WR
BREWING_MOON:  PI ≥ 0.85, DC ≥ 0.90, score 10-40 → 100% WR
```
All jackpot patterns are BULLISH/LONG by definition.

---

## Signal System

### Tier 1 Signals (Primary — highest edge)
All defined in `config.py TIER1_SIGNALS`:
- VOLUME_COLLAPSE: vol_today/vol_yesterday < 0.3 → +17.73% 5D
- LOW_VOI: UW volume/open_interest < 0.3 → +17.64% 5D
- DC_FALLING_3D: Delta conviction falling 3 days → +15.70% 5D
- REVERSAL: Volume dried + high DC + low score → +12.28% 5D
- IGNORED: Low MC + low UW scores → contrarian
- VOLUME_DRIED: Volume < 0.3 + DC > 0.5 → +9.3% 5D
- GAMMA_SQUEEZE: High call gamma + low score → +6.7% 5D
- WHALE_CONTRARIAN: Whale bullish but DC < 0.3 → +8.2% 5D

### Anti-Signals (Bearish Warnings)
- HIGH_SCORE_OVERBOUGHT: Score > 85 → mean reversion risk
- EXHAUSTION_VOLUME: Score > 70 + volume > 2.0 → overextended
- PURE_WHALE_EXIT: Whales present but PI < -0.3 → smart money leaving

### Bearish Warnings
- HIGH_PUT_PREMIUM: Put premium > call premium * 2
- SCORE_SPIKE: Score jumped 20+ in one day
- WHALE_EXIT: Whale count dropped while PI negative

---

## Crash-Prone Areas

### `_v()` Helper
The `_v(row, key, default)` function handles None and NaN safely. USE IT for all row access. Do NOT use `row["field"]` directly — it can raise KeyError on missing columns or return None that breaks math.

### Missing Yesterday Data
`get_yesterday_data(conn, sym, date)` can return None. Several signal detectors (VOLUME_COLLAPSE, VOLUME_FAKEOUT) need yesterday's data. They correctly guard with `if yesterday:` checks — maintain this pattern.

### Division by Zero
- `breadth = (bullish / len(rows) * 100) if rows else 0` — guarded
- Volume ratio computations guard with `if vol_yest > 0`
- But always check when adding new ratio computations

### Empty Upload Dates
If no data has been imported for today, the system falls back to the latest `upload_date` in DB. This means signals can be stale — the UI should show the data date.

---

## API Endpoints

| Endpoint | Returns | Key Logic |
|----------|---------|-----------|
| `GET /api/scan` | All signals + scores for latest date | Full enrichment pipeline |
| `GET /api/regime` | Market regime + breadth + divergence | `compute_regime()` |
| `GET /day-trades` | Day trade candidates with targets/stops | Long-only CALL signals |
| `GET /swing-trades` | Swing setups by time bucket | Grouped by hold period |
| `GET /api/symbol/{sym}` | Full symbol detail + history | 15-day trend analysis |
| `GET /health` | System health + data freshness | |

---

## Data Sources
- **MarketChameleon (MC):** Call/put premium, gamma, volume, delta
- **Unusual Whales (UW):** Whale trades, bullish/bearish counts, premium
- **ETrade (ET):** Option volume, relative volume ratios
- Combined into `combined_daily` table per symbol per day

## Key Tables
- `combined_daily` — one row per symbol per upload_date (main table)
- `uw_trades` — individual unusual whale trades
- `morning_flow` — intraday snapshots for day trading

---

## Do NOT
- Add SHORT signals to day trades (system is long-only for small caps)
- Change thresholds in `signals.py` or `app.py` — they belong in `config.py`
- Forget to use `_v()` for safe row access
- Assume data is fresh — always check upload_date
- Invert PI direction (PI > 0 = bullish, always)
- Treat high `combined_score` as bullish (high score = extended/exhausted)
