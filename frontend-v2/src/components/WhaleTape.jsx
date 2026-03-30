import { useMemo, useState } from 'react'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtDollar, fmtPrice, fmtInt, fmtNum } from '../utils/format'

const FILTERS = [
  { label: 'All', value: '' },
  { label: '$100K+', value: '100000' },
  { label: '$500K+', value: '500000' },
  { label: '$1M+', value: '1000000' },
]

export default function WhaleTape() {
  const [minPrem, setMinPrem] = useState('100000')
  const [sortCol, setSortCol] = useState('premium')
  const [sortAsc, setSortAsc] = useState(false)

  const { data, loading } = useApi(
    () => api.whaleTape(minPrem, 100),
    [minPrem]
  )

  const trades = data?.trades || []
  const summary = data?.summary || {}

  function toggleSort(col) {
    if (sortCol === col) setSortAsc(a => !a)
    else { setSortCol(col); setSortAsc(false) }
  }

  const sortedTrades = useMemo(() => {
    if (!trades.length) return []
    return [...trades].sort((a, b) => {
      let va
      let vb
      if (sortCol === 'premium') {
        va = a.premium ?? a.total_premium
        vb = b.premium ?? b.total_premium
      } else if (sortCol === 'type') {
        va = a.type ?? a.option_type
        vb = b.type ?? b.option_type
      } else if (sortCol === 'expiry') {
        va = a.expiry ?? a.expiration
        vb = b.expiry ?? b.expiration
      } else if (sortCol === 'direction') {
        va = a.direction ?? a.sentiment
        vb = b.direction ?? b.sentiment
      } else if (sortCol === 'time') {
        va = a.time ?? a.timestamp
        vb = b.time ?? b.timestamp
      } else {
        va = a[sortCol]
        vb = b[sortCol]
      }
      const na = Number(va)
      const nb = Number(vb)
      if (Number.isFinite(na) && Number.isFinite(nb)) return sortAsc ? na - nb : nb - na
      return sortAsc
        ? String(va ?? '').localeCompare(String(vb ?? ''))
        : String(vb ?? '').localeCompare(String(va ?? ''))
    })
  }, [trades, sortCol, sortAsc])

  const TH = ({ col, children }) => (
    <th className="px-2 py-2 text-left text-xs text-gray-400 cursor-pointer hover:text-gray-200 select-none whitespace-nowrap"
        onClick={() => toggleSort(col)}>
      {children}{sortCol === col && <span className="ml-1">{sortAsc ? '^' : 'v'}</span>}
    </th>
  )

  if (loading) return <div className="text-center py-12 text-gray-500">Loading whale tape...</div>

  return (
    <div className="space-y-3">
      {/* Filter + Summary */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1">
          {FILTERS.map(f => (
            <button key={f.value} onClick={() => setMinPrem(f.value)}
              className={`px-2 py-1 text-xs rounded transition-colors ${
                minPrem === f.value ? 'bg-emerald-500/20 text-emerald-400' : 'bg-gray-800/50 text-gray-400 hover:text-gray-200'
              }`}>{f.label}</button>
          ))}
        </div>
        <div className="flex gap-4 text-xs">
          <span className="text-gray-400">Trades: <span className="text-gray-200">{summary.total_trades ?? summary.count ?? trades.length}</span></span>
          <span className="text-gray-400">Total: <span className="text-emerald-400">{fmtDollar(summary.total_premium ?? summary.total ?? 0)}</span></span>
          <span className="text-gray-400">Calls: <span className="text-emerald-400">{summary.call_count ?? '--'}</span></span>
          <span className="text-gray-400">Puts: <span className="text-red-400">{summary.put_count ?? '--'}</span></span>
        </div>
      </div>

      {/* Trades table */}
      {sortedTrades.length === 0 ? (
        <div className="text-center py-12 text-gray-500">No whale trades found</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-900/50">
              <tr>
                <TH col="time">Time</TH>
                <TH col="symbol">Symbol</TH>
                <TH col="type">Type</TH>
                <TH col="strike">Strike</TH>
                <TH col="expiry">Expiry</TH>
                <TH col="premium">Premium</TH>
                <TH col="volume">Volume</TH>
                <TH col="side">Side</TH>
                <TH col="dte">DTE</TH>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/50">
              {sortedTrades.map((t, i) => (
                <tr key={i} className="hover:bg-gray-800/30">
                  <td className="px-2 py-1.5 text-gray-400 text-xs">{t.time ?? t.timestamp ?? '--'}</td>
                  <td className="px-2 py-1.5 font-bold text-white">{t.symbol}</td>
                  <td className={`px-2 py-1.5 font-medium ${
                    (t.type ?? t.option_type ?? '').toLowerCase().startsWith('c')
                      ? 'text-emerald-400' : 'text-red-400'
                  }`}>{(t.type ?? t.option_type ?? '--').charAt(0).toUpperCase()}</td>
                  <td className="px-2 py-1.5 text-gray-300">{fmtPrice(t.strike)}</td>
                  <td className="px-2 py-1.5 text-gray-400 text-xs">{t.expiry ?? t.expiration ?? '--'}</td>
                  <td className="px-2 py-1.5 text-emerald-400 font-medium">{fmtDollar(t.premium ?? t.total_premium)}</td>
                  <td className="px-2 py-1.5 text-gray-300">{fmtInt(t.volume)}</td>
                  <td className={`px-2 py-1.5 text-xs font-medium ${
                    (t.side ?? '').toUpperCase() === 'ASK' ? 'text-emerald-400' :
                    (t.side ?? '').toUpperCase() === 'BID' ? 'text-red-400' : 'text-gray-400'
                  }`}>{t.side ?? '--'}</td>
                  <td className="px-2 py-1.5 text-gray-300">{t.dte ?? '--'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
