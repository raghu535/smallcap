"""Seed small-caps.db from main options_pro.db
One-time script: copies all small-cap data (price < $30) from the main DB.
"""
import os
import sqlite3
import sys

# Paths
MAIN_DB = os.path.join(os.path.dirname(__file__),
                        "..", "..", "options-pro-with-patterns-diagnostics",
                        "backend", "options_pro.db")
MAIN_DB = os.path.abspath(MAIN_DB)

# Init our DB schema first
from database import init_db, DB_PATH

PRICE_CAP = 30


def seed():
    if not os.path.exists(MAIN_DB):
        print(f"Main DB not found: {MAIN_DB}")
        sys.exit(1)

    init_db()

    src = sqlite3.connect(MAIN_DB)
    src.row_factory = sqlite3.Row
    dst = sqlite3.connect(DB_PATH)

    print(f"Source: {MAIN_DB}")
    print(f"Destination: {DB_PATH}")

    # 1. combined_daily - small caps only
    rows = src.execute("""
        SELECT * FROM combined_daily
        WHERE price > 0 AND price < ?
    """, (PRICE_CAP,)).fetchall()
    print(f"combined_daily: {len(rows)} small-cap rows")

    if rows:
        cols = rows[0].keys()
        # Filter to columns that exist in our schema
        dst_cols_raw = dst.execute("PRAGMA table_info(combined_daily)").fetchall()
        dst_col_names = {r[1] for r in dst_cols_raw}
        # Use intersection
        use_cols = [c for c in cols if c in dst_col_names and c != "id"]
        placeholders = ",".join(["?"] * len(use_cols))
        col_str = ",".join(use_cols)

        for r in rows:
            vals = [r[c] for c in use_cols]
            try:
                dst.execute(f"INSERT OR IGNORE INTO combined_daily ({col_str}) VALUES ({placeholders})", vals)
            except Exception as e:
                print(f"  Skip combined_daily row: {e}")
        dst.commit()

    # Get symbols + dates for filtering source tables
    symbols_dates = set()
    for r in rows:
        symbols_dates.add((r["symbol"], r["upload_date"]))
    symbols = {sd[0] for sd in symbols_dates}

    # 2. market_cap
    if symbols:
        sym_list = ",".join(f"'{s}'" for s in symbols)
        mc_rows = src.execute(f"""
            SELECT * FROM market_cap WHERE symbol IN ({sym_list})
        """).fetchall()
        print(f"market_cap: {len(mc_rows)} rows")

        if mc_rows:
            mc_cols = mc_rows[0].keys()
            dst_mc_cols = {r[1] for r in dst.execute("PRAGMA table_info(market_cap)").fetchall()}
            use_mc = [c for c in mc_cols if c in dst_mc_cols and c != "id"]
            mc_ph = ",".join(["?"] * len(use_mc))
            mc_cs = ",".join(use_mc)
            for r in mc_rows:
                try:
                    dst.execute(f"INSERT OR IGNORE INTO market_cap ({mc_cs}) VALUES ({mc_ph})",
                                [r[c] for c in use_mc])
                except Exception:
                    pass
            dst.commit()

    # 3. unusual_whales
    if symbols:
        uw_rows = src.execute(f"""
            SELECT * FROM unusual_whales WHERE symbol IN ({sym_list})
        """).fetchall()
        print(f"unusual_whales: {len(uw_rows)} rows")

        if uw_rows:
            uw_cols = uw_rows[0].keys()
            dst_uw_cols = {r[1] for r in dst.execute("PRAGMA table_info(unusual_whales)").fetchall()}
            use_uw = [c for c in uw_cols if c in dst_uw_cols and c != "id"]
            uw_ph = ",".join(["?"] * len(use_uw))
            uw_cs = ",".join(use_uw)
            for r in uw_rows:
                try:
                    dst.execute(f"INSERT OR IGNORE INTO unusual_whales ({uw_cs}) VALUES ({uw_ph})",
                                [r[c] for c in use_uw])
                except Exception:
                    pass
            dst.commit()

    # 4. etrade
    if symbols:
        et_rows = src.execute(f"""
            SELECT * FROM etrade WHERE symbol IN ({sym_list})
        """).fetchall()
        print(f"etrade: {len(et_rows)} rows")

        if et_rows:
            et_cols = et_rows[0].keys()
            dst_et_cols = {r[1] for r in dst.execute("PRAGMA table_info(etrade)").fetchall()}
            use_et = [c for c in et_cols if c in dst_et_cols and c != "id"]
            et_ph = ",".join(["?"] * len(use_et))
            et_cs = ",".join(use_et)
            for r in et_rows:
                try:
                    dst.execute(f"INSERT OR IGNORE INTO etrade ({et_cs}) VALUES ({et_ph})",
                                [r[c] for c in use_et])
                except Exception:
                    pass
            dst.commit()

    src.close()
    dst.close()
    print("Seed complete!")


if __name__ == "__main__":
    seed()
