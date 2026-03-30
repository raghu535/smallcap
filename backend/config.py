"""Small-Cap Trading Platform - Configuration
All thresholds derived from 8+ analysis scripts across 729 small-cap records.
"""

PRICE_CAP = 30

# Symbols to exclude — indices, ETNs, and non-tradeable tickers
EXCLUDED_SYMBOLS = {
    "VIX", "VXX", "UVXY", "SVXY", "VIXY",   # Volatility products
    "SPY", "QQQ", "IWM", "DIA",               # Major ETFs
    "SOXS", "SOXL", "TQQQ", "SQQQ",          # Leveraged ETFs
    "TSLL", "NVDL",                             # Single-stock leveraged
}

# --- Multi-Day Trend Windows ---
TREND_WINDOWS = [3, 5, 15]  # days

TREND_SIGNALS = {
    "STEALTH_BUILD": {"edge": "+12.3%", "desc": "DC rising + vol falling over 5d"},
    "VOLUME_DRY_5D": {"edge": "+11.3%", "desc": "Volume below 0.5x for 5+ days"},
    "WHALE_BUILDUP": {"edge": "+8.2%", "desc": "Whale count increasing over 3d"},
    "SCORE_COOLING": {"edge": "+7.1%", "desc": "Score falling from 50+ to <30 over 5d"},
    "FLOW_FLIP": {"edge": "+7.2%", "desc": "PI flipped from negative to positive in 3d"},
    "PRICE_DIVERGENCE": {"edge": "+10.9%", "desc": "Price down but DC/PI rising over 5d"},
}

TREND_ANTI_SIGNALS = {
    "SCORE_SURGE": {"return": -4.07, "desc": "Score rose 20+ in 3d"},
    "VOLUME_SURGE_3D": {"return": -10.0, "desc": "Volume 3x+ for 3 consecutive days"},
    "DC_COLLAPSE": {"return": -6.8, "desc": "DC dropped from >0.5 to <0.2 in 5d"},
}

# --- TIER 1: Primary Signals (8 signals) ---
TIER1_SIGNALS = {
    "VOLUME_COLLAPSE": {
        "vol_ratio": 0.3,
        "edge_5d": 17.73, "win_5d": 64.5, "n": 63,
        "hold": "5D",
        "description": "Volume today / yesterday < 0.3",
    },
    "LOW_VOI": {
        "threshold": 0.3,
        "edge_5d": 17.64, "win_5d": 57.1, "n": 39,
        "hold": "5D",
        "description": "UW volume/open_interest < 0.3",
    },
    "DC_FALLING_3D": {
        "min_days": 3,
        "edge_5d": 15.70, "win_5d": 56.2, "n": 220,
        "hold": "5D",
        "description": "Delta conviction falling 3 consecutive days",
    },
    "REVERSAL": {
        "max_vol": 0.5, "min_dc": 0.4, "max_score": 30,
        "edge_5d": 12.28, "win_5d": 44.1, "n": 344,
        "hold": "5D",
        "description": "Volume dried + high DC + low score",
    },
    "IGNORED": {
        "max_mc": 10, "max_uw": 10,
        "edge_5d": 10.56, "win_5d": 41.2, "n": 364,
        "hold": "5D",
        "description": "Both MC and UW scores < 10",
    },
    "FIRST_WHALE": {
        "edge_5d": 7.26, "win_5d": 50.9, "n": 82,
        "hold": "5D",
        "description": "Whale today + no whale yesterday",
    },
    "SINGLE_BIG_BET": {
        "min_prem": 100000,
        "edge_5d": 7.28, "win_5d": 52.8, "n": 56,
        "hold": "1D",
        "description": "1 UW trade with premium > $100K",
    },
    "BALANCED_GAMMA": {
        "low": 0.5, "high": 0.7,
        "edge_5d": 25.88, "win_5d": 57.7, "n": 45,
        "hold": "5D",
        "description": "Call gamma 50-70% of total",
    },
}

