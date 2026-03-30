import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtPrice, fmtNum, fmtPct, fmtDollar, valColor, bullColor } from '../utils/format'

const BUCKETS = ['SHORT', 'MEDIUM', 'LONG']

// Raw data columns only — same as WhatsNew, no derived without backtesting proof
const COLUMNS = [
  { key: 'symbol',        label: 'Symbol',    align: 'left',  fmt: v => v },
  { key: 'price',         label: 'Price',     align: 'right', fmt: v => fmtPrice(v) },
  { key: 'pct_change',    label: '%Chg',      align: 'right', fmt: v => v != null ? `${v > 0 ? '+' : ''}${fmtNum(v, 1)}%` : '--', color: v => valColor(v) },
  { key: 'net_premium',   label: 'Net Prem',  align: 'right', fmt: v => fmtDollar(v), color: v => valColor(v) },
  { key: 'call_premium',  label: 'Call$',     align: 'right', fmt: v => fmtDollar(v) },
  { key: 'put_premium',   label: 'Put$',      align: 'right', fmt: v => fmtDollar(v) },
  { key: 'call_delta',    label: 'Call Δ',    align: 'right', fmt: v => fmtDollar(v) },
  { key: 'put_delta',     label: 'Put Δ',     align: 'right', fmt: v => fmtDollar(v) },
  { key: 'pi',            label: 'PI',        align: 'right', fmt: v => fmtNum(v, 2), color: v => valColor(v) },
  { key: 'dc',            label: 'DC',        align: 'right', fmt: v => fmtNum(v, 2) },
  { key: 'volume',        label: 'Vol',       align: 'right', fmt: v => v != null ? Number(v).toLocaleString() : '--' },
  { key: 'whales',        label: 'Whales',    align: 'right', fmt: v => v ?? '--' },
  { key: 'bull_pct',      label: 'Bull%',     align: 'right', fmt: v => v != null ? `${Math.round(v)}%` : '--', color: v => bullColor(v) },
  { key: 'whale_premium', label: 'Whale$',    align: 'right', fmt: v => fmtDollar(v) },
  { key: 'avg_dte',       label: 'DTE',       align: 'right', fmt: v => v != null ? Math.round(v) : '--' },
  { key: 'et_cvr',        label: 'ET CVR',    align: 'right', fmt: v => v != null ? fmtNum(v, 1) : '--' },
  { key: 'et_dollar_vol', label: 'ET Vol$',   align: 'right', fmt: v => fmtDollar(v) },
  { key: 'score',         label: 'Score',     align: 'right', fmt: v => v != null ? fmtNum(v, 1) : '--' },
]

