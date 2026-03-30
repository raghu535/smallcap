import sqlite3

conn = sqlite3.connect('C:/Code1/smallcap/backend/small-caps.db')
conn.row_factory = sqlite3.Row

rows = conn.execute("""
    SELECT symbol,
           SUM(COALESCE(mc_call_premium,0) - COALESCE(mc_put_premium,0)) as cum_net_prem,
           COUNT(*) as days,
           ROUND(AVG(COALESCE(mc_call_premium,0) - COALESCE(mc_put_premium,0)),2) as avg_net_prem,
           ROUND(AVG(price),2) as avg_price,
           MAX(upload_date) as last_date
    FROM combined_daily
    GROUP BY symbol
    ORDER BY cum_net_prem DESC
    LIMIT 20
""").fetchall()

print(f"{'Rank':<5} {'Symbol':<8} {'Cum Net Prem':>14} {'Avg/Day':>12} {'Days':>5} {'Avg Price':>10} {'Last Date':>12}")
print("-" * 70)
for i, r in enumerate(rows):
    print(f"{i+1:<5} {r['symbol']:<8} {r['cum_net_prem']:>14,.0f} {r['avg_net_prem']:>12,.2f} {r['days']:>5} {r['avg_price']:>10} {r['last_date']:>12}")

conn.close()