# --- TIER 2: Context Tags ---
CONTEXT_TAGS = {
    "PRICE_SWEET_SPOT": {"range": (10, 20), "edge": "+7-8%"},
    "MONDAY_BONUS": {"day": 0, "edge": "+5.87%"},  # Monday = 0
    "MONDAY_WHALE": {"edge": "+17.07%"},
    "PATIENT_WHALE": {"dte_range": (31, 60), "edge": "+6.96%"},
    "PENNY": {"max_price": 5, "edge": "+36.93%"},
    "INST_OUTFLOW": {"sigma2_neg": True, "edge": "+7.16%"},
    "SCORE_SWEET_SPOT": {"range": (40, 50), "edge": "+3.6%, 57% win"},
    "ACCUMULATION_PLAY": {"play_type": "ACCUMULATION", "edge": "+7.99%"},
    "LONG_BUCKET": {"time_bucket": "LONG", "edge": "+12.11%"},
    "SINGLE_WHALE_BULL": {"whales": 1, "bullish": True, "edge": "+8.2%"},
    "WHALE_DISCOVERY": {"quiet_days": 1, "edge": "+12.55%"},
    "NEAR_WHALE": {"whales": 0, "min_pi": 0.5, "edge": "+7.24%"},
    "BEAR_BULL_FLIP": {"edge": "+7.22%"},
    "FAKEOUT": {"edge": "+14.84% 1D"},
    "BREADTH_DIV": {"edge": "+10.89%"},
}

# --- TIER 3: Anti-Signals (warnings) ---
ANTI_SIGNALS = {
    "OVERSOLD_TRAP": {"regime": "EXTREME_OVERSOLD", "return": -8.29, "n": 138},
    "HIGH_SCORE": {"min_score": 60, "return": -8.21, "n": 65},
    "EXTREME_SCORE": {"min_score": 80, "return": -13.62, "n": 6},
    "VOLUME_EXPLOSION": {"min_vol": 3.0, "return": -10.01, "n": 27},
    "SHORT_DTE_WHALE": {"max_dte": 7, "return": -10.31, "n": 13},
    "PANIC_FLOW": {"min_vol": 1.5, "max_pi": -0.3, "return": -15.59, "n": 24},
    "WHALE_SWARM": {"whales": (2, 3), "return": 0.04, "n": 37},
    "SCORE_CHASING": {"score_rise": 20, "return": -4.07, "n": 92},
    "HEAVY_PUT_FLOW": {"max_net_prem": -200000, "return": -8.18, "n": 88},
    "MICRO_PRICE": {"range": (5, 10), "return": -5.09, "n": 119},
}

# --- TIER 4: Bearish Warnings (used as AVOID signals, not short trades) ---
BEARISH_WARNINGS = {
    "HIGH_SCORE_VOL": {"min_score": 70, "min_vol": 1.5, "avg_drop": -5.44, "n": 13},
    "BEAR_PI_DC": {"max_pi": -0.5, "max_dc": 0.3, "avg_drop": -6.78, "n": 77},
    "SHORT_DOMINANT": {"short_gt_long": True, "min_score": 40, "avg_drop": -4.90, "n": 51},
    "EXHAUSTION_VOL": {"min_score": 60, "min_vol": 1.5, "avg_drop": -7.90, "n": 26},
    "EXHAUSTION_PI": {"min_score": 60, "min_pi": 0.5, "avg_drop": -7.41, "n": 46},
}

# --- Edge Ranking Weights (LONG only) ---
LONG_EDGE_WEIGHTS = {
    "dc_falling": 0.30,
    "vol_collapse": 0.25,
    "delta_sum": 0.20,
    "sigma2": 0.15,
    "first_whale": 0.10,
}

DAYTRADE_WEIGHTS = {
    "pi_strength": 0.25,
    "vol_context": 0.25,
    "dc_falling": 0.20,
    "divergence": 0.15,
    "whale_fresh": 0.15,
}

# --- Price Bands ---
OPTIMAL_BANDS = {
    "best": (10, 20),
    "avoid": (5, 10),
    "volatile": (0, 5),
}

BEST_DAY = "Monday"

# --- Swing Trade Buckets ---
SWING_BUCKETS = {
    "SHORT": {"hold": "1-5D", "lookback": 5},
    "MEDIUM": {"hold": "2-8W", "lookback": 10},
    "LONG": {"hold": "3-12M", "lookback": 10},
}

