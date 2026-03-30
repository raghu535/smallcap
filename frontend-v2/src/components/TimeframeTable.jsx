import { useMemo, useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useChart } from '../context/ChartContext'
import { fmtDollar, fmtNum, fmtPrice, valColor, bullColor } from '../utils/format'

/**
 * TimeframeTable — Cumulative multi-day flow data with trend arrows
 * For 1D: shows today's data + trend vs yesterday
 * For 3D/5D/10D/1M/YTD: shows cumulative (summed) flow over the period + trend vs prior period
 * Trend arrows: ▲ = up vs prior period, ▼ = down vs prior period
 */

const TF_DAYS = { '1d': 1, '3d': 3, '5d': 5, '10d': 10, '1m': 21, 'ytd': 63 }

// Trend arrow component
function Trend({ value }) {
  if (value == null || value === 0) return null
  return value > 0
    ? <span className="ml-1 text-emerald-400 text-[9px]">▲</span>
    : <span className="ml-1 text-red-400 text-[9px]">▼</span>
}

function getColumns(tf) {
  const isMulti = TF_DAYS[tf] > 1
  const tag = isMulti ? ' (Σ)' : ''
  const avgTag = isMulti ? ' (avg)' : ''

  return [
    { key: 'symbol',      label: 'Symbol',   align: 'left',  fmt: v => v, noTrend: true },
    { key: 'price',       label: 'Price',    align: 'right', fmt: v => fmtPrice(v), noTrend: true },
    { key: 'price_chg_period', label: `${tf.toUpperCase()} %`,  align: 'right',
      fmt: v => v != null ? `${v > 0 ? '+' : ''}${fmtNum(v, 1)}%` : '--', color: v => valColor(v), noTrend: true },
    { key: 'net_premium', label: `Net Prem${tag}`,
      align: 'right', fmt: v => fmtDollar(v), color: v => valColor(v), trendKey: 'net_premium' },
    { key: 'call_premium', label: `Call$${tag}`,
      align: 'right', fmt: v => fmtDollar(v), trendKey: 'call_premium' },
    { key: 'put_premium',  label: `Put$${tag}`,
      align: 'right', fmt: v => fmtDollar(v), trendKey: 'put_premium' },
    { key: 'call_delta',   label: `Call Δ${tag}`,
      align: 'right', fmt: v => fmtDollar(v), trendKey: 'call_delta' },
    { key: 'put_delta',    label: `Put Δ${tag}`,
      align: 'right', fmt: v => fmtDollar(v), trendKey: 'put_delta' },
    { key: 'pi',           label: `PI${avgTag}`,
      align: 'right', fmt: v => fmtNum(v, 2), color: v => valColor(v), trendKey: 'pi' },
    { key: 'dc',           label: `DC${avgTag}`,
      align: 'right', fmt: v => fmtNum(v, 2), trendKey: 'dc' },
    { key: 'vol_spike',    label: `Vol${avgTag}`,
      align: 'right', fmt: v => v != null ? fmtNum(v, 1) + 'x' : '--', trendKey: 'vol_spike' },
    { key: 'whales',       label: `Whales${tag}`,
      align: 'right', fmt: v => v ?? '--', trendKey: 'whales' },
    { key: 'bull_pct',     label: `Bull%${avgTag}`,
      align: 'right', fmt: v => v != null ? `${Math.round(v)}%` : '--', color: v => bullColor(v), trendKey: 'bull_pct' },
    { key: 'whale_premium', label: `Whale$${tag}`,
      align: 'right', fmt: v => fmtDollar(v), trendKey: 'whale_premium' },
    { key: 'avg_dte',      label: 'DTE',      align: 'right', fmt: v => v != null ? Math.round(v) : '--', noTrend: true },
    { key: 'et_cvr',       label: `ET CVR${avgTag}`,
      align: 'right', fmt: v => v != null ? fmtNum(v, 1) : '--', trendKey: 'et_cvr' },
    { key: 'et_dollar_vol', label: `ET Vol$${tag}`,
      align: 'right', fmt: v => fmtDollar(v), trendKey: 'et_dollar_vol' },
    // Score
    { key: 'score',  label: `Score${avgTag}`,
      align: 'right', fmt: v => v != null ? fmtNum(v, 1) : '--', trendKey: 'score' },
  ]
}

