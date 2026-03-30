import { useNavigate } from 'react-router-dom'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtDollar, fmtNum, fmtPrice, valColor, bullColor } from '../utils/format'

export default function Jackpot() {
  const navigate = useNavigate()
  const { data, loading, error } = useApi(() => api.jackpot(), [])
  const { data: historyData } = useApi(() => api.jackpotHistory(30), [])

  const jackpots = data?.jackpots || []
  const history = historyData?.history || []

  if (loading) return <div className="text-center py-12 text-gray-500">Scanning...</div>
  if (error) return <div className="text-center py-12 text-red-400">{error}</div>

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-gray-200">
          Jackpot Scanner
          {data?.date && <span className="text-gray-500 font-normal ml-2">{data.date}</span>}
        </h2>
        {jackpots.length > 0 && (
          <span className="px-3 py-1 bg-yellow-500/20 text-yellow-400 rounded-full text-sm font-bold">
            {jackpots.length} match{jackpots.length > 1 ? 'es' : ''}
          </span>
        )}
      </div>

      {/* Active Jackpots — show raw metrics only */}
      {jackpots.length === 0 ? (
        <div className="text-center py-12 bg-gray-900/50 rounded-lg border border-gray-800">
          <div className="text-gray-400 text-lg">No matches today</div>
          <div className="text-gray-500 text-sm mt-1">Rare setups — patience pays</div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-900/50">
              <tr>
                <th className="px-3 py-2 text-left text-xs text-gray-400">Symbol</th>
                <th className="px-3 py-2 text-right text-xs text-gray-400">Price</th>
                <th className="px-3 py-2 text-right text-xs text-gray-400">PI</th>
                <th className="px-3 py-2 text-right text-xs text-gray-400">DC</th>
                <th className="px-3 py-2 text-right text-xs text-gray-400">Vol Spike</th>
                <th className="px-3 py-2 text-right text-xs text-gray-400">Whales</th>
                <th className="px-3 py-2 text-right text-xs text-gray-400">Bull%</th>
                <th className="px-3 py-2 text-right text-xs text-gray-400">Net Prem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/50">
              {jackpots.map((j, i) => {
                const m = j.metrics || {}
                return (
                  <tr key={`${j.symbol}-${i}`}
                      className="hover:bg-gray-800/30 cursor-pointer"
                      onClick={() => navigate(`/symbol/${j.symbol}`)}>
                    <td className="px-3 py-2 font-bold text-white">{j.symbol}</td>
                    <td className="px-3 py-2 text-right text-gray-300">{fmtPrice(m.price)}</td>
                    <td className={`px-3 py-2 text-right ${valColor(m.pi)}`}>{fmtNum(m.pi, 2)}</td>
                    <td className="px-3 py-2 text-right text-gray-300">{fmtNum(m.delta, 2)}</td>
                    <td className="px-3 py-2 text-right text-gray-300">{m.vol_spike != null ? `${fmtNum(m.vol_spike, 1)}x` : '--'}</td>
                    <td className="px-3 py-2 text-right text-gray-300">{m.whales ?? '--'}</td>
                    <td className={`px-3 py-2 text-right ${bullColor(m.bull_pct)}`}>{m.bull_pct != null ? `${Math.round(m.bull_pct)}%` : '--'}</td>
                    <td className={`px-3 py-2 text-right ${valColor(m.net_premium)}`}>{fmtDollar(m.net_premium)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* History — just symbol + date, no pattern labels */}
      {history.length > 0 && (
        <div>
          <h3 className="text-sm font-bold text-gray-400 mb-2">
            Recent Matches ({historyData?.total_jackpot_days} days / {historyData?.days_scanned} scanned)
          </h3>
          <div className="space-y-2">
            {history.map((h) => (
              <div key={h.date} className="bg-gray-900/50 rounded p-3 border border-gray-800/50">
                <span className="text-gray-400 text-xs">{h.date}</span>
                <span className="text-gray-300 text-sm ml-3">{h.count} match(es)</span>
                <div className="flex gap-2 mt-1">
                  {h.jackpots?.map((j, i) => (
                    <span key={i} className="text-xs px-2 py-0.5 bg-gray-800 rounded text-gray-300 cursor-pointer hover:text-white"
                          onClick={() => navigate(`/symbol/${j.symbol}`)}>
                      {j.symbol}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