export default function Trades() {
  const navigate = useNavigate()
  const [bucket, setBucket] = useState('MEDIUM')
  const [symbol, setSymbol] = useState('')
  const [sortCol, setSortCol] = useState('net_premium')
  const [sortAsc, setSortAsc] = useState(false)

  const { data, loading } = useApi(
    () => api.swingTrades(bucket),
    [bucket]
  )

  // Also fetch trends to cross-reference raw flow data (swing endpoint lacks premium/delta/whale fields)
  const { data: trendsRaw } = useApi(() => api.trends(), [])

  // Build lookup map from trends
  const trendMap = useMemo(() => {
    if (!trendsRaw) return {}
    const list = Array.isArray(trendsRaw) ? trendsRaw : (trendsRaw.items || trendsRaw.symbols || trendsRaw.data || [])
    const map = {}
    list.forEach(r => { if (r.symbol) map[r.symbol] = r })
    return map
  }, [trendsRaw])

  // Backend returns { buckets: { SHORT: [...], MEDIUM: [...], LONG: [...] }, regime: {...} }
  // Or older format: { data: [...] }
  const rows = useMemo(() => {
    if (!data) return []
    if (data.data) return data.data
    if (data.buckets) {
      const b = data.buckets[bucket]
      if (Array.isArray(b)) return b
      return Object.values(data.buckets).flat()
    }
    if (data.trades) return data.trades
    return []
  }, [data, bucket])
  const regime = data?.regime || {}

  // Map backend fields to clean column keys, merging with trends data for missing fields
  const viewRows = useMemo(() => {
    let filtered = rows
    // Client-side symbol filter
    if (symbol) {
      filtered = filtered.filter(r => r.symbol?.toUpperCase().includes(symbol))
    }
    return filtered.map(r => {
      const flow = trendMap[r.symbol] || {}
      const callPrem = Number(r.mc_call_premium || flow.mc_call_premium) || 0
      const putPrem = Number(r.mc_put_premium || flow.mc_put_premium) || 0
      return {
        symbol: r.symbol,
        price: r.price,
        pct_change: r.pct_change,
        net_premium: Number(r.net_premium) || Number(flow.net_premium) || (callPrem - putPrem),
        call_premium: callPrem,
        put_premium: putPrem,
        call_delta: Number(r.mc_call_delta || flow.mc_call_delta) || 0,
        put_delta: Number(r.mc_put_delta || flow.mc_put_delta) || 0,
        pi: Number(r.premium_imbalance) || 0,
        dc: Number(r.delta_conviction) || 0,
        volume: r.mc_volume ?? flow.mc_volume,
        whales: r.uw_whale_count ?? flow.uw_whale_count ?? 0,
        bull_pct: (() => {
          const wc = r.uw_whale_count ?? flow.uw_whale_count ?? 0
          const bp = r.uw_bullish_pct ?? flow.uw_bullish_pct
          return (wc > 0 && bp != null) ? Number(bp) : null
        })(),
        whale_premium: r.uw_total_premium ?? flow.uw_total_premium,
        avg_dte: r.uw_avg_dte ?? flow.uw_avg_dte,
        et_cvr: r.et_max_call_vol_ratio ?? flow.et_max_call_vol_ratio,
        et_dollar_vol: r.et_total_dollar_volume ?? flow.et_total_dollar_volume,
        score: Number(r.combined_score) || 0,
      }
    })
  }, [rows, trendMap, symbol])

  const sorted = useMemo(() => {
    return [...viewRows].sort((a, b) => {
      let va = a[sortCol], vb = b[sortCol]
      if (sortCol === 'net_premium' && !sortAsc) {
        va = Math.abs(va || 0); vb = Math.abs(vb || 0)
      }
      const na = Number(va), nb = Number(vb)
      if (Number.isFinite(na) && Number.isFinite(nb)) return sortAsc ? na - nb : nb - na
      return sortAsc ? String(va ?? '').localeCompare(String(vb ?? '')) : String(vb ?? '').localeCompare(String(va ?? ''))
    })
  }, [viewRows, sortCol, sortAsc])

  function toggleSort(col) {
    if (sortCol === col) setSortAsc(v => !v)
    else { setSortCol(col); setSortAsc(false) }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-gray-200">Swing Trades</h1>

      {/* Regime - raw numbers only */}
      {regime.regime && (
        <div className="flex gap-4 text-xs text-gray-400">
          <span>Regime: <span className="text-white font-medium">{regime.regime}</span></span>
          <span>Breadth: <span className="text-white">{fmtNum(regime.breadth_pct ?? regime.breadth, 1)}%</span></span>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1">
          {BUCKETS.map(b => (
            <button key={b} onClick={() => setBucket(b)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                bucket === b ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-gray-800/50 text-gray-400 border border-gray-700/50 hover:text-gray-200'
              }`}>
              {b} ({rows.length === 0 ? '...' : bucket === b ? viewRows.length : ''})
            </button>
          ))}
        </div>

        <input type="text" placeholder="Search symbol..." value={symbol}
          onChange={e => setSymbol(e.target.value.toUpperCase())}
          className="bg-gray-800 border border-gray-700 text-gray-200 text-xs rounded px-2 py-1 w-32" />

        <span className="text-xs text-gray-500">{viewRows.length} trades</span>
      </div>

      {/* Table */}
      {loading ? (
        <div className="text-center py-12 text-gray-500">Loading trades...</div>
      ) : sorted.length === 0 ? (
        <div className="text-center py-12 text-gray-500">No trades found for {bucket} bucket</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-900/50 sticky top-0 z-10">
              <tr>
                {COLUMNS.map(col => (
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
              {sorted.map(row => (
                <tr key={row.symbol}
                    className="hover:bg-gray-800/30 cursor-pointer"
                    onClick={() => navigate(`/symbol/${row.symbol}`)}>
                  {COLUMNS.map(col => {
                    const val = row[col.key]
                    const colorClass = col.color ? col.color(val) : 'text-gray-300'
                    return (
                      <td key={col.key}
                          className={`px-2 py-1.5 whitespace-nowrap ${col.align === 'right' ? 'text-right' : ''} ${col.key === 'symbol' ? 'font-bold text-white' : colorClass}`}>
                        {col.fmt(val)}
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
