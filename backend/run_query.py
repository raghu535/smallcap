import sqlite3
from datetime import date

conn = sqlite3.connect('C:/Code1/smallcap/backend/small-caps.db')
conn.row_factory = sqlite3.Row
today = date.today().strftime("%Y-%m-%d")

print(f"Today: {today}\n")

for table in ['combined_daily', 'market_cap', 'unusual_whales', 'etrade']:
    row = conn.execute(f"SELECT COUNT(*) as n FROM {table} WHERE upload_date = ?", (today,)).fetchone()
    latest = conn.execute(f"SELECT MAX(upload_date) as d FROM {table}").fetchone()
    status = "YES" if row['n'] > 0 else "NO"
    print(f"  {table:<20} Today: {status} ({row['n']} rows)   Latest: {latest['d']}")

conn.close()