export default function TimeframeTable({ rows = [], timeframe = '1d' }) {
  const navigate = useNavigate()
  const { openChart } = useChart()
  const [sortCol, setSortCol] = useState('net_premium')
  const [sortAsc, setSortAsc] = useState(false)
  const [search, setSearch] = useState('')
  const [cumData, setCumData] = useState(null)
  const [cumLoading, setCumLoading] = useState(false)

  const days = TF_DAYS[timeframe] || 1
  const columns = useMemo(() => getColumns(timeframe), [timeframe])

  // Fetch cumulative data for ALL timeframes (including 1D for trend comparison)
  useEffect(() => {
    setCumLoading(true)
    api.cumulative(days)
      .then(data => setCumData(data))
      .catch(() => setCumData(null))
      .finally(() => setCumLoading(false))
  }, [days])

  // Use cumulative data when available (all timeframes including 1D)
  // Falls back to raw trend rows if cumulative endpoint hasn't loaded
  const mapped = useMemo(() => {
    if (cumData?.symbols) {
      return cumData.symbols
    }

    // Fallback: map from raw trend rows
    return rows.map(r => ({
      symbol: r.symbol,
      price: r.price,
      pct_change: r.pct_change,
      price_chg_period: r.pct_change,
      net_premium: Number(r.net_premium) || (Number(r.mc_call_premium || 0) - Number(r.mc_put_premium || 0)),
      call_premium: Number(r.mc_call_premium) || 0,
      put_premium: Number(r.mc_put_premium) || 0,
      call_delta: Number(r.mc_call_delta) || r.call_delta || 0,
      put_delta: Number(r.mc_put_delta) || r.put_delta || 0,
      pi: Number(r.premium_imbalance) || 0,
      dc: Number(r.delta_conviction) || 0,
      vol_spike: r.volume_spike,
      whales: r.uw_whale_count ?? r.whale_count ?? 0,
      bull_pct: (Number(r.uw_whale_count || r.whale_count || 0) > 0) ? Number(r.uw_bullish_pct ?? r.whale_bull_pct ?? 0) : null,
      whale_premium: r.uw_total_premium,
      avg_dte: r.uw_avg_dte ?? r.whale_avg_dte,
      et_cvr: r.et_max_call_vol_ratio,
      et_dollar_vol: r.et_total_dollar_volume,
      score: Number(r.combined_score) || 0,
      trends: null,
    }))
  }, [rows, cumData])

  const filtered = useMemo(() => {
    let data = mapped
    if (search) {
      const q = search.toUpperCase()
      data = data.filter(r => r.symbol?.includes(q))
    }
    return [...data].sort((a, b) => {
      let va = a[sortCol], vb = b[sortCol]
      if (sortCol === 'net_premium' && !sortAsc) {
        va = Math.abs(va || 0); vb = Math.abs(vb || 0)
      }
      const na = Number(va), nb = Number(vb)
      if (Number.isFinite(na) && Number.isFinite(nb)) return sortAsc ? na - nb : nb - na
      return sortAsc ? String(va ?? '').localeCompare(String(vb ?? '')) : String(vb ?? '').localeCompare(String(va ?? ''))
    })
  }, [mapped, sortCol, sortAsc, search])

  function toggleSort(col) {
    if (sortCol === col) setSortAsc(v => !v)
    else { setSortCol(col); setSortAsc(false) }
  }

  const isLoading = cumLoading && !cumData

  return (
    <div>
      <div className="flex items-center justify-between mb-3 gap-3">
        <div className="text-xs text-gray-500">
          {filtered.length} symbols
          {days > 1 && cumData?.period && (
            <span className="ml-2 text-gray-600">
              Period: {cumData.period} ({cumData.symbols?.[0]?.data_days || days} trading days)
              {cumData.prior_period && <> | vs prior: {cumData.prior_period}</>}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {days > 1 && (
            <span className="text-[10px] text-gray-600">
              Σ = cumulative sum &nbsp; avg = period average &nbsp;
              <span className="text-emerald-400">▲</span> up vs prior &nbsp;
              <span className="text-red-400">▼</span> down vs prior
            </span>
          )}
          <input
            type="text" placeholder="Search symbol..." value={search}
            onChange={e => setSearch(e.target.value)}
            className="bg-gray-800 border border-gray-700 rounded px-2 py-1 text-xs text-white w-32"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-12 text-gray-500">Loading {days}-day cumulative data...</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-900/50 sticky top-0 z-10">
              <tr>
                {columns.map(col => (
                  <th key={col.key}
                      className={`px-2 py-2 text-${col.align} text-xs text-gray-400 cursor-pointer hover:text-gray-200 select-none whitespace-nowrap`}
                      onClick={() => toggleSort(col.key)}>
                    {col.label}
                    {sortCol === col.key && <span className="ml-1">{sortAsc ? '▲' : '▼'}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/50">
              {filtered.map(row => (
                <tr key={row.symbol}
                    className="hover:bg-gray-800/30 cursor-pointer"
                    onClick={() => navigate(`/symbol/${row.symbol}`)}>
                  {columns.map(col => {
                    const val = row[col.key]
                    const colorClass = col.color ? col.color(val) : 'text-gray-300'
                    const trendVal = col.trendKey && row.trends ? row.trends[col.trendKey] : null
                    return (
                      <td key={col.key}
                          className={`px-2 py-1.5 whitespace-nowrap ${col.align === 'right' ? 'text-right' : ''} ${col.key === 'symbol' ? 'font-bold text-white' : colorClass}`}>
                        {col.key === 'symbol'
                          ? <span className="inline-flex items-center gap-1">
                              {val}
                              <button
                                onClick={e => { e.stopPropagation(); openChart(val) }}
                                className="text-gray-500 hover:text-emerald-400 text-[11px] leading-none opacity-60 hover:opacity-100"
                                title={`Chart ${val}`}
                              >
                                <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M1 14h14v1H0V0h1v14zm3-7h2v6H4V7zm3-3h2v9H7V4zm3 5h2v4h-2V9zm3-6h2v10h-2V3z"/></svg>
                              </button>
                            </span>
                          : col.fmt(val)}
                        {col.key !== 'symbol' && !col.noTrend && <Trend value={trendVal} />}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
