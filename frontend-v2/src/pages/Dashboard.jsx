import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { useChart } from '../context/ChartContext'
import { fmtDollar, fmtNum, fmtPrice, fmtPct, fmtRatio, valColor, bullColor } from '../utils/format'

export default function Dashboard() {
  const navigate = useNavigate()
  const { openChart } = useChart()
  const { data: trendsRaw } = useApi(() => api.trends(), [])
  const [sortCol, setSortCol] = useState('net_premium')
  const [sortAsc, setSortAsc] = useState(false)

  const items = useMemo(() => {
    const list = Array.isArray(trendsRaw) ? trendsRaw : (trendsRaw?.items || trendsRaw?.symbols || trendsRaw?.data || [])
    return list.map(r => ({
      ...r,
      net_premium: Number(r.net_premium) || (Number(r.mc_call_premium || 0) - Number(r.mc_put_premium || 0)),
      net_call: Number(r.mc_call_premium) || 0,
      net_put: Number(r.mc_put_premium) || 0,
    }))
  }, [trendsRaw])

  // Sorted items for table
  const sortedItems = useMemo(() => {
    if (!items.length) return []
    return [...items].sort((a, b) => {
      const va = Number(a[sortCol]) || 0
      const vb = Number(b[sortCol]) || 0
      return sortAsc ? va - vb : vb - va
    })
  }, [items, sortCol, sortAsc])

  // Net Impact Chart: top 10 positive + top 10 negative by net_premium
  const chartData = useMemo(() => {
    if (!items.length) return { positive: [], negative: [], maxAbs: 1 }
    const sorted = [...items].sort((a, b) => b.net_premium - a.net_premium)
    const positive = sorted.filter(r => r.net_premium > 0).slice(0, 10)
    const negative = sorted.filter(r => r.net_premium < 0).slice(-10).reverse()
    const allForChart = [...positive, ...negative]
    const maxAbs = Math.max(...allForChart.map(r => Math.abs(r.net_premium)), 1)
    return { positive, negative, maxAbs }
  }, [items])

  function toggleSort(col) {
    if (sortCol === col) setSortAsc(a => !a)
    else { setSortCol(col); setSortAsc(false) }
  }

  const TH = ({ col, children, align = 'left' }) => (
    <th className={`px-3 py-2 text-${align} text-xs text-gray-400 cursor-pointer hover:text-gray-200 select-none whitespace-nowrap`}
        onClick={() => toggleSort(col)}>
      {children}{sortCol === col && <span className="ml-1">{sortAsc ? '▲' : '▼'}</span>}
    </th>
  )

  return (
    <div className="space-y-6">
      {/* Net Impact Chart */}
      <div className="bg-gray-900/50 rounded-lg p-4 border border-gray-800">
        <h2 className="text-sm font-bold text-gray-300 mb-4">Top Net Impact Chart</h2>
        {chartData.positive.length === 0 && chartData.negative.length === 0 ? (
          <div className="text-gray-500 text-sm">No data</div>
        ) : (
          <div className="space-y-1">
            {/* Positive (bullish) bars */}
            {chartData.positive.map(r => (
              <div key={r.symbol} className="flex items-center gap-2 h-6 cursor-pointer hover:opacity-80"
                   onClick={() => navigate(`/symbol/${r.symbol}`)}>
                <span className="w-14 text-right text-xs text-gray-300 font-bold">{r.symbol}</span>
                <div className="flex-1 flex items-center">
                  <div className="w-1/2" /> {/* spacer for center alignment */}
                  <div
                    className="h-5 bg-emerald-500 rounded-r"
                    style={{ width: `${Math.min(50, (r.net_premium / chartData.maxAbs) * 50)}%` }}
                  />
                </div>
              </div>
            ))}
            {/* Negative (bearish) bars */}
            {chartData.negative.map(r => (
              <div key={r.symbol} className="flex items-center gap-2 h-6 cursor-pointer hover:opacity-80"
                   onClick={() => navigate(`/symbol/${r.symbol}`)}>
                <span className="w-14 text-right text-xs text-gray-300 font-bold">{r.symbol}</span>
                <div className="flex-1 flex items-center justify-end">
                  <div
                    className="h-5 bg-red-500 rounded-l"
                    style={{ width: `${Math.min(50, (Math.abs(r.net_premium) / chartData.maxAbs) * 50)}%` }}
                  />
                  <div className="w-1/2" /> {/* spacer for center alignment */}
                </div>
              </div>
            ))}
            {/* Axis labels */}
            <div className="flex items-center gap-2 mt-2">
              <span className="w-14" />
              <div className="flex-1 flex justify-between text-xs text-gray-500 px-1">
                <span>-{fmtDollar(chartData.maxAbs)}</span>
                <span>0</span>
                <span>+{fmtDollar(chartData.maxAbs)}</span>
              </div>
            </div>
            <div className="text-center text-xs text-gray-500 mt-1">Net Premiums</div>
          </div>
        )}
      </div>

      {/* Top Tickers by Net Premium */}
      <div>
        <h2 className="text-sm font-bold text-gray-300 mb-2">
          Top Tickers by Net Premium
          <span className="text-gray-500 font-normal ml-2">{items.length} symbols</span>
        </h2>
        {sortedItems.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-900/50">
                <tr>
                  <TH col="symbol">Ticker</TH>
                  <TH col="price">Price</TH>
                  <TH col="pct_change">%Chg</TH>
                  <TH col="net_premium" align="right">Net Premium</TH>
                  <TH col="net_call" align="right">Net Call</TH>
                  <TH col="net_put" align="right">Net Put</TH>
                  <TH col="premium_imbalance">PI</TH>
                  <TH col="mc_call_delta">Call Δ</TH>
                  <TH col="mc_put_delta">Put Δ</TH>
                  <TH col="delta_conviction">DC</TH>
                  <TH col="volume_spike">Vol</TH>
                  <TH col="uw_whale_count">Whales</TH>
                  <TH col="uw_bullish_pct">Bull%</TH>
                  <TH col="uw_avg_dte">DTE</TH>
                  <TH col="uw_total_premium" align="right">Whale Prem</TH>
                  <TH col="combined_score">Score</TH>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/50">
                {sortedItems.map(r => (
                  <tr key={r.symbol} className="hover:bg-gray-800/30 cursor-pointer"
                      onClick={() => navigate(`/symbol/${r.symbol}`)}>
                    <td className="px-3 py-1.5 font-bold text-white">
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
                    <td className="px-3 py-1.5 text-gray-300">{fmtPrice(r.price)}</td>
                    <td className={`px-3 py-1.5 ${valColor(r.pct_change)}`}>{fmtPct(r.pct_change)}</td>
                    <td className={`px-3 py-1.5 text-right font-medium ${valColor(r.net_premium)}`}>{fmtDollar(r.net_premium)}</td>
                    <td className="px-3 py-1.5 text-right text-emerald-400">{fmtDollar(r.net_call)}</td>
                    <td className="px-3 py-1.5 text-right text-red-400">-{fmtDollar(Math.abs(r.net_put))}</td>
                    <td className={`px-3 py-1.5 ${valColor(r.premium_imbalance)}`}>{fmtNum(r.premium_imbalance, 2)}</td>
                    <td className="px-3 py-1.5 text-emerald-400">{fmtDollar(r.mc_call_delta)}</td>
                    <td className="px-3 py-1.5 text-red-400">{fmtDollar(r.mc_put_delta)}</td>
                    <td className="px-3 py-1.5 text-gray-300">{fmtNum(r.delta_conviction, 2)}</td>
                    <td className="px-3 py-1.5 text-gray-300">{fmtRatio(r.volume_spike, 1)}</td>
                    <td className="px-3 py-1.5 text-gray-300">{r.uw_whale_count ?? '--'}</td>
                    <td className={`px-3 py-1.5 ${bullColor(r.uw_bullish_pct)}`}>
                      {r.uw_bullish_pct != null ? `${Math.round(r.uw_bullish_pct)}%` : '--'}
                    </td>
                    <td className="px-3 py-1.5 text-gray-300">{r.uw_avg_dte ? Math.round(r.uw_avg_dte) : '--'}</td>
                    <td className="px-3 py-1.5 text-right text-gray-300">{fmtDollar(r.uw_total_premium)}</td>
                    <td className="px-3 py-1.5 text-gray-300">{r.combined_score ? Math.round(r.combined_score) : '--'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-gray-500 text-sm">Loading...</div>
        )}
      </div>
    </div>
  )
}
