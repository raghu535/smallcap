import { useState, useMemo, Fragment } from 'react'
import { useNavigate } from 'react-router-dom'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtPrice, fmtNum, fmtInt, fmtDollar, valColor, bullColor } from '../utils/format'

function firstDefined(...vals) {
  for (const v of vals) {
    if (v !== null && v !== undefined) return v
  }
  return undefined
}

export default function EtradeDash() {
  const navigate = useNavigate()
  const [date, setDate] = useState('')
  const [minCvr, setMinCvr] = useState('')
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState(null)
  const [strikes, setStrikes] = useState([])
  const [strikesLoading, setStrikesLoading] = useState(false)
  const [sortCol, setSortCol] = useState('max_cvr')
  const [sortAsc, setSortAsc] = useState(false)
  const [strikeSortCol, setStrikeSortCol] = useState('cvr')
  const [strikeSortAsc, setStrikeSortAsc] = useState(false)

  const { data: datesData } = useApi(() => api.etradeDates(), [])
  const dates = datesData?.dates || []
  const selectedDate = date || (dates.length > 0 ? dates[0] : '')

  const { data, loading } = useApi(
    () => selectedDate ? api.etradeDashboard(selectedDate) : Promise.resolve(null),
    [selectedDate]
  )

  // Also fetch trends to cross-reference net premium data
  const { data: trendsRaw } = useApi(() => api.trends(), [])

  // Build lookup map from trends
  const trendMap = useMemo(() => {
    if (!trendsRaw) return {}
    const list = Array.isArray(trendsRaw) ? trendsRaw : (trendsRaw.items || trendsRaw.symbols || trendsRaw.data || [])
    const map = {}
    list.forEach(r => { if (r.symbol) map[r.symbol] = r })
    return map
  }, [trendsRaw])

  const symbols = data?.symbols || []

  // Merge etrade data with flow data
  const mergedSymbols = useMemo(() => {
    return symbols.map(s => {
      const flow = trendMap[s.symbol] || {}
      return {
        ...s,
        net_premium: Number(flow.net_premium) || ((Number(flow.mc_call_premium || 0)) - (Number(flow.mc_put_premium || 0))),
        mc_call_premium: Number(flow.mc_call_premium) || 0,
        mc_put_premium: Number(flow.mc_put_premium) || 0,
        premium_imbalance: flow.premium_imbalance,
        delta_conviction: flow.delta_conviction,
        volume_spike: flow.volume_spike,
        uw_whale_count: flow.uw_whale_count,
        uw_bullish_pct: flow.uw_bullish_pct,
        combined_score: flow.combined_score,
      }
    })
  }, [symbols, trendMap])

  // Stats
  const totalVol = mergedSymbols.reduce((a, s) => a + (firstDefined(s.total_option_volume, s.total_opt_vol, s.option_volume) ?? 0), 0)
  const totalDollar = mergedSymbols.reduce((a, s) => a + (firstDefined(s.total_dollar_volume, s.total_dollar_vol, s.dollar_volume) ?? 0), 0)
  const totalNetPrem = mergedSymbols.reduce((a, s) => a + (s.net_premium || 0), 0)
  const totalCallPrem = mergedSymbols.reduce((a, s) => a + (s.mc_call_premium || 0), 0)
  const totalPutPrem = mergedSymbols.reduce((a, s) => a + (s.mc_put_premium || 0), 0)
  const avgCvr = mergedSymbols.length > 0
    ? mergedSymbols.reduce((a, s) => a + (firstDefined(s.avg_call_volume_ratio, s.avg_cvr) ?? 0), 0) / mergedSymbols.length : 0
  const topCvr = mergedSymbols.reduce((a, s) => Math.max(a, firstDefined(s.max_call_volume_ratio, s.max_cvr, s.avg_call_volume_ratio) ?? 0), 0)

  // Filtered
  const filtered = useMemo(() => {
    let rows = mergedSymbols
    if (minCvr) rows = rows.filter(r => (firstDefined(r.max_call_volume_ratio, r.max_cvr, r.avg_call_volume_ratio) ?? 0) >= Number(minCvr))
    if (search) rows = rows.filter(r => r.symbol?.includes(search))
    return rows
  }, [mergedSymbols, minCvr, search])

  function colVal(r, col) {
    if (col === 'max_cvr') return firstDefined(r.max_call_volume_ratio, r.max_cvr, r.avg_call_volume_ratio)
    if (col === 'avg_cvr') return firstDefined(r.avg_call_volume_ratio, r.avg_cvr)
    if (col === 'option_volume') return firstDefined(r.total_option_volume, r.total_opt_vol, r.option_volume)
    if (col === 'dollar_volume') return firstDefined(r.total_dollar_volume, r.total_dollar_vol, r.dollar_volume)
    if (col === 'price') return firstDefined(r.price, r.last_price)
    return r[col]
  }

  const sorted = useMemo(() => {
    if (!filtered.length) return []
    return [...filtered].sort((a, b) => {
      const va = colVal(a, sortCol) ?? 0
      const vb = colVal(b, sortCol) ?? 0
      const na = Number(va), nb = Number(vb)
      if (Number.isFinite(na) && Number.isFinite(nb)) return sortAsc ? na - nb : nb - na
      return sortAsc ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va))
    })
  }, [filtered, sortCol, sortAsc])

  const sortedStrikes = useMemo(() => {
    if (!strikes.length) return []
    return [...strikes].sort((a, b) => {
      const av = strikeSortCol === 'cvr' ? firstDefined(a.cvr, a.call_volume_ratio) :
        strikeSortCol === 'dollar_volume' ? firstDefined(a.dollar_volume, a.option_dollar_volume) :
        strikeSortCol === 'type' ? firstDefined(a.type, a.option_type) :
        strikeSortCol === 'oi' ? firstDefined(a.open_interest, a.oi) : a[strikeSortCol]
      const bv = strikeSortCol === 'cvr' ? firstDefined(b.cvr, b.call_volume_ratio) :
        strikeSortCol === 'dollar_volume' ? firstDefined(b.dollar_volume, b.option_dollar_volume) :
        strikeSortCol === 'type' ? firstDefined(b.type, b.option_type) :
        strikeSortCol === 'oi' ? firstDefined(b.open_interest, b.oi) : b[strikeSortCol]
      const na = Number(av), nb = Number(bv)
      if (Number.isFinite(na) && Number.isFinite(nb)) return strikeSortAsc ? na - nb : nb - na
      return strikeSortAsc ? String(av ?? '').localeCompare(String(bv ?? '')) : String(bv ?? '').localeCompare(String(av ?? ''))
    })
  }, [strikes, strikeSortCol, strikeSortAsc])

  function toggleSort(col) {
    if (sortCol === col) setSortAsc(a => !a)
    else { setSortCol(col); setSortAsc(false) }
  }

  function toggleStrikeSort(col) {
    if (strikeSortCol === col) setStrikeSortAsc(a => !a)
    else { setStrikeSortCol(col); setStrikeSortAsc(false) }
  }

  const TH = ({ col, children, align = 'left' }) => (
    <th className={`px-2 py-2 text-${align} text-xs text-gray-400 cursor-pointer hover:text-gray-200 select-none whitespace-nowrap`}
        onClick={() => toggleSort(col)}>
      {children}{sortCol === col && <span className="ml-1">{sortAsc ? '▲' : '▼'}</span>}
    </th>
  )

  const STH = ({ col, children }) => (
    <th className="text-left py-1 text-gray-500 cursor-pointer hover:text-gray-300 select-none whitespace-nowrap"
        onClick={() => toggleStrikeSort(col)}>
      {children}{strikeSortCol === col && <span className="ml-1">{strikeSortAsc ? '▲' : '▼'}</span>}
    </th>
  )

  async function handleExpand(sym) {
    if (expanded === sym) { setExpanded(null); return }
    setExpanded(sym)
    setStrikesLoading(true)
    try {
      const res = await api.etradeStrikes(sym, selectedDate)
      setStrikes(res?.strikes || [])
    } catch { setStrikes([]) }
    finally { setStrikesLoading(false) }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <h1 className="text-lg font-bold text-gray-200">E*Trade Dashboard</h1>
        <select value={selectedDate} onChange={e => setDate(e.target.value)}
          className="bg-gray-800 border border-gray-700 text-gray-200 text-sm rounded px-2 py-1">
          {dates.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      {/* Stat cards — now includes cumulative premium */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2">
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-2">
          <div className="text-[10px] text-gray-500">Symbols</div>
          <div className="text-sm font-bold text-gray-200">{mergedSymbols.length}</div>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-2">
          <div className="text-[10px] text-gray-500">Total Volume</div>
          <div className="text-sm font-bold text-gray-200">{fmtInt(totalVol)}</div>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-2">
          <div className="text-[10px] text-gray-500">Total $ Vol</div>
          <div className="text-sm font-bold text-gray-200">{fmtDollar(totalDollar)}</div>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-2">
          <div className="text-[10px] text-gray-500">Avg CVR</div>
          <div className="text-sm font-bold text-gray-200">{fmtNum(avgCvr, 1)}</div>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-2">
          <div className="text-[10px] text-gray-500">Top CVR</div>
          <div className="text-sm font-bold text-emerald-400">{fmtNum(topCvr, 1)}</div>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-2">
          <div className="text-[10px] text-gray-500">Net Premium</div>
          <div className={`text-sm font-bold ${valColor(totalNetPrem)}`}>{fmtDollar(totalNetPrem)}</div>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-2">
          <div className="text-[10px] text-gray-500">Total Call$</div>
          <div className="text-sm font-bold text-emerald-400">{fmtDollar(totalCallPrem)}</div>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-2">
          <div className="text-[10px] text-gray-500">Total Put$</div>
          <div className="text-sm font-bold text-red-400">{fmtDollar(totalPutPrem)}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3">
        <input type="number" placeholder="Min CVR" value={minCvr}
          onChange={e => setMinCvr(e.target.value)}
          className="bg-gray-800 border border-gray-700 text-gray-200 text-xs rounded px-2 py-1 w-24" />
        <input type="text" placeholder="Symbol..." value={search}
          onChange={e => setSearch(e.target.value.toUpperCase())}
          className="bg-gray-800 border border-gray-700 text-gray-200 text-xs rounded px-2 py-1 w-24" />
        <span className="text-xs text-gray-500">{filtered.length} symbols</span>
      </div>

      {/* Table — E*Trade data + flow data merged */}
      {loading ? (
        <div className="text-center py-12 text-gray-500">Loading E*Trade data...</div>
      ) : sorted.length === 0 ? (
        <div className="text-center py-12 text-gray-500">No E*Trade data</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-900/50">
              <tr>
                <TH col="symbol">Symbol</TH>
                <TH col="option_volume">Opt Vol</TH>
                <TH col="dollar_volume">$ Vol</TH>
                <TH col="max_cvr">Max CVR</TH>
                <TH col="avg_cvr">Avg CVR</TH>
                <TH col="calls">Calls</TH>
                <TH col="puts">Puts</TH>
                <TH col="avg_dte">DTE</TH>
                <TH col="price">Price</TH>
                <TH col="net_premium" align="right">Net Prem</TH>
                <TH col="mc_call_premium" align="right">Call$</TH>
                <TH col="mc_put_premium" align="right">Put$</TH>
                <TH col="premium_imbalance">PI</TH>
                <TH col="delta_conviction">DC</TH>
                <TH col="volume_spike">Vol Spike</TH>
                <TH col="uw_whale_count">Whales</TH>
                <TH col="uw_bullish_pct">Bull%</TH>
                <TH col="combined_score">Score</TH>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/50">
              {sorted.map(r => (
                <Fragment key={r.symbol}>
                  <tr className="hover:bg-gray-800/30 cursor-pointer" onClick={() => handleExpand(r.symbol)}>
                    <td className="px-2 py-1.5 font-bold text-white">
                      <span className="hover:text-emerald-400 cursor-pointer"
                            onClick={e => { e.stopPropagation(); navigate(`/symbol/${r.symbol}`) }}>
                        {r.symbol}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtInt(firstDefined(r.total_option_volume, r.total_opt_vol, r.option_volume))}</td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtDollar(firstDefined(r.total_dollar_volume, r.total_dollar_vol, r.dollar_volume))}</td>
                    <td className="px-2 py-1.5 text-emerald-400 font-medium">{fmtNum(firstDefined(r.max_call_volume_ratio, r.max_cvr), 1)}</td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtNum(firstDefined(r.avg_call_volume_ratio, r.avg_cvr), 1)}</td>
                    <td className="px-2 py-1.5 text-emerald-400">{r.calls ?? '--'}</td>
                    <td className="px-2 py-1.5 text-red-400">{r.puts ?? '--'}</td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtNum(r.avg_dte, 0)}</td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtPrice(firstDefined(r.price, r.last_price))}</td>
                    <td className={`px-2 py-1.5 text-right font-medium ${valColor(r.net_premium)}`}>{fmtDollar(r.net_premium)}</td>
                    <td className="px-2 py-1.5 text-right text-emerald-400">{fmtDollar(r.mc_call_premium)}</td>
                    <td className="px-2 py-1.5 text-right text-red-400">{fmtDollar(r.mc_put_premium)}</td>
                    <td className={`px-2 py-1.5 ${valColor(r.premium_imbalance)}`}>{fmtNum(r.premium_imbalance, 2)}</td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtNum(r.delta_conviction, 2)}</td>
                    <td className="px-2 py-1.5 text-gray-300">{r.volume_spike != null ? `${fmtNum(r.volume_spike, 1)}x` : '--'}</td>
                    <td className="px-2 py-1.5 text-gray-300">{r.uw_whale_count ?? '--'}</td>
                    <td className={`px-2 py-1.5 ${bullColor(r.uw_bullish_pct)}`}>
                      {r.uw_bullish_pct != null ? `${Math.round(r.uw_bullish_pct)}%` : '--'}
                    </td>
                    <td className="px-2 py-1.5 text-gray-300">{r.combined_score != null ? Math.round(r.combined_score) : '--'}</td>
                  </tr>
                  {expanded === r.symbol && (
                    <tr key={`${r.symbol}-exp`} className="bg-gray-800/30">
                      <td colSpan={18} className="px-4 py-3">
                        {strikesLoading ? (
                          <div className="text-gray-500 text-xs">Loading strikes...</div>
                        ) : strikes.length === 0 ? (
                          <div className="text-gray-500 text-xs">No strike data</div>
                        ) : (
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="text-gray-500">
                                <STH col="strike">Strike</STH>
                                <STH col="expiry">Expiry</STH>
                                <STH col="type">Type</STH>
                                <STH col="trade_price">Trade Price</STH>
                                <STH col="volume">Volume</STH>
                                <STH col="oi">OI</STH>
                                <STH col="dollar_volume">$ Vol</STH>
                                <STH col="dte">DTE</STH>
                                <STH col="cvr">CVR</STH>
                              </tr>
                            </thead>
                            <tbody>
                              {sortedStrikes.map((s, i) => (
                                <tr key={i} className="border-t border-gray-700/30">
                                  <td className="py-1 text-gray-300">{fmtPrice(s.strike)}</td>
                                  <td className="py-1 text-gray-400">{s.expiry}</td>
                                  <td className={`py-1 font-medium ${((firstDefined(s.type, s.option_type) || '').toLowerCase() === 'call') ? 'text-emerald-400' : 'text-red-400'}`}>
                                    {firstDefined(s.type, s.option_type)}
                                  </td>
                                  <td className="py-1 text-gray-300">{fmtPrice(s.trade_price)}</td>
                                  <td className="py-1 text-gray-300">{fmtInt(s.volume)}</td>
                                  <td className="py-1 text-gray-300">{fmtInt(firstDefined(s.open_interest, s.oi))}</td>
                                  <td className="py-1 text-gray-300">{fmtDollar(firstDefined(s.dollar_volume, s.option_dollar_volume))}</td>
                                  <td className="py-1 text-gray-300">{s.dte}</td>
                                  <td className="py-1 text-emerald-400 font-medium">{fmtNum(firstDefined(s.cvr, s.call_volume_ratio), 1)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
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
