import { useState, useMemo, Fragment } from 'react'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtPct, fmtNum, fmtPrice, fmtDollar, valColor } from '../utils/format'

const HORIZONS = ['Best', '1D', '5D', '10D']
const SORT_OPTIONS = [
  { key: 'cumul_pnl', label: 'Cumul P&L' },
  { key: 'trades', label: 'Trades' },
  { key: 'win_pct', label: 'Win %' },
  { key: 'risk_reward', label: 'R/R' },
  { key: 'big_moves', label: 'Big >3%' },
]


export default function Backtest() {
  const [horizon, setHorizon] = useState('Best')
  const [sortBy, setSortBy] = useState('cumul_pnl')
  const [expanded, setExpanded] = useState(null)

  const { data, loading } = useApi(() => api.btResults(), [])
  const { data: sigData } = useApi(() => api.btSignals(), [])

  const patterns = data?.patterns || []
  const total = data?.total_patterns || patterns.length
  const signals = sigData?.signals || []

  // Backend returns nested horizons and decimal returns; flatten for table display.
  const normalizedPatterns = useMemo(() => {
    return patterns.map((p) => {
      const horizons = p.horizons || {}
      const selectedKey = horizon === 'Best' ? (p.best_horizon || '1D') : horizon
      const selected = horizons[selectedKey] || {}
      return {
        pattern: p.pattern,
        horizon: selectedKey,
        trades: selected.n ?? p.total_signals ?? 0,
        cumul_pnl: ((selected.cumul ?? p.best_cumul ?? 0) * 100),
        win_pct: ((selected.win_pct ?? 0) * 100),
        avg_return: ((selected.avg_return ?? 0) * 100),
        risk_reward: selected.rr ?? 0,
        big_moves: ((selected.big_pct ?? 0) * 100),
      }
    })
  }, [patterns, horizon])

  // Summary stats
  const totalPnl = normalizedPatterns.reduce((a, p) => a + (p.cumul_pnl || 0), 0)
  const totalTrades = normalizedPatterns.reduce((a, p) => a + (p.trades || 0), 0)

  // Sort
  const sorted = useMemo(() => {
    return [...normalizedPatterns].sort((a, b) => (b[sortBy] || 0) - (a[sortBy] || 0))
  }, [normalizedPatterns, sortBy])

  // Get signals for an expanded pattern
  const patternSignals = useMemo(() => {
    if (!expanded) return []
    return signals.filter(s => s.pattern === expanded)
  }, [signals, expanded])

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-gray-200">Backtest Results</h1>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
          <div className="text-xs text-gray-500">Total P&L</div>
          <div className={`text-lg font-bold ${valColor(totalPnl)}`}>{fmtPct(totalPnl)}</div>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
          <div className="text-xs text-gray-500">Total Signals</div>
          <div className="text-lg font-bold text-gray-200">{totalTrades}</div>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
          <div className="text-xs text-gray-500">Patterns</div>
          <div className="text-lg font-bold text-gray-200">{total}</div>
        </div>
      </div>

      {/* Horizon tabs + Sort */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1">
          {HORIZONS.map(h => (
            <button key={h} onClick={() => setHorizon(h)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                horizon === h ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-gray-800/50 text-gray-400 border border-gray-700/50 hover:text-gray-200'
              }`}>{h}</button>
          ))}
        </div>
        <select value={sortBy} onChange={e => setSortBy(e.target.value)}
          className="bg-gray-800 border border-gray-700 text-gray-300 text-xs rounded px-2 py-1">
          {SORT_OPTIONS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <span className="text-xs text-gray-500">{sorted.length} patterns</span>
      </div>

      {/* Pattern grid */}
      {loading ? (
        <div className="text-center py-12 text-gray-500">Loading backtest data...</div>
      ) : sorted.length === 0 ? (
        <div className="text-center py-12 text-gray-500">No patterns found</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-900/50">
              <tr>
                <th className="px-2 py-2 text-left text-xs text-gray-400">Pattern</th>
                <th className="px-2 py-2 text-left text-xs text-gray-400">Trades</th>
                <th className="px-2 py-2 text-left text-xs text-gray-400">Cumul P&L</th>
                <th className="px-2 py-2 text-left text-xs text-gray-400">Win %</th>
                <th className="px-2 py-2 text-left text-xs text-gray-400">Avg Ret</th>
                <th className="px-2 py-2 text-left text-xs text-gray-400">R/R</th>
                <th className="px-2 py-2 text-left text-xs text-gray-400">Big &gt;3%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/50">
              {sorted.map(p => (
                <Fragment key={p.pattern}>
                  <tr className="hover:bg-gray-800/30 cursor-pointer"
                    onClick={() => setExpanded(expanded === p.pattern ? null : p.pattern)}>
                    <td className="px-2 py-1.5 font-bold text-white">{p.pattern}</td>
                    <td className="px-2 py-1.5 text-gray-300">{p.trades}</td>
                    <td className={`px-2 py-1.5 font-medium ${valColor(p.cumul_pnl)}`}>{fmtPct(p.cumul_pnl)}</td>
                    <td className={`px-2 py-1.5 ${(p.win_pct || 0) >= 50 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {fmtNum(p.win_pct, 0)}%
                    </td>
                    <td className={`px-2 py-1.5 ${valColor(p.avg_return)}`}>{fmtPct(p.avg_return)}</td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtNum(p.risk_reward, 1)}</td>
                    <td className="px-2 py-1.5 text-gray-300">{p.big_moves != null ? `${fmtNum(p.big_moves, 1)}%` : '--'}</td>
                  </tr>
                  {expanded === p.pattern && patternSignals.length > 0 && (
                    <tr key={`${p.pattern}-exp`} className="bg-gray-800/30">
                      <td colSpan={7} className="px-4 py-3">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-gray-500">
                              <th className="text-left py-1">Date</th>
                              <th className="text-left py-1">Symbol</th>
                              <th className="text-left py-1">Price</th>
                              <th className="text-left py-1">Score</th>
                              <th className="text-left py-1">1D Ret</th>
                              <th className="text-left py-1">5D Ret</th>
                              <th className="text-left py-1">10D Ret</th>
                            </tr>
                          </thead>
                          <tbody>
                            {patternSignals.slice(0, 20).map((s, i) => (
                              <tr key={i} className="border-t border-gray-700/30">
                                <td className="py-1 text-gray-400">{s.date || s.signal_date}</td>
                                <td className="py-1 text-white font-medium">{s.symbol}</td>
                                <td className="py-1 text-gray-300">{fmtPrice(s.price || s.entry_price)}</td>
                                <td className="py-1 text-gray-300">{s.score ?? '--'}</td>
                                <td className={`py-1 ${valColor((s.return_1d || 0) * 100)}`}>{fmtPct((s.return_1d || 0) * 100)}</td>
                                <td className={`py-1 ${valColor((s.return_5d || 0) * 100)}`}>{fmtPct((s.return_5d || 0) * 100)}</td>
                                <td className={`py-1 ${valColor((s.return_10d || 0) * 100)}`}>{fmtPct((s.return_10d || 0) * 100)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