# --- Market Regime Thresholds ---
REGIME_THRESHOLDS = {
    "EXTREME_OVERSOLD": {"max_breadth": 20, "long_wt": 1.2, "short_wt": 0.0},
    "OVERSOLD": {"max_breadth": 30, "long_wt": 1.0, "short_wt": 0.3},
    "NEUTRAL": {"max_breadth": 55, "long_wt": 0.7, "short_wt": 0.7},
    "OVERBOUGHT": {"max_breadth": 100, "long_wt": 0.3, "short_wt": 1.0},
}

# --- Big Winner Profile ---
BIG_WINNER_PROFILE = {
    "avg_score": 33.11,
    "avg_volume": 0.91,
    "avg_dc": 0.63,
    "avg_short_score": 4.65,
}

# --- Bomb Detection Thresholds ---
BOMB_THRESHOLDS = {
    "max_whales": 3,
    "vol_pi": {"min_vol": 2.0, "min_pi": 0.7},
    "score_pi": {"min_score": 60, "min_pi": 0.8},
    "extreme_vol": 3.0,
}

# --- Jackpot Patterns ---
JACKPOT_PATTERNS = {
    "MOONSHOT": {"min_pi": 0.95, "min_dc": 0.92, "max_whales": 0, "win_rate": 100, "hold": "5D"},
    "NEAR_MOONSHOT": {"min_pi": 0.95, "min_dc": 0.92, "max_whales": 2, "win_rate": 89, "hold": "5D"},
    "BREWING_MOON": {"min_pi": 0.85, "min_dc": 0.90, "min_score": 10, "max_score": 40, "win_rate": 100, "hold": "5D"},
}

# --- Small-Cap Sweet Spots ---
SMALL_CAP_SWEET_SPOTS = {
    "price_15_20": {"edge": 10.3, "win": 57, "hold": "10D"},
    "vol_dried": {"edge": 11.3, "win": 47, "hold": "5D"},
    "delta_03_05": {"edge": None, "win": 72, "hold": "1D"},
    "sigma2_neg": {"edge": 7.2, "hold": "1D"},
    "low_score_low_vol": {"edge": 9.3, "hold": "5D"},
}

# --- Intel Patterns ---
INTEL_PATTERNS = {
    "STEALTH_ACCUMULATION": {
        "description": "Price down + DC>0.4 + vol<0.5x",
        "edge": "+12.28% 5D", "source": "REVERSAL sim",
    },
    "VOLUME_FAKEOUT": {
        "description": "Hi->Lo vol transition",
        "edge": "+14.84% 1D", "source": "multiday sim",
    },
    "WHALE_DISCOVERY": {
        "description": "First whale after 1+ quiet days",
        "edge": "+12.55% 5D", "source": "multiday sim",
    },
    "MONDAY_SETUP": {
        "description": "Whale + Monday entry",
        "edge": "+17.07% 5D", "source": "divergence sim",
    },
    "GAMMA_BALANCE": {
        "description": "Call gamma 50-70% of total",
        "edge": "+25.88% 5D", "source": "gamma_deep sim",
    },
    "IGNORED_BREWING": {
        "description": "Both scores <10 + DC>0.5",
        "edge": "+10.56% 5D", "source": "divergence sim",
    },
}

# --- Flow Analysis Anomaly Thresholds ---
FLOW_ANOMALY_THRESHOLDS = {
    "PI_FLIP": {},
    "PREM_SURGE": {"min_change": 500_000},
    "DELTA_SPIKE": {"min_change": 0.2},
    "VOL_EXPLOSION": {"prev_max": 1.5, "curr_min": 2.5},
    "WHALE_SURGE": {"min_count": 5},
    "WHALE_EXIT": {"min_prev": 5},
    "SENTIMENT_FLIP": {"upper": 65, "lower": 35},
    "SCORE_JUMP": {"min_change": 25},
}

# --- Flow Multi-Timeframe Windows ---
FLOW_DEEP_TF = {"1D": 1, "3D": 3, "5D": 5, "1W": 5, "2W": 10, "1M": 21}
FLOW_ALL_TF = {"1D": 1, "3D": 3, "5D": 5, "10D": 10, "1M": 21, "3M": 63, "YTD": 252}
