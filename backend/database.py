"""Small-Cap Trading Platform - Database Schema
Subset of main options_pro.db schema, focused on small-cap data.
"""
import os
import sqlite3

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "small-caps.db")


def get_db():
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=30000")
    return conn


def init_db():
    conn = get_db()
    c = conn.cursor()

    c.execute("""
        CREATE TABLE IF NOT EXISTS combined_daily (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            upload_date TEXT NOT NULL,
            symbol TEXT NOT NULL,
            price REAL,
            pct_change REAL,

            mc_call_premium REAL,
            mc_put_premium REAL,
            mc_call_delta REAL,
            mc_put_delta REAL,
            mc_call_gamma REAL,
            mc_put_gamma REAL,
            mc_call_put_ratio REAL,
            mc_volume INTEGER,
            mc_avg_volume INTEGER,

            premium_imbalance REAL,
            delta_conviction REAL,
            smart_money_flow REAL,
            gamma_squeeze_score REAL,
            volume_spike REAL,

            uw_total_premium REAL,
            uw_whale_count INTEGER,
            uw_bullish_count INTEGER,
            uw_bearish_count INTEGER,
            uw_bullish_pct REAL,
            uw_avg_dte REAL,
            uw_largest_trade REAL,
            uw_top_strike TEXT,

            et_max_call_vol_ratio REAL,
            et_total_dollar_volume REAL,
            et_total_option_volume INTEGER,
            et_hot_strikes TEXT,

            mc_score REAL,
            uw_score REAL,
            et_score REAL,
            bonus_score REAL,
            combined_score REAL,

            mc_bullish INTEGER,
            uw_bullish INTEGER,
            et_bullish INTEGER,
            sources_agree INTEGER,

            signal TEXT,
            signal_strength TEXT,

            long_score REAL,
            short_score REAL,
            time_bucket TEXT,
            play_type TEXT,
            premium_significance REAL,
            ppd_ratio REAL,
            dpg_ratio REAL,

            sigma2_pct_change REAL,

            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(upload_date, symbol)
        )
    """)

    c.execute("CREATE INDEX IF NOT EXISTS idx_sc_cd_date ON combined_daily(upload_date)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_sc_cd_symbol ON combined_daily(upload_date, symbol)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_sc_cd_score ON combined_daily(combined_score DESC)")

    c.execute("""
        CREATE TABLE IF NOT EXISTS market_cap (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            upload_date TEXT NOT NULL,
            symbol TEXT NOT NULL,
            last_price REAL,
            pct_change_open REAL,
            call_premium REAL,
            put_premium REAL,
            call_delta REAL,
            put_delta REAL,
            call_put_ratio REAL,
            call_gamma REAL,
            put_gamma REAL,
            sigma2_pct_change REAL,
            volume INTEGER,
            avg_volume INTEGER,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(upload_date, symbol)
        )
    """)

    c.execute("CREATE INDEX IF NOT EXISTS idx_sc_mc_date ON market_cap(upload_date)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_sc_mc_symbol ON market_cap(upload_date, symbol)")

    c.execute("""
        CREATE TABLE IF NOT EXISTS unusual_whales (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            upload_date TEXT NOT NULL,
            trade_date TEXT,
            trade_time TEXT,
            symbol TEXT NOT NULL,
            side TEXT,
            strike REAL,
            option_type TEXT,
            expiry TEXT,
            dte INTEGER,
            premium REAL,
            volume INTEGER,
            open_interest INTEGER,
            iv REAL,
            delta REAL,
            gamma REAL,
            theta REAL,
            bearish_or_bullish TEXT,
            tags TEXT,
            bid_vol INTEGER,
            ask_vol INTEGER,
            theo REAL,
            is_new TEXT,
            price REAL,
            exchange TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    c.execute("CREATE INDEX IF NOT EXISTS idx_sc_uw_date ON unusual_whales(upload_date)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_sc_uw_symbol ON unusual_whales(upload_date, symbol)")

    c.execute("""
        CREATE TABLE IF NOT EXISTS etrade (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            upload_date TEXT NOT NULL,
            symbol TEXT NOT NULL,
            strike REAL,
            option_type TEXT,
            expiry TEXT,
            bid REAL,
            ask REAL,
            last REAL,
            call_volume_ratio REAL,
            option_volume INTEGER,
            avg_option_volume REAL,
            option_dollar_volume REAL,
            last_price REAL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    c.execute("CREATE INDEX IF NOT EXISTS idx_sc_et_date ON etrade(upload_date)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_sc_et_symbol ON etrade(upload_date, symbol)")

    # Morning flow for day trades
    c.execute("""
        CREATE TABLE IF NOT EXISTS morning_flow (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            upload_date TEXT NOT NULL,
            snapshot_time TEXT,
            symbol TEXT NOT NULL,
            price REAL,
            call_premium REAL,
            put_premium REAL,
            call_delta REAL,
            put_delta REAL,
            call_gamma REAL,
            put_gamma REAL,
            volume INTEGER,
            avg_volume INTEGER,
            sigma2_pct_change REAL,
            premium_imbalance REAL,
            delta_conviction REAL,
            volume_spike REAL,
            daytrade_score REAL,
            signal TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(upload_date, snapshot_time, symbol)
        )
    """)

    conn.commit()
    conn.close()
