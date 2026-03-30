import { useState, useMemo } from 'react'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { useChart } from '../context/ChartContext'
import { fmtDollar } from '../utils/format'

export default function OptionsByExpiry() {
  const { data, loading } = useApi(() => api.optionsByExpiry(), [])
  const { openChart } = useChart()
  const [expandedDate, setExpandedDate] = useState(null)
  const [search, setSearch] = useState('')

  // Parse calendar array into sorted list of dates
  const expiryDates = useMemo(() => {
    // Backend returns { calendar: [ { expiry, dte, symbol_count, uw_total_premium, et_total_dollar_vol, symbols: [...] } ] }
    const cal = data?.calendar
    if (!cal || !Array.isArray(cal)) return []
    return cal.map(entry => {
      // Each symbol in entry.symbols has { symbol, uw: {...}, et: {...}, total_value }
      const symbols = (entry.symbols || []).map(s => {
        const uw = s.uw || {}
        const et = s.et || {}
        return {
          symbol: s.symbol,
          uw_premium: uw.total_premium || 0,
          uw_trades: uw.trades || 0,
          uw_bullish: uw.bullish || 0,
          uw_bearish: uw.bearish || 0,
          uw_calls: uw.calls || 0,
          uw_puts: uw.puts || 0,
          et_dollar_vol: et.total_dollar_vol || 0,
          et_trades: et.trades || 0,
          et_calls: et.calls || 0,
          et_puts: et.puts || 0,
        }
      }).sort((a, b) => (b.uw_premium + b.et_dollar_vol) - (a.uw_premium + a.et_dollar_vol))

      return {
        date: entry.expiry,
        dte: entry.dte,
        totalPremium: entry.uw_total_premium || 0,
        totalEtVol: entry.et_total_dollar_vol || 0,
        symbolCount: entry.symbol_count || symbols.length,
        symbols,
      }
    }).sort((a, b) => a.date.localeCompare(b.date))
  }, [data])

  // DTE helper
  const today = new Date()
  function dteFromDate(d) {
    const exp = new Date(d + 'T00:00:00')
    return Math.max(0, Math.round((exp - today) / 86400000))
  }

  // Filter by search
  const filteredDates = useMemo(() => {
    if (!search) return expiryDates
    const q = search.toUpperCase()
    return expiryDates.map(d => ({
      ...d,
      symbols: d.symbols.filter(s => s.symbol.includes(q))
    })).filter(d => d.symbols.length > 0)
  }, [expiryDates, search])

  if (loading) return <div className="text-center py-12 text-gray-500">Loading expiry data...</div>

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-gray-200">Options by Expiry</h2>
        <input
          type="text"
          placeholder="Search symbol..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="bg-gray-800 border border-gray-700 rounded px-2 py-1 text-xs text-white w-32"
        />
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-gray-900/50 rounded border border-gray-800 px-3 py-2">
          <div className="text-[10px] text-gray-500 uppercase">Expiry Dates</div>
          <div className="text-sm font-bold text-white">{expiryDates.length}</div>
        </div>
        <div className="bg-gray-900/50 rounded border border-gray-800 px-3 py-2">
          <div className="text-[10px] text-gray-500 uppercase">Total Whale Prem</div>
          <div className="text-sm font-bold text-emerald-400">{fmtDollar(expiryDates.reduce((s, d) => s + d.totalPremium, 0))}</div>
        </div>
        <div className="bg-gray-900/50 rounded border border-gray-800 px-3 py-2">
          <div className="text-[10px] text-gray-500 uppercase">Total ET Dollar Vol</div>
          <div className="text-sm font-bold text-blue-400">{fmtDollar(expiryDates.reduce((s, d) => s + d.totalEtVol, 0))}</div>
        </div>
      </div>

      {/* Expiry date rows */}
      {filteredDates.length === 0 ? (
        <div className="text-gray-500 text-sm text-center py-8">No expiry data found</div>
      ) : (
        <div className="space-y-2">
          {filteredDates.map(d => {
            const dte = d.dte ?? dteFromDate(d.date)
            const isExpanded = expandedDate === d.date
            const dteBadge = dte <= 7 ? 'bg-red-500/20 text-red-400' : dte <= 30 ? 'bg-amber-500/20 text-amber-400' : 'bg-blue-500/20 text-blue-400'
            const dteLabel = dte <= 7 ? 'Weekly' : dte <= 30 ? 'Monthly' : 'LEAPS'

            return (
              <div key={d.date} className="bg-gray-900/40 rounded-lg border border-gray-800 overflow-hidden">
                {/* Date header */}
                <div
                  className="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-gray-800/30"
                  onClick={() => setExpandedDate(isExpanded ? null : d.date)}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-gray-500">{isExpanded ? '▼' : '▶'}</span>
                    <span className="text-white font-medium">{d.date}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded ${dteBadge}`}>{dteLabel} · {dte}D</span>
                    <span className="text-xs text-gray-500">{d.symbolCount} symbols</span>
                  </div>
                  <div className="flex items-center gap-4 text-xs">
                    <span className="text-emerald-400">{fmtDollar(d.totalPremium)} whale</span>
                    <span className="text-blue-400">{fmtDollar(d.totalEtVol)} ET</span>
                  </div>
                </div>

                {/* Expanded symbols table */}
                {isExpanded && (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-gray-500 border-t border-gray-800/40">
                        <th className="text-left px-3 py-1.5 font-normal">Symbol</th>
                        <th className="text-right px-2 py-1.5 font-normal">UW Prem</th>
                        <th className="text-right px-2 py-1.5 font-normal">UW Trades</th>
                        <th className="text-right px-2 py-1.5 font-normal">Bull/Bear</th>
                        <th className="text-right px-2 py-1.5 font-normal">ET Vol$</th>
                        <th className="text-right px-2 py-1.5 font-normal">ET Trades</th>
                        <th className="text-right px-3 py-1.5 font-normal">Call/Put</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800/30">
                      {d.symbols.map(s => {
                        const totalBias = (s.uw_bullish || 0) + (s.uw_bearish || 0)
                        const bullPct = totalBias > 0 ? Math.round((s.uw_bullish / totalBias) * 100) : null
                        const totalCalls = (s.uw_calls || 0) + (s.et_calls || 0)
                        const totalPuts = (s.uw_puts || 0) + (s.et_puts || 0)

                        return (
                          <tr key={s.symbol} className="hover:bg-gray-800/20">
                            <td className="px-3 py-1.5 font-medium text-white">
                              <span className="inline-flex items-center gap-1">
                                {s.symbol}
                                <button
                                  onClick={() => openChart(s.symbol)}
                                  className="text-gray-500 hover:text-amber-400 opacity-60 hover:opacity-100"
                                  title={`Chart ${s.symbol}`}
                                >
                                  <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M1 14h14v1H0V0h1v14zm3-7h2v6H4V7zm3-3h2v9H7V4zm3 5h2v4h-2V9zm3-6h2v10h-2V3z"/></svg>
                                </button>
                              </span>
                            </td>
                            <td className="text-right px-2 py-1.5 text-emerald-400">{s.uw_premium ? fmtDollar(s.uw_premium) : '--'}</td>
                            <td className="text-right px-2 py-1.5 text-gray-300">{s.uw_trades || '--'}</td>
                            <td className="text-right px-2 py-1.5">
                              {bullPct !== null ? (
                                <span className={bullPct >= 60 ? 'text-emerald-400' : bullPct <= 40 ? 'text-red-400' : 'text-gray-400'}>
                                  {s.uw_bullish}/{s.uw_bearish} ({bullPct}%)
                                </span>
                              ) : '--'}
                            </td>
                            <td className="text-right px-2 py-1.5 text-blue-400">{s.et_dollar_vol ? fmtDollar(s.et_dollar_vol) : '--'}</td>
                            <td className="text-right px-2 py-1.5 text-gray-300">{s.et_trades || '--'}</td>
                            <td className="text-right px-3 py-1.5 text-gray-300">
                              {totalCalls || totalPuts ? `${totalCalls}C / ${totalPuts}P` : '--'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
