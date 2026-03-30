import { fmtDollar, fmtNum, valColor } from '../utils/format'

/**
 * MarketSignal — SPY raw flow data card (no predictions, no direction)
 */
export default function MarketSignal({ data }) {
  if (!data) return null
  if (data.error) return <div className="text-gray-500">{data.error}</div>

  const m = data.metrics || data

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-lg p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-gray-300">SPY Market Flow</h3>
        <span className="text-xs text-gray-500">{data.date}</span>
      </div>

      <div className="grid grid-cols-4 gap-3 text-xs">
        <div>
          <span className="text-gray-500">Whale Prem</span>
          <div className="text-gray-200 font-medium">${fmtNum(m.whale_premium_m, 1)}M</div>
        </div>
        <div>
          <span className="text-gray-500">Avg PI</span>
          <div className={valColor(m.avg_pi)}>{fmtNum(m.avg_pi, 3)}</div>
        </div>
        <div>
          <span className="text-gray-500">Whale Bull%</span>
          <div className="text-gray-200 font-medium">{fmtNum(m.whale_bullish_pct, 1)}%</div>
        </div>
        <div>
          <span className="text-gray-500">Symbols</span>
          <div className="text-gray-200 font-medium">{data.symbol_count}</div>
        </div>
      </div>
    </div>
  )
}
