import { useState } from 'react'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtPct, fmtNum, fmtPrice, fmtInt, valColor } from '../utils/format'

const DAYS_OPTIONS = [7, 14, 30, 60]

export default function PerformanceReport() {
  const [days, setDays] = useState(7)
  const [updating, setUpdating] = useState(false)

  const { data, loading, refetch } = useApi(() => api.trackPerformance(days), [days])

  const overall = data?.overall || {}
  const categories = data?.by_category || []
  const recent = data?.recent || []

  async function handleUpdate() {
    setUpdating(true)
    try {
      await api.updateOutcomes()
      refetch()
    } catch { /* ignore */ }
    finally { setUpdating(false) }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h2 className="text-sm font-bold text-gray-300">Performance Report</h2>
        <div className="flex gap-1">
          {DAYS_OPTIONS.map(d => (
            <button key={d} onClick={() => setDays(d)}
              className={`px-2 py-1 text-xs rounded transition-colors ${
                days === d ? 'bg-emerald-500/20 text-emerald-400' : 'bg-gray-800/50 text-gray-400 hover:text-gray-200'
              }`}>{d}d</button>
          ))}
        </div>
        <button onClick={handleUpdate} disabled={updating}
          className="px-2 py-1 text-xs rounded bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 disabled:opacity-50 transition-colors">
          {updating ? 'Updating...' : 'Update Outcomes'}
        </button>
      </div>

      {loading ? (
        <div className="text-center py-8 text-gray-500">Loading performance...</div>
      ) : (
        <>
          {/* Stat cards */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
              <div className="text-xs text-gray-500">Tracked</div>
              <div className="text-lg font-bold text-gray-200">{overall.total_tracked || 0}</div>
            </div>
            <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
              <div className="text-xs text-gray-500">Win Rate 1D</div>
              <div className={`text-lg font-bold ${(overall.win_rate_1d || 0) >= 50 ? 'text-emerald-400' : 'text-red-400'}`}>
                {fmtNum(overall.win_rate_1d, 0)}%
              </div>
            </div>
            <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
              <div className="text-xs text-gray-500">Win Rate 5D</div>
              <div className={`text-lg font-bold ${(overall.win_rate_5d || 0) >= 50 ? 'text-emerald-400' : 'text-red-400'}`}>
                {fmtNum(overall.win_rate_5d, 0)}%
              </div>
            </div>
            <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
              <div className="text-xs text-gray-500">Avg % 1D</div>
              <div className={`text-lg font-bold ${valColor(overall.avg_return_1d)}`}>
                {fmtPct(overall.avg_return_1d)}
              </div>
            </div>
            <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
              <div className="text-xs text-gray-500">Avg % 5D</div>
              <div className={`text-lg font-bold ${valColor(overall.avg_return_5d)}`}>
                {fmtPct(overall.avg_return_5d)}
              </div>
            </div>
          </div>

          {/* Category breakdown */}
          {categories.length > 0 && (
            <div>
              <h3 className="text-xs font-bold text-gray-400 mb-2">By Category</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {categories.map(c => (
                  <div key={c.category || c.name} className="bg-gray-900 border border-gray-800 rounded p-2.5 text-xs">
                    <div className="font-medium text-gray-300 mb-1">{c.category || c.name}</div>
                    <div className="flex gap-3 text-gray-400">
                      <span>Total: {c.total || c.count}</span>
                      <span>Wins: <span className="text-emerald-400">{c.wins}</span></span>
                      <span className={valColor(c.avg_return)}>Avg: {fmtPct(c.avg_return || c.avg_pct)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent predictions */}
          {recent.length > 0 && (
            <div>
              <h3 className="text-xs font-bold text-gray-400 mb-2">Recent Predictions</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-900/50">
                    <tr>
                      <th className="px-2 py-2 text-left text-xs text-gray-400">Date</th>
                      <th className="px-2 py-2 text-left text-xs text-gray-400">Symbol</th>
                      <th className="px-2 py-2 text-left text-xs text-gray-400">Score</th>
                      <th className="px-2 py-2 text-left text-xs text-gray-400">Entry</th>
                      <th className="px-2 py-2 text-left text-xs text-gray-400">5D Price</th>
                      <th className="px-2 py-2 text-left text-xs text-gray-400">5D %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/50">
                    {recent.map((r, i) => (
                      <tr key={i} className="hover:bg-gray-800/30">
                        <td className="px-2 py-1.5 text-gray-400 text-xs">{r.date || r.signal_date}</td>
                        <td className="px-2 py-1.5 font-bold text-white">{r.symbol}</td>
                        <td className="px-2 py-1.5 text-gray-300">{r.score != null ? Math.round(r.score) : '--'}</td>
                        <td className="px-2 py-1.5 text-gray-300">{fmtPrice(r.entry_price)}</td>
                        <td className="px-2 py-1.5 text-gray-300">{fmtPrice(r.price_5d)}</td>
                        <td className={`px-2 py-1.5 ${valColor(r.return_5d)}`}>{fmtPct(r.return_5d)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
