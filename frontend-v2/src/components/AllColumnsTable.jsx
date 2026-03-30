import { Fragment, useMemo, useState } from 'react'
import { fmtDollar, fmtNum, fmtPct, fmtPrice, fmtRatio, valColor, bullColor } from '../utils/format'
import AlertBadges from './AlertBadges'
import { useChart } from '../context/ChartContext'

/**
 * AllColumnsTable - firehose table: every raw field, no interpretation.
 * Columns: Identity | Premium | Delta | Gamma | Market | Whales | ETrade | Score | Direction | Flags
 */

// Direction badge: L! = strong long, L = long, l = lean long, S! = strong short, S = short, s = lean short, - = neutral
function DirBadge({ val }) {
  if (!val || val === '-') return <span className="text-gray-700">-</span>
  const cls = val.startsWith('L') ? 'text-emerald-400' : val.startsWith('S') ? 'text-red-400' : 'text-gray-500'
  const bold = val.includes('!') ? 'font-bold' : ''
  return <span className={`${cls} ${bold}`}>{val}</span>
}
export default function AllColumnsTable({ rows = [], onRowClick, expandedSymbol, expandedContent }) {
  const { openChart } = useChart()
  const [sortCol, setSortCol] = useState('net_premium')
  const [sortAsc, setSortAsc] = useState(false)

  const sorted = useMemo(() => {
    if (!rows.length) return []
    // Direction sort rank: L! = 3, L = 2, l = 1, - = 0, s = -1, S = -2, S! = -3
    const dirRank = v => {
      if (!v || v === '-') return 0
      if (v === 'L!') return 3; if (v === 'L') return 2; if (v === 'l') return 1
      if (v === 'S!') return -3; if (v === 'S') return -2; if (v === 's') return -1
      return 0
    }
    return [...rows].sort((a, b) => {
      // Handle direction columns
      if (sortCol.startsWith('dir_')) {
        const tf = sortCol.replace('dir_', '').toUpperCase()
        const va = dirRank(a.directions?.[tf])
        const vb = dirRank(b.directions?.[tf])
        return sortAsc ? va - vb : vb - va
      }
      // Handle sigma2
      if (sortCol === 'sigma2') {
        const va = Number(a.sigma2_pct_change) || 0
        const vb = Number(b.sigma2_pct_change) || 0
        return sortAsc ? va - vb : vb - va
      }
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

  const H = ({ col, children }) => (
    <th
      className="px-1 py-1.5 text-left text-[10px] font-medium text-gray-500 cursor-pointer hover:text-gray-300 select-none whitespace-nowrap"
      onClick={() => handleSort(col)}
    >
      {children}{sortCol === col && <span className="ml-0.5">{sortAsc ? '^' : 'v'}</span>}
    </th>
  )

  const GH = ({ children, span }) => (
    <th colSpan={span} className="px-1 py-0.5 text-[9px] text-gray-600 text-center border-b border-gray-800/40">
      {children}
    </th>
  )

  if (!rows.length) return <div className="text-gray-500 text-center py-8">No data</div>

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs whitespace-nowrap">
        <thead className="bg-gray-900/50 sticky top-0 z-10">
          {/* Group labels */}
          <tr>
            <GH span={3}>IDENTITY</GH>
            <GH span={4}>PREMIUM</GH>
            <GH span={3}>DELTA</GH>
            <GH span={2}>GAMMA</GH>
            <GH span={4}>MARKET</GH>
            <GH span={5}>WHALES</GH>
            <GH span={2}>ETRADE</GH>
            <GH span={1}>SCORE</GH>
            <GH span={3}>DIRECTION</GH>
            <GH span={1}>FLAGS</GH>
          </tr>
          {/* Sortable column headers */}
          <tr>
            <H col="symbol">Sym</H>
            <H col="price">Price</H>
            <H col="pct_change">%Chg</H>
            <H col="mc_call_premium">Call$</H>
            <H col="mc_put_premium">Put$</H>
            <H col="net_premium">Net</H>
            <H col="pi">PI</H>
            <H col="call_delta">CΔ</H>
            <H col="put_delta">PΔ</H>
            <H col="delta">DC</H>
            <H col="call_gamma">CΓ</H>
            <H col="put_gamma">PΓ</H>
            <H col="vol_ratio">Vol</H>
            <H col="iv30">IV30</H>
            <H col="mc_call_put_ratio">C/P</H>
            <H col="sigma2">σ2</H>
            <H col="whale_count">#W</H>
            <H col="whale_bull_pct">Bull%</H>
            <H col="whale_avg_dte">DTE</H>
            <H col="whale_premium">$Prem</H>
            <H col="whale_largest">Largest</H>
            <H col="et_vol_ratio">CVR</H>
            <H col="et_dollar_vol">$Vol</H>
            <H col="score">Score</H>
            <H col="dir_1d">1D</H>
            <H col="dir_3d">3D</H>
            <H col="dir_5d">5D</H>
            <th className="px-1 py-1.5 text-[10px] text-gray-500">Flags</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-800/30">
          {sorted.map((r, i) => {
            const callPrem  = toN(r.mc_call_premium ?? r.call_premium)
            const putPrem   = toN(r.mc_put_premium ?? r.put_premium)
            const net       = r.net_premium ?? (callPrem !== null || putPrem !== null ? (callPrem ?? 0) - (putPrem ?? 0) : null)
            const pi        = r.pi ?? r.premium_imbalance
            const callDelta = r.call_delta ?? r.mc_call_delta
            const putDelta  = r.put_delta ?? r.mc_put_delta
            const delta     = r.delta ?? r.delta_conviction
            const callGamma = r.call_gamma ?? r.mc_call_gamma
            const putGamma  = r.put_gamma ?? r.mc_put_gamma
            const volRatio  = r.vol_ratio ?? r.volume_spike
            const iv30      = r.iv30 ?? r.mc_iv30
            const cpRatio   = r.mc_call_put_ratio
            const wCnt      = r.whale_count ?? r.uw_whale_count
            const wBull     = r.whale_bull_pct ?? r.uw_bullish_pct
            const wDte      = r.whale_avg_dte ?? r.uw_avg_dte
            const wPrem     = r.whale_premium ?? r.uw_total_premium
            const wLargest  = r.whale_largest ?? r.uw_largest_trade
            const etCvr     = r.et_vol_ratio ?? r.et_max_call_vol_ratio
            const etDollar  = r.et_dollar_vol ?? r.et_total_dollar_volume
            const score     = r.score ?? r.combined_score
            const hasW      = toN(wCnt) != null && toN(wCnt) > 0

            return (
              <Fragment key={`${r.symbol}-${i}`}>
                <tr
                  className={`hover:bg-gray-800/30 cursor-pointer ${expandedSymbol === r.symbol ? 'bg-gray-800/40' : ''}`}
                  onClick={() => onRowClick?.(r)}
                >
                  {/* Identity */}
                  <td className="px-1 py-1 font-bold text-white">
                    <span className="inline-flex items-center gap-1">
                      {r.symbol}
                      <button
                        onClick={e => { e.stopPropagation(); openChart(r.symbol) }}
                        className="text-gray-500 hover:text-emerald-400 text-[11px] leading-none opacity-60 hover:opacity-100"
                        title={`Chart ${r.symbol}`}
                      >
                        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M1 14h14v1H0V0h1v14zm3-7h2v6H4V7zm3-3h2v9H7V4zm3 5h2v4h-2V9zm3-6h2v10h-2V3z"/></svg>
                      </button>
                    </span>
                  </td>
                  <td className="px-1 py-1 text-gray-300">{fmtPrice(r.price)}</td>
                  <td className={`px-1 py-1 ${valColor(r.pct_change)}`}>{fmtPct(r.pct_change)}</td>

                  {/* Premium */}
                  <td className="px-1 py-1 text-emerald-400">{fmtDollar(callPrem)}</td>
                  <td className="px-1 py-1 text-red-400">{fmtDollar(putPrem)}</td>
                  <td className={`px-1 py-1 font-medium ${valColor(net)}`}>{fmtDollar(net)}</td>
                  <td className={`px-1 py-1 ${valColor(pi)}`}>{fmtNum(pi, 2)}</td>

                  {/* Delta */}
                  <td className="px-1 py-1 text-emerald-400">{fmtNum(callDelta, 2)}</td>
                  <td className="px-1 py-1 text-red-400">{fmtNum(putDelta, 2)}</td>
                  <td className="px-1 py-1 text-gray-200">{fmtNum(delta, 2)}</td>

                  {/* Gamma */}
                  <td className="px-1 py-1 text-gray-300">{fmtDollar(callGamma)}</td>
                  <td className="px-1 py-1 text-gray-300">{fmtDollar(putGamma)}</td>

                  {/* Market */}
                  <td className="px-1 py-1 text-gray-300">{fmtRatio(volRatio, 1)}</td>
                  <td className="px-1 py-1 text-gray-300">{fmtNum(iv30, 1)}</td>
                  <td className="px-1 py-1 text-gray-300">{fmtNum(cpRatio, 2)}</td>
                  <td className={`px-1 py-1 ${valColor(r.sigma2_pct_change)}`}>{r.sigma2_pct_change != null ? `${fmtNum(r.sigma2_pct_change, 1)}%` : '--'}</td>

                  {/* Whales */}
                  <td className="px-1 py-1 text-gray-300">{wCnt ?? '--'}</td>
                  <td className={`px-1 py-1 ${bullColor(wBull)}`}>
                    {hasW ? `${Math.round(wBull)}%` : '--'}
                  </td>
                  <td className="px-1 py-1 text-gray-400">
                    {hasW && toN(wDte) != null ? Math.round(wDte) : '--'}
                  </td>
                  <td className="px-1 py-1 text-gray-300">{fmtDollar(wPrem)}</td>
                  <td className="px-1 py-1 text-gray-300">{fmtDollar(wLargest)}</td>

                  {/* ETrade */}
                  <td className="px-1 py-1 text-gray-400">{fmtRatio(etCvr, 1)}</td>
                  <td className="px-1 py-1 text-gray-300">{fmtDollar(etDollar)}</td>

                  {/* Score — plain number, no color interpretation */}
                  <td className="px-1 py-1 text-gray-300">
                    {toN(score) != null ? Math.round(score) : '--'}
                  </td>

                  {/* Direction badges */}
                  <td className="px-1 py-1 text-center"><DirBadge val={r.directions?.['1D']} /></td>
                  <td className="px-1 py-1 text-center"><DirBadge val={r.directions?.['3D']} /></td>
                  <td className="px-1 py-1 text-center"><DirBadge val={r.directions?.['5D']} /></td>

                  {/* Flags */}
                  <td className="px-1 py-1"><AlertBadges flags={r.exhaustion_flags ?? r.flags} /></td>
                </tr>
                {expandedSymbol === r.symbol && expandedContent && (
                  <tr>
                    <td colSpan={28} className="bg-gray-900/80 p-0">{expandedContent}</td>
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
