import { useState } from 'react'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtDollar, fmtNum, fmtPct, fmtPrice, fmtRatio, valColor, bullColor } from '../utils/format'

/**
 * DeepView — Full multi-timeframe analysis for a single symbol
 * Premium trend, delta freshness, price performance, whale exits, etrade exits.
 * ALL possible columns — no charts, no buy/sell signals.
 */
export default function DeepView() {
  const [sym, setSym] = useState('')
  const [query, setQuery] = useState('')
  const { data, loading, error, refetch } = useApi(
    () => query ? api.deep(query) : Promise.resolve(null),
    [query]
  )

  function handleSearch(e) {
    e.preventDefault()
    if (sym.trim()) setQuery(sym.trim().toUpperCase())
  }

  return (
    <div className="space-y-4">
      {/* Search bar */}
      <form onSubmit={handleSearch} className="flex gap-2">
        <input
          type="text"
          value={sym}
          onChange={(e) => setSym(e.target.value.toUpperCase())}
          placeholder="Enter symbol (e.g. AMD, AAPL, TSLA)"
          className="bg-gray-800 border border-gray-700 rounded px-3 py-1.5 text-sm text-white w-48 focus:border-emerald-500 outline-none"
        />
        <button type="submit" className="px-4 py-1.5 bg-emerald-500/20 text-emerald-400 rounded text-sm font-medium hover:bg-emerald-500/30">
          Look Up
        </button>
      </form>

      {loading && <div className="text-gray-500 py-4">Loading {query}...</div>}
      {error && <div className="text-red-400 py-4">{error}</div>}
      {data?.error && <div className="text-red-400 py-4">{data.error}</div>}

      {data && !data.error && (
        <div className="space-y-5">
          {/* Header */}
          <div className="flex items-center gap-4">
            <span className="text-xl font-bold text-white">{data.symbol}</span>
            <span className="text-xs text-gray-500">{data.date}</span>
          </div>

          {/* Multi-TF Grid — from smallcap backend "timeframes" object */}
          {/* Backend returns: {TF: {pi:{now,then}, dc:{now,then}, score:{now,then}, volume:{now,then}, price:{now,then}, net_prem:{now,then}}} */}
          {data.timeframes && Object.keys(data.timeframes).length > 0 && (
            <div className="grid grid-cols-2 gap-4">
              {/* Premium by TF */}
              <TfTable title="NET PREMIUM by Timeframe" data={data.timeframes}
                renderRow={(tf, d) => {
                  if (!d) return null
                  const now = d.net_prem?.now ?? 0
                  const then = d.net_prem?.then ?? 0
                  return (
                    <>
                      <td className="px-2 py-1 text-gray-400 font-medium">{tf}</td>
                      <td className={`px-2 py-1 ${valColor(now)}`}>{fmtDollar(now)}</td>
                      <td className={`px-2 py-1 ${valColor(then)}`}>{fmtDollar(then)}</td>
                      <td className={`px-2 py-1 font-medium ${valColor(now - then)}`}>{fmtDollar(now - then)}</td>
                    </>
                  )
                }}
                headers={['TF', 'Now', 'Then', 'Change']}
              />

              {/* PI by TF */}
              <TfTable title="PI (Premium Imbalance) by Timeframe" data={data.timeframes}
                renderRow={(tf, d) => {
                  if (!d) return null
                  const now = d.pi?.now ?? 0
                  const then = d.pi?.then ?? 0
                  return (
                    <>
                      <td className="px-2 py-1 text-gray-400 font-medium">{tf}</td>
                      <td className={`px-2 py-1 ${valColor(now)}`}>{fmtNum(now, 3)}</td>
                      <td className={`px-2 py-1 ${valColor(then)}`}>{fmtNum(then, 3)}</td>
                      <td className={`px-2 py-1 font-medium ${valColor(now - then)}`}>{(now - then) > 0 ? '+' : ''}{fmtNum(now - then, 3)}</td>
                    </>
                  )
                }}
                headers={['TF', 'Now', 'Then', 'Change']}
              />

              {/* DC by TF */}
              <TfTable title="DELTA CONVICTION by Timeframe" data={data.timeframes}
                renderRow={(tf, d) => {
                  if (!d) return null
                  const now = d.dc?.now ?? 0
                  const then = d.dc?.then ?? 0
                  return (
                    <>
                      <td className="px-2 py-1 text-gray-400 font-medium">{tf}</td>
                      <td className="px-2 py-1 text-gray-200">{fmtNum(now, 3)}</td>
                      <td className="px-2 py-1 text-gray-400">{fmtNum(then, 3)}</td>
                      <td className={`px-2 py-1 font-medium ${valColor(now - then)}`}>{(now - then) > 0 ? '+' : ''}{fmtNum(now - then, 3)}</td>
                    </>
                  )
                }}
                headers={['TF', 'Now', 'Then', 'Change']}
              />

              {/* Price by TF */}
              <TfTable title="PRICE PERFORMANCE" data={data.timeframes}
                renderRow={(tf, d) => {
                  if (!d) return null
                  const now = d.price?.now ?? 0
                  const then = d.price?.then ?? 0
                  const ret = then > 0 ? ((now - then) / then) * 100 : 0
                  return (
                    <>
                      <td className="px-2 py-1 text-gray-400 font-medium">{tf}</td>
                      <td className="px-2 py-1 text-gray-200">{fmtPrice(now)}</td>
                      <td className="px-2 py-1 text-gray-400">{fmtPrice(then)}</td>
                      <td className={`px-2 py-1 font-bold ${valColor(ret)}`}>{fmtPct(ret)}</td>
                    </>
                  )
                }}
                headers={['TF', 'Current', 'Past', 'Return']}
              />
            </div>
          )}

          {/* Anomalies — raw data changes detected */}
          {data.recent_anomalies?.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-yellow-400 mb-2">UNUSUAL CHANGES ({data.recent_anomalies.length})</h4>
              <div className="space-y-1">
                {data.recent_anomalies.map((a, i) => (
                  <div key={i} className="flex gap-3 text-xs bg-gray-800/50 border border-gray-700/50 rounded px-3 py-1.5">
                    <span className="text-gray-500">{a.date}</span>
                    <span className="text-gray-300">{(a.flags || []).join(', ') || a.detail || a.type}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Whale Trades */}
          {data.whale_trades?.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-gray-400 mb-2">
                WHALE TRADES ({data.whale_trades.length})
              </h4>
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-gray-900/50 sticky top-0">
                    <tr>
                      <th className="px-2 py-1 text-left text-gray-500">Type</th>
                      <th className="px-2 py-1 text-left text-gray-500">Strike</th>
                      <th className="px-2 py-1 text-left text-gray-500">Premium</th>
                      <th className="px-2 py-1 text-left text-gray-500">Side</th>
                      <th className="px-2 py-1 text-left text-gray-500">DTE</th>
                      <th className="px-2 py-1 text-left text-gray-500">Expiry</th>
                      <th className="px-2 py-1 text-left text-gray-500">Volume</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/30">
                    {data.whale_trades.map((w, i) => (
                      <tr key={i} className="hover:bg-gray-800/20">
                        <td className={`px-2 py-1 ${(w.type || '').toLowerCase().startsWith('c') ? 'text-emerald-400' : 'text-red-400'}`}>
                          {(w.type || w.option_type || '--').toUpperCase()}
                        </td>
                        <td className="px-2 py-1 text-gray-200">${w.strike}</td>
                        <td className="px-2 py-1 text-yellow-400 font-medium">{fmtDollar(w.premium)}</td>
                        <td className={`px-2 py-1 text-xs ${
                          (w.side ?? '').toLowerCase() === 'bullish' || (w.side ?? '').toUpperCase() === 'ASK' ? 'text-emerald-400' :
                          (w.side ?? '').toLowerCase() === 'bearish' || (w.side ?? '').toUpperCase() === 'BID' ? 'text-red-400' : 'text-gray-400'
                        }`}>
                          {w.side ?? '--'}
                        </td>
                        <td className={`px-2 py-1 font-bold ${
                          (toNumOrNull(w.dte) ?? 999) <= 7 ? 'text-red-400' :
                          (toNumOrNull(w.dte) ?? 999) <= 30 ? 'text-yellow-400' :
                          'text-gray-300'
                        }`}>{toNumOrNull(w.dte) != null ? `${w.dte}d` : '--'}</td>
                        <td className="px-2 py-1 text-gray-400">{w.expiry}</td>
                        <td className="px-2 py-1 text-gray-300">{w.volume ?? '--'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* E*Trade Strikes */}
          {data.et_strikes?.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-gray-400 mb-2">
                E*TRADE STRIKES ({data.et_strikes.length})
              </h4>
              <div className="overflow-x-auto max-h-48 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-gray-900/50 sticky top-0">
                    <tr>
                      <th className="px-2 py-1 text-left text-gray-500">Strike</th>
                      <th className="px-2 py-1 text-left text-gray-500">Type</th>
                      <th className="px-2 py-1 text-left text-gray-500">Volume</th>
                      <th className="px-2 py-1 text-left text-gray-500">$ Volume</th>
                      <th className="px-2 py-1 text-left text-gray-500">Expiry</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/30">
                    {data.et_strikes.map((e, i) => (
                      <tr key={i} className="hover:bg-gray-800/20">
                        <td className="px-2 py-1 text-gray-200">${e.strike}</td>
                        <td className={`px-2 py-1 ${(e.type || '').toLowerCase().startsWith('c') ? 'text-emerald-400' : 'text-red-400'}`}>
                          {(e.type || e.option_type || '--').toUpperCase()}
                        </td>
                        <td className="px-2 py-1 text-gray-300">{e.volume ?? '--'}</td>
                        <td className="px-2 py-1 text-gray-300">{fmtDollar(e.dollar_volume)}</td>
                        <td className="px-2 py-1 text-gray-400">{e.expiry ?? '--'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Full Daily History — ALL columns */}
          {(data.history || data.daily_history)?.length > 0 && (() => {
            const historyData = data.history || data.daily_history || []
            return (
            <div>
              <h4 className="text-xs font-bold text-gray-400 mb-2">
                RAW DAILY HISTORY ({historyData.length} days)
              </h4>
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-gray-900/50 sticky top-0">
                    <tr>
                      <th className="px-1 py-1 text-left text-gray-500">Date</th>
                      <th className="px-1 py-1 text-left text-gray-500">Price</th>
                      <th className="px-1 py-1 text-left text-gray-500">%Chg</th>
                      <th className="px-1 py-1 text-left text-gray-500">CallPrem</th>
                      <th className="px-1 py-1 text-left text-gray-500">PutPrem</th>
                      <th className="px-1 py-1 text-left text-gray-500">NetPrem</th>
                      <th className="px-1 py-1 text-left text-gray-500">PI</th>
                      <th className="px-1 py-1 text-left text-gray-500">CallΔ</th>
                      <th className="px-1 py-1 text-left text-gray-500">PutΔ</th>
                      <th className="px-1 py-1 text-left text-gray-500">DC</th>
                      <th className="px-1 py-1 text-left text-gray-500">CallΓ</th>
                      <th className="px-1 py-1 text-left text-gray-500">PutΓ</th>
                      <th className="px-1 py-1 text-left text-gray-500">σ2</th>
                      <th className="px-1 py-1 text-left text-gray-500">Vol</th>
                      <th className="px-1 py-1 text-left text-gray-500">Score</th>
                      <th className="px-1 py-1 text-left text-gray-500">Whales</th>
                      <th className="px-1 py-1 text-left text-gray-500">Bull%</th>
                      <th className="px-1 py-1 text-left text-gray-500">AvgDTE</th>
                      <th className="px-1 py-1 text-left text-gray-500">WhalePrem</th>
                      <th className="px-1 py-1 text-left text-gray-500">Flags</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/20">
                    {historyData.map((h) => {
                      const cp = toNumOrNull(h.mc_call_premium)
                      const pp = toNumOrNull(h.mc_put_premium)
                      const net = cp !== null || pp !== null ? (cp ?? 0) - (pp ?? 0) : null
                      const score = toNumOrNull(h.combined_score)
                      return (
                        <tr key={h.upload_date} className="hover:bg-gray-800/20">
                          <td className="px-1 py-0.5 text-gray-400">{h.upload_date?.slice(5)}</td>
                          <td className="px-1 py-0.5 text-gray-200">{fmtPrice(h.price)}</td>
                          <td className={`px-1 py-0.5 ${valColor(h.pct_change)}`}>{fmtPct(h.pct_change)}</td>
                          <td className="px-1 py-0.5 text-emerald-400">{fmtDollar(cp)}</td>
                          <td className="px-1 py-0.5 text-red-400">{fmtDollar(pp)}</td>
                          <td className={`px-1 py-0.5 font-medium ${valColor(net)}`}>{fmtDollar(net)}</td>
                          <td className={`px-1 py-0.5 ${valColor(h.premium_imbalance)}`}>{fmtNum(h.premium_imbalance, 2)}</td>
                          <td className="px-1 py-0.5 text-emerald-400">{fmtNum(h.mc_call_delta, 2)}</td>
                          <td className="px-1 py-0.5 text-red-400">{fmtNum(h.mc_put_delta, 2)}</td>
                          <td className="px-1 py-0.5 text-gray-200">{fmtNum(h.delta_conviction, 2)}</td>
                          <td className="px-1 py-0.5 text-gray-300">{fmtDollar(h.mc_call_gamma)}</td>
                          <td className="px-1 py-0.5 text-gray-300">{fmtDollar(h.mc_put_gamma)}</td>
                          <td className="px-1 py-0.5 text-gray-300">{fmtPct(h.sigma2_pct_change)}</td>
                          <td className="px-1 py-0.5 text-gray-300">{fmtRatio(h.volume_spike, 1)}</td>
                          <td className="px-1 py-0.5 text-gray-200">{score != null ? Math.round(score) : '--'}</td>
                          <td className="px-1 py-0.5 text-gray-300">{h.uw_whale_count ?? '--'}</td>
                          <td className={`px-1 py-0.5 ${bullColor(h.uw_bullish_pct)}`}>
                            {h.uw_bullish_pct != null && h.uw_whale_count > 0 ? `${Math.round(h.uw_bullish_pct)}%` : '--'}
                          </td>
                          <td className="px-1 py-0.5 text-gray-400">{h.uw_avg_dte ?? '--'}</td>
                          <td className="px-1 py-0.5 text-gray-300">{fmtDollar(h.uw_total_premium)}</td>
                          <td className="px-1 py-0.5 text-gray-500 text-[10px]">{h.exhaustion_flags || ''}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            )
          })()}
        </div>
      )}
    </div>
  )
}

/** Helper: TF comparison table */
function TfTable({ title, data, renderRow, headers }) {
  if (!data) return null
  const entries = Object.entries(data).filter(([, v]) => v != null)
  if (entries.length === 0) return null

  return (
    <div className="bg-gray-900/50 border border-gray-800 rounded p-3">
      <h4 className="text-xs font-bold text-gray-400 mb-2">{title}</h4>
      <table className="w-full text-xs">
        <thead>
          <tr>
            {headers.map(h => (
              <th key={h} className="px-2 py-1 text-left text-gray-500">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-800/30">
          {entries.map(([tf, d]) => (
            <tr key={tf} className="hover:bg-gray-800/20">
              {renderRow(tf, d)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function toNumOrNull(v) {
  if (v === null || v === undefined) return null
  if (typeof v === 'string' && v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
function fmtInt(v) { const n = Number(v); return Number.isFinite(n) ? Math.round(n).toLocaleString() : '--' }
