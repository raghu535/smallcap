import { useState, useMemo } from 'react'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { normalizeList } from '../api/fieldMap'
import AlertBadges from '../components/AlertBadges'
import { fmtDollar, fmtPrice, fmtPct, fmtNum, fmtRatio, valColor, bullColor } from '../utils/format'

const FLAG_TYPES = [
  { key: 'all', label: 'All Flags' },
  { key: 'DELTA_SPIKE', label: 'Delta Spike' },
  { key: 'VOL_EXHAUSTION', label: 'Vol Exhaust' },
  { key: 'PREMIUM_TRAP', label: 'Premium Trap' },
  { key: 'CROWDED', label: 'Crowded' },
  { key: 'WHALE_HEDGING', label: 'Whale Hedging' },
]

export default function Alerts() {
  const [filter, setFilter] = useState('all')
  const [sortCol, setSortCol] = useState('net_premium')
  const [sortAsc, setSortAsc] = useState(false)
  const { data, loading } = useApi(() => api.trends(), [])

  const allRows = useMemo(() => {
    if (!data) return []
    const raw = Array.isArray(data) ? data : (data.symbols || data.data || [])
    return normalizeList(raw)
  }, [data])

  const flagged = useMemo(() => {
    return allRows.filter(r => {
      if (!r.exhaustion_flags || r.exhaustion_flags === '') return false
      if (filter === 'all') return true
      const flags = typeof r.exhaustion_flags === 'string'
        ? r.exhaustion_flags.split(',')
        : (r.exhaustion_flags || [])
      return flags.some(f => f.trim() === filter)
    })
  }, [allRows, filter])

  const sorted = useMemo(() => {
    if (!flagged.length) return []
    return [...flagged].sort((a, b) => {
      const va = a[sortCol]
      const vb = b[sortCol]
      if (sortCol === 'net_premium' && !sortAsc) {
        return Math.abs(Number(vb) || 0) - Math.abs(Number(va) || 0)
      }
      const na = Number(va)
      const nb = Number(vb)
      if (Number.isFinite(na) && Number.isFinite(nb)) return sortAsc ? na - nb : nb - na
      const sa = String(va ?? '')
      const sb = String(vb ?? '')
      return sortAsc ? sa.localeCompare(sb) : sb.localeCompare(sa)
    })
  }, [flagged, sortCol, sortAsc])

  function handleSort(col) {
    if (sortCol === col) setSortAsc(!sortAsc)
    else { setSortCol(col); setSortAsc(false) }
  }

  const SH = ({ col, children }) => (
    <th
      className="px-2 py-2 text-left text-xs text-gray-400 cursor-pointer hover:text-gray-200 select-none whitespace-nowrap"
      onClick={() => handleSort(col)}
    >
      {children}{sortCol === col && <span className="ml-1">{sortAsc ? '^' : 'v'}</span>}
    </th>
  )

  if (loading) return <div className="text-center py-12 text-gray-500">Loading alerts...</div>

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-gray-200">Alerts & Exhaustion Flags</h2>
        <span className="text-sm text-gray-500">{flagged.length} flagged</span>
      </div>

      {/* Filter pills */}
      <div className="flex gap-2 flex-wrap">
        {FLAG_TYPES.map(f => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`px-3 py-1 text-xs rounded transition-colors ${
              filter === f.key
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                : 'bg-gray-800/50 text-gray-400 border border-gray-700/50 hover:text-gray-200'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {sorted.length === 0 ? (
        <div className="text-center py-12 text-gray-500">No active alerts</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-900/50">
              <tr>
                <SH col="symbol">Symbol</SH>
                <SH col="price">Price</SH>
                <SH col="pct_change">%Chg</SH>
                <th className="px-2 py-2 text-left text-xs text-gray-400">Flags</th>
                <SH col="mc_call_premium">Call$</SH>
                <SH col="mc_put_premium">Put$</SH>
                <SH col="net_premium">Net</SH>
                <SH col="pi">PI</SH>
                <SH col="call_delta">CΔ</SH>
                <SH col="put_delta">PΔ</SH>
                <SH col="delta">DC</SH>
                <SH col="vol_ratio">Vol</SH>
                <SH col="iv30">IV30</SH>
                <SH col="mc_call_put_ratio">C/P</SH>
                <SH col="whale_count">Whales</SH>
                <SH col="whale_bull_pct">Bull%</SH>
                <SH col="whale_avg_dte">DTE</SH>
                <SH col="whale_premium">WhalePrem</SH>
                <SH col="score">Score</SH>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/50">
              {sorted.map(row => {
                const callPrem  = toN(row.mc_call_premium ?? row.call_premium)
                const putPrem   = toN(row.mc_put_premium ?? row.put_premium)
                const net       = row.net_premium ?? (callPrem !== null || putPrem !== null ? (callPrem ?? 0) - (putPrem ?? 0) : null)
                const pi        = row.pi ?? row.premium_imbalance
                const callDelta = row.call_delta ?? row.mc_call_delta
                const putDelta  = row.put_delta ?? row.mc_put_delta
                const delta     = row.delta ?? row.delta_conviction
                const volRatio  = row.vol_ratio ?? row.volume_spike
                const iv30      = row.iv30 ?? row.mc_iv30
                const wBull     = row.whale_bull_pct ?? row.uw_bullish_pct
                const wDte      = row.whale_avg_dte ?? row.uw_avg_dte
                const wPrem     = row.whale_premium ?? row.uw_total_premium
                const wCnt      = row.whale_count ?? row.uw_whale_count
                const score     = toN(row.score ?? row.combined_score)

                return (
                  <tr key={row.symbol} className="hover:bg-gray-800/30">
                    <td className="px-2 py-1.5 font-bold text-white">{row.symbol}</td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtPrice(row.price)}</td>
                    <td className={`px-2 py-1.5 ${valColor(row.pct_change)}`}>{fmtPct(row.pct_change)}</td>
                    <td className="px-2 py-1.5"><AlertBadges flags={row.exhaustion_flags} /></td>
                    <td className="px-2 py-1.5 text-emerald-400">{fmtDollar(callPrem)}</td>
                    <td className="px-2 py-1.5 text-red-400">{fmtDollar(putPrem)}</td>
                    <td className={`px-2 py-1.5 ${valColor(net)}`}>{fmtDollar(net)}</td>
                    <td className={`px-2 py-1.5 ${valColor(pi)}`}>{fmtNum(pi, 2)}</td>
                    <td className="px-2 py-1.5 text-emerald-400">{fmtNum(callDelta, 2)}</td>
                    <td className="px-2 py-1.5 text-red-400">{fmtNum(putDelta, 2)}</td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtNum(delta, 2)}</td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtRatio(volRatio, 1)}</td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtNum(iv30, 1)}</td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtNum(row.mc_call_put_ratio, 2)}</td>
                    <td className="px-2 py-1.5 text-gray-300">{wCnt ?? '--'}</td>
                    <td className={`px-2 py-1.5 ${bullColor(wBull)}`}>
                      {wBull != null ? `${Math.round(wBull)}%` : '--'}
                    </td>
                    <td className="px-2 py-1.5 text-gray-400">{wDte != null ? Math.round(wDte) : '--'}</td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtDollar(wPrem)}</td>
                    <td className="px-2 py-1.5 text-gray-300">
                      {score !== null ? Math.round(score) : '--'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function toN(v) {
  if (v === null || v === undefined) return null
  if (typeof v === 'string' && v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
