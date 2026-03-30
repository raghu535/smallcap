import { useMemo, useState } from 'react'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtDollar, fmtPrice } from '../utils/format'

export default function WhaleCalendar() {
  const { data, loading } = useApi(() => api.whaleExpiry(), [])
  const [expanded, setExpanded] = useState(null)
  const [entrySort, setEntrySort] = useState('expiry')
  const [entryAsc, setEntryAsc] = useState(false)
  const [symSort, setSymSort] = useState('premium')
  const [symAsc, setSymAsc] = useState(false)

  const calendar = data?.calendar || []

  const normalized = useMemo(() => {
    return calendar.map((entry) => {
      const expiry = entry.expiry || entry.expiry_date || entry.date
      // SmallCap backend returns "symbols" as array of {symbol, uw:{}, et:{}, total_value, has_uw, has_et}
      // Normalize into a common format for display
      const rawSymbols = entry.symbols || entry.trades || []
      const trades = rawSymbols.filter(t => typeof t === 'object' && t !== null).map(s => ({
        symbol: s.symbol || '--',
        premium: s.uw?.total_premium ?? s.total_value ?? s.premium ?? 0,
        type: s.uw ? (s.uw.calls > s.uw.puts ? 'C' : s.uw.puts > 0 ? 'P' : '--') : '--',
        strike: s.strike ?? '--',
        side: s.uw ? (s.uw.bullish > s.uw.bearish ? 'Bullish' : s.uw.bearish > 0 ? 'Bearish' : '--') : '--',
        dte: entry.dte ?? '--',
        delta: s.delta ?? null,
        trades_count: (s.uw?.trades || 0) + (s.et?.trades || 0),
        has_uw: s.has_uw ?? false,
        has_et: s.has_et ?? false,
        uw: s.uw,
        et: s.et,
      }))
      const symbolChips = trades.map(t => t.symbol)
      const totalPrem = entry.uw_total_premium ?? entry.total_premium ?? trades.reduce((a, t) => a + (Number(t.premium) || 0), 0)
      return { expiry, trades, symbolChips, totalPrem, symbolCount: entry.symbol_count || symbolChips.length, dte: entry.dte }
    })
  }, [calendar])

  const sortedEntries = useMemo(() => {
    if (!normalized.length) return []
    return [...normalized].sort((a, b) => {
      let va
      let vb
      if (entrySort === 'symbols') {
        va = a.symbolCount
        vb = b.symbolCount
      } else if (entrySort === 'totalPrem') {
        va = a.totalPrem
        vb = b.totalPrem
      } else {
        va = a[entrySort]
        vb = b[entrySort]
      }
      const na = Number(va)
      const nb = Number(vb)
      if (Number.isFinite(na) && Number.isFinite(nb)) return entryAsc ? na - nb : nb - na
      return entryAsc ? String(va ?? '').localeCompare(String(vb ?? '')) : String(vb ?? '').localeCompare(String(va ?? ''))
    })
  }, [normalized, entrySort, entryAsc])

  function toggleEntrySort(col) {
    if (entrySort === col) setEntryAsc(a => !a)
    else { setEntrySort(col); setEntryAsc(false) }
  }

  function toggleSymSort(col) {
    if (symSort === col) setSymAsc(a => !a)
    else { setSymSort(col); setSymAsc(false) }
  }

  if (loading) return <div className="text-center py-12 text-gray-500">Loading whale calendar...</div>
  if (sortedEntries.length === 0) return <div className="text-center py-12 text-gray-500">No whale expiry data</div>

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs text-gray-400">
        <button onClick={() => toggleEntrySort('expiry')} className="px-2 py-1 bg-gray-800/60 rounded hover:text-gray-200">
          Expiry {entrySort === 'expiry' ? (entryAsc ? '^' : 'v') : ''}
        </button>
        <button onClick={() => toggleEntrySort('symbols')} className="px-2 py-1 bg-gray-800/60 rounded hover:text-gray-200">
          Symbols {entrySort === 'symbols' ? (entryAsc ? '^' : 'v') : ''}
        </button>
        <button onClick={() => toggleEntrySort('totalPrem')} className="px-2 py-1 bg-gray-800/60 rounded hover:text-gray-200">
          Total Premium {entrySort === 'totalPrem' ? (entryAsc ? '^' : 'v') : ''}
        </button>
      </div>

      {sortedEntries.map((entry) => {
        const isOpen = expanded === entry.expiry
        const sortedSymbols = [...entry.trades].sort((a, b) => {
          const va = a[symSort]
          const vb = b[symSort]
          const na = Number(va)
          const nb = Number(vb)
          if (Number.isFinite(na) && Number.isFinite(nb)) return symAsc ? na - nb : nb - na
          return symAsc ? String(va ?? '').localeCompare(String(vb ?? '')) : String(vb ?? '').localeCompare(String(va ?? ''))
        })

        const SH = ({ col, children }) => (
          <th className="text-left py-1 text-gray-500 cursor-pointer hover:text-gray-300 select-none whitespace-nowrap"
              onClick={() => toggleSymSort(col)}>
            {children}{symSort === col && <span className="ml-1">{symAsc ? '^' : 'v'}</span>}
          </th>
        )

        return (
          <div key={entry.expiry} className="bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
            <button
              onClick={() => setExpanded(isOpen ? null : entry.expiry)}
              className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-gray-800/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold text-gray-200">{entry.expiry}</span>
                <span className="text-xs text-gray-500">{entry.symbolCount} symbols</span>
                <span className="text-xs text-emerald-400">{fmtDollar(entry.totalPrem)}</span>
              </div>
              <div className="flex items-center gap-2">
                {(entry.symbolChips || []).slice(0, 6).map((s, i) => (
                  <span key={i} className="px-1.5 py-0.5 bg-gray-800 text-gray-300 rounded text-xs">{typeof s === 'string' ? s : (s.symbol || '--')}</span>
                ))}
                {(entry.symbolChips || []).length > 6 && <span className="text-xs text-gray-500">+{(entry.symbolChips || []).length - 6} more</span>}
                <span className="text-gray-500 text-xs">{isOpen ? '^' : 'v'}</span>
              </div>
            </button>

            {isOpen && (
              <div className="px-4 pb-3 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr>
                      <SH col="symbol">Symbol</SH>
                      <SH col="type">Bias</SH>
                      <SH col="premium">Whale Prem</SH>
                      <SH col="side">Sentiment</SH>
                      <SH col="trades_count">Trades</SH>
                      <th className="text-left py-1 text-gray-500 whitespace-nowrap">Sources</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/40">
                    {sortedSymbols.map((sym, i) => (
                      <tr key={i} className="hover:bg-gray-800/30">
                        <td className="py-1 text-white font-medium">{sym.symbol || '--'}</td>
                        <td className={`py-1 ${sym.type === 'C' ? 'text-emerald-400' : sym.type === 'P' ? 'text-red-400' : 'text-gray-400'}`}>
                          {sym.type === 'C' ? 'Call-heavy' : sym.type === 'P' ? 'Put-heavy' : '--'}
                        </td>
                        <td className="py-1 text-emerald-400">{sym.premium != null ? fmtDollar(sym.premium) : '--'}</td>
                        <td className={`py-1 ${sym.side === 'Bullish' ? 'text-emerald-400' : sym.side === 'Bearish' ? 'text-red-400' : 'text-gray-400'}`}>
                          {sym.side ?? '--'}
                        </td>
                        <td className="py-1 text-gray-300">{sym.trades_count || '--'}</td>
                        <td className="py-1 text-gray-400">
                          {sym.has_uw && <span className="text-blue-400 mr-1">UW</span>}
                          {sym.has_et && <span className="text-yellow-400">ET</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
