import { useState, useEffect } from 'react'
import { api } from '../api/client'
import { fmtDollar, fmtNum, fmtPct, fmtPrice, fmtRatio, valColor, bullColor } from '../utils/format'

/**
 * SymbolDetail — Expanded panel showing 30-day flow history + whale DTE breakdown
 * Raw data only — no scoreColor, no signal labels, no score slopes, no trend labels.
 */
export default function SymbolDetail({ symbol }) {
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!symbol) return
    setLoading(true)
    api.symbolDetail(symbol)
      .then(setDetail)
      .catch(() => setDetail(null))
      .finally(() => setLoading(false))
  }, [symbol])

  if (loading) return <div className="p-4 text-gray-500">Loading {symbol}...</div>
  if (!detail) return <div className="p-4 text-gray-500">No data for {symbol}</div>

  const history = detail.history || []
  const whaleSummary = detail.whale_dte_summary || {}

  return (
    <div className="p-4 space-y-4">
      {/* Whale DTE Breakdown */}
      <div>
        <h4 className="text-xs font-bold text-gray-400 mb-2">WHALE TRADES BY DTE</h4>
        <div className="grid grid-cols-4 gap-2">
          {['0-7', '8-30', '31-60', '60+'].map((bucket) => {
            const s = whaleSummary[bucket] || { count: 0, total_premium: 0, bullish_pct: 50 }
            return (
              <div key={bucket} className="bg-gray-800/50 rounded p-2 text-xs">
                <div className="text-gray-400 font-medium">{bucket} DTE</div>
                <div className="text-gray-200">{s.count} trades</div>
                <div className="text-gray-300">{fmtDollar(s.total_premium)}</div>
                <div className={bullColor(s.bullish_pct)}>{Math.round(s.bullish_pct)}% bull</div>
              </div>
            )
          })}
        </div>
      </div>

      {/* 30-day Flow History */}
      <div>
        <h4 className="text-xs font-bold text-gray-400 mb-2">30-DAY FLOW HISTORY</h4>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead className="bg-gray-900/50 sticky top-0">
              <tr>
                {/* Identity */}
                <th className="px-2 py-1 text-left text-gray-500">Date</th>
                <th className="px-2 py-1 text-left text-gray-500">Price</th>
                <th className="px-2 py-1 text-left text-gray-500">%Chg</th>
                {/* Score */}
                <th className="px-2 py-1 text-left text-gray-500">Score</th>
                {/* MC Premium */}
                <th className="px-2 py-1 text-left text-gray-500">CallPrem</th>
                <th className="px-2 py-1 text-left text-gray-500">PutPrem</th>
                <th className="px-2 py-1 text-left text-gray-500">Net</th>
                <th className="px-2 py-1 text-left text-gray-500">PI</th>
                {/* Delta */}
                <th className="px-2 py-1 text-left text-gray-500">CallΔ</th>
                <th className="px-2 py-1 text-left text-gray-500">PutΔ</th>
                <th className="px-2 py-1 text-left text-gray-500">DC</th>
                {/* Gamma */}
                <th className="px-2 py-1 text-left text-gray-500">CallΓ</th>
                <th className="px-2 py-1 text-left text-gray-500">PutΓ</th>
                {/* Market */}
                <th className="px-2 py-1 text-left text-gray-500">Vol</th>
                <th className="px-2 py-1 text-left text-gray-500">IV30</th>
                <th className="px-2 py-1 text-left text-gray-500">C/P</th>
                {/* Whales */}
                <th className="px-2 py-1 text-left text-gray-500">Whales</th>
                <th className="px-2 py-1 text-left text-gray-500">Bull%</th>
                <th className="px-2 py-1 text-left text-gray-500">DTE</th>
                <th className="px-2 py-1 text-left text-gray-500">WhalePrem</th>
                {/* ET */}
                <th className="px-2 py-1 text-left text-gray-500">ET CVR</th>
                <th className="px-2 py-1 text-left text-gray-500">ET $Vol</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/30">
              {history.map((h) => {
                const callPrem = h.mc_call_premium
                const putPrem = h.mc_put_premium
                const net = callPrem != null && putPrem != null
                  ? (Number(callPrem) || 0) - (Number(putPrem) || 0)
                  : null
                return (
                  <tr key={h.upload_date} className="hover:bg-gray-800/20">
                    <td className="px-2 py-1 text-gray-400">{h.upload_date?.slice(5)}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtPrice(h.price)}</td>
                    <td className={`px-2 py-1 ${valColor(h.pct_change)}`}>{fmtPct(h.pct_change)}</td>
                    {/* Score — plain number, no color interpretation */}
                    <td className="px-2 py-1 text-gray-300">
                      {h.combined_score != null ? Math.round(h.combined_score) : '--'}
                    </td>
                    {/* MC Premium */}
                    <td className="px-2 py-1 text-emerald-400">{fmtDollar(callPrem)}</td>
                    <td className="px-2 py-1 text-red-400">{fmtDollar(putPrem)}</td>
                    <td className={`px-2 py-1 ${valColor(net)}`}>{fmtDollar(net)}</td>
                    <td className={`px-2 py-1 ${valColor(h.premium_imbalance)}`}>{fmtNum(h.premium_imbalance, 2)}</td>
                    {/* Delta */}
                    <td className="px-2 py-1 text-emerald-400">{fmtNum(h.mc_call_delta)}</td>
                    <td className="px-2 py-1 text-red-400">{fmtNum(h.mc_put_delta)}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtNum(h.delta_conviction, 2)}</td>
                    {/* Gamma */}
                    <td className="px-2 py-1 text-gray-300">{fmtDollar(h.mc_call_gamma)}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtDollar(h.mc_put_gamma)}</td>
                    {/* Market */}
                    <td className="px-2 py-1 text-gray-300">{fmtRatio(h.volume_spike, 1)}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtNum(h.mc_iv30, 1)}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtNum(h.mc_call_put_ratio, 2)}</td>
                    {/* Whales */}
                    <td className="px-2 py-1 text-gray-300">{h.uw_whale_count ?? '--'}</td>
                    <td className={`px-2 py-1 ${bullColor(h.uw_bullish_pct)}`}>
                      {h.uw_bullish_pct != null ? `${Math.round(h.uw_bullish_pct)}%` : '--'}
                    </td>
                    <td className="px-2 py-1 text-gray-400">{h.uw_avg_dte != null ? Math.round(h.uw_avg_dte) : '--'}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtDollar(h.uw_total_premium)}</td>
                    {/* ET */}
                    <td className="px-2 py-1 text-gray-400">{fmtRatio(h.et_max_call_vol_ratio, 1)}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtDollar(h.et_total_dollar_volume)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
