import { Fragment, useMemo, useState } from 'react'
import AlertBadges from './AlertBadges'
import Sparkline from './Sparkline'
import { fmtDollar, fmtPct, fmtNum, fmtPrice, fmtRatio, valColor, bullColor } from '../utils/format'

/**
 * FlowTable - Sortable flow table with all raw MC/UW/ET fields.
 * No direction badges, no σ2, no score slopes, no scoreColor.
 */
export default function FlowTable({
  rows = [],
  onRowClick,
  expandedSymbol,
  expandedContent,
}) {
  const [sortCol, setSortCol] = useState('net_premium')
  const [sortAsc, setSortAsc] = useState(false)

  const sorted = useMemo(() => {
    if (!rows.length) return []
    return [...rows].sort((a, b) => {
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
  }, [rows, sortCol, sortAsc])

  function handleSort(col) {
    if (sortCol === col) setSortAsc(!sortAsc)
    else { setSortCol(col); setSortAsc(false) }
  }

  const SH = ({ col, children }) => (
    <th
      className="px-2 py-2 text-left text-xs font-medium text-gray-400 cursor-pointer hover:text-gray-200 select-none whitespace-nowrap"
      onClick={() => handleSort(col)}
    >
      {children}{sortCol === col && <span className="ml-1">{sortAsc ? '^' : 'v'}</span>}
    </th>
  )

  if (!rows.length) return <div className="text-gray-500 text-center py-8">No data available</div>

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-gray-900/50 sticky top-0">
          <tr>
            <SH col="symbol">Symbol</SH>
            <SH col="price">Price</SH>
            <SH col="pct_change">%Chg</SH>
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
            <th className="px-2 py-2 text-left text-xs font-medium text-gray-400">Trend</th>
            <th className="px-2 py-2 text-left text-xs font-medium text-gray-400">Flags</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-800/50">
          {sorted.map((row, i) => {
            const callPrem  = toN(row.mc_call_premium ?? row.call_premium)
            const putPrem   = toN(row.mc_put_premium ?? row.put_premium)
            const net       = row.net_premium ?? (callPrem !== null || putPrem !== null ? (callPrem ?? 0) - (putPrem ?? 0) : null)
            const pi        = row.pi ?? row.premium_imbalance
            const callDelta = row.call_delta ?? row.mc_call_delta
            const putDelta  = row.put_delta ?? row.mc_put_delta
            const delta     = row.delta ?? row.delta_conviction
            const volRatio  = row.vol_ratio ?? row.volume_spike
            const iv30      = row.iv30 ?? row.mc_iv30
            const cpRatio   = row.mc_call_put_ratio
            const wCnt      = row.whale_count ?? row.uw_whale_count
            const wBull     = row.whale_bull_pct ?? row.uw_bullish_pct
            const wDte      = row.whale_avg_dte ?? row.uw_avg_dte
            const wPrem     = row.whale_premium ?? row.uw_total_premium
            const score     = toN(row.score)

            return (
              <Fragment key={`${row.symbol}-${i}`}>
                <tr
                  className={`hover:bg-gray-800/30 cursor-pointer transition-colors ${expandedSymbol === row.symbol ? 'bg-gray-800/40' : ''}`}
                  onClick={() => onRowClick?.(row)}
                >
                  <td className="px-2 py-1.5 font-bold text-white">{row.symbol}</td>
                  <td className="px-2 py-1.5 text-gray-300">{fmtPrice(row.price)}</td>
                  <td className={`px-2 py-1.5 ${valColor(row.pct_change)}`}>{fmtPct(row.pct_change)}</td>
                  <td className="px-2 py-1.5 text-emerald-400">{fmtDollar(callPrem)}</td>
                  <td className="px-2 py-1.5 text-red-400">{fmtDollar(putPrem)}</td>
                  <td className={`px-2 py-1.5 font-medium ${valColor(net)}`}>{fmtDollar(net)}</td>
                  <td className={`px-2 py-1.5 ${valColor(pi)}`}>{fmtNum(pi, 2)}</td>
                  <td className="px-2 py-1.5 text-emerald-400">{fmtNum(callDelta, 2)}</td>
                  <td className="px-2 py-1.5 text-red-400">{fmtNum(putDelta, 2)}</td>
                  <td className="px-2 py-1.5 text-gray-200">{fmtNum(delta, 2)}</td>
                  <td className="px-2 py-1.5 text-gray-300">{fmtRatio(volRatio, 1)}</td>
                  <td className="px-2 py-1.5 text-gray-300">{fmtNum(iv30, 1)}</td>
                  <td className="px-2 py-1.5 text-gray-300">{fmtNum(cpRatio, 2)}</td>
                  <td className="px-2 py-1.5 text-gray-300">{wCnt ?? '--'}</td>
                  <td className={`px-2 py-1.5 ${bullColor(wBull)}`}>
                    {wBull != null ? `${Math.round(wBull)}%` : '--'}
                  </td>
                  <td className="px-2 py-1.5 text-gray-400">{wDte != null ? Math.round(wDte) : '--'}</td>
                  <td className="px-2 py-1.5 text-gray-300">{fmtDollar(wPrem)}</td>
                  <td className="px-2 py-1.5 text-gray-300">
                    {score !== null ? Math.round(score) : '--'}
                  </td>
                  <td className="px-2 py-1.5"><Sparkline data={row.prem_trend} /></td>
                  <td className="px-2 py-1.5"><AlertBadges flags={row.exhaustion_flags} /></td>
                </tr>
                {expandedSymbol === row.symbol && expandedContent && (
                  <tr>
                    <td colSpan={20} className="bg-gray-900/80 p-0">
                      {expandedContent}
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function toN(v) {
  if (v === null || v === undefined) return null
  if (typeof v === 'string' && v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
