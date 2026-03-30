import { useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtDollar, fmtNum, fmtPrice, fmtPct, fmtRatio, valColor, bullColor } from '../utils/format'

function V({ val, fmt = 'str' }) {
  if (val === null || val === undefined || val === '') return <span className="text-gray-600">--</span>
  const n = Number(val)
  if (fmt === '$') return <span className={valColor(n)}>{fmtDollar(n)}</span>
  if (fmt === '%') return <span className={valColor(n)}>{fmtPct(n)}</span>
  if (fmt === 'n2') return <span className="text-gray-300">{fmtNum(n, 2)}</span>
  if (fmt === 'n1') return <span className="text-gray-300">{fmtNum(n, 1)}</span>
  if (fmt === 'n0') return <span className="text-gray-300">{Number.isFinite(n) ? Math.round(n).toLocaleString() : '--'}</span>
  if (fmt === 'x') return <span className="text-gray-300">{fmtRatio(n, 1)}</span>
  if (fmt === 'price') return <span className="text-gray-300">{fmtPrice(n)}</span>
  if (fmt === 'bull') return <span className={bullColor(n)}>{Number.isFinite(n) ? `${Math.round(n)}%` : '--'}</span>
  return <span className="text-gray-300">{String(val)}</span>
}

function Row({ label, val, fmt }) {
  return (
    <div className="flex justify-between py-0.5">
      <span className="text-gray-500 text-xs">{label}</span>
      <span className="text-xs"><V val={val} fmt={fmt} /></span>
    </div>
  )
}

export default function SymbolOverview() {
  const { ticker } = useParams()
  const navigate = useNavigate()
  const sym = ticker?.toUpperCase()

  const { data: detail, loading: detailLoading } = useApi(() => api.symbolDetail(sym), [sym])
  const { data: historyData, loading: histLoading } = useApi(() => api.history(sym), [sym])

  // Backend returns: { enriched, mc, uw_buckets, uw_summary, et_strikes, history }
  // Also support older format: { combined, market_cap, whale_trades, patterns }
  const c = detail?.enriched || detail?.combined || {}
  const mc = detail?.mc || detail?.market_cap || {}
  const whaleTrades = detail?.whale_trades || []
  const uwSummary = detail?.uw_summary || {}

  const price = c.price ?? mc.last_price
  const pctChange = c.pct_change ?? mc.pct_change_open
  const netPremium = (c.mc_call_premium != null || c.mc_put_premium != null)
    ? Number(c.mc_call_premium || 0) - Number(c.mc_put_premium || 0)
    : null

  // History rows
  const history = useMemo(() => {
    if (!historyData) return []
    const raw = Array.isArray(historyData) ? historyData : (historyData.history || historyData.data || [])
    return raw.map(r => ({
      ...r,
      net_premium: Number(r.net_premium) || ((Number(r.call_premium || 0)) - (Number(r.put_premium || 0))),
    }))
  }, [historyData])

  const chartMax = useMemo(() => {
    if (!history.length) return 1
    return Math.max(...history.map(r => Math.abs(r.net_premium)), 1)
  }, [history])

  if (detailLoading) {
    return <div className="text-center py-12 text-gray-500">Loading {sym}...</div>
  }

  if (!detail) {
    return <div className="text-center py-12 text-gray-500">No data for {sym}</div>
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="text-gray-500 hover:text-gray-300 text-sm">Back</button>
        <h1 className="text-xl font-bold text-white">{sym}</h1>
        {price != null && <span className="text-lg text-gray-300">{fmtPrice(price)}</span>}
        {pctChange != null && <span className={`text-lg ${valColor(pctChange)}`}>{fmtPct(pctChange)}</span>}
        <span className="text-xs text-gray-500">Date: {c.upload_date}</span>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
        {[
          { label: 'Net Premium', val: netPremium, fmt: '$' },
          { label: 'PI', val: c.premium_imbalance, fmt: 'n2' },
          { label: 'DC', val: c.delta_conviction, fmt: 'n2' },
          { label: 'Whales', val: c.uw_whale_count, fmt: 'n0' },
          { label: 'Bull%', val: c.uw_bullish_pct, fmt: 'bull' },
          { label: 'Vol Spike', val: c.volume_spike, fmt: 'x' },
        ].map(({ label, val, fmt }) => (
          <div key={label} className="bg-gray-900 border border-gray-800 rounded-lg p-2">
            <div className="text-[10px] text-gray-500">{label}</div>
            <div className="text-sm font-bold"><V val={val} fmt={fmt} /></div>
          </div>
        ))}
      </div>

      {/* All Data — 4 columns of raw metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Market CAP Data */}
        <div className="bg-gray-900/50 rounded-lg p-3 border border-gray-800">
          <h3 className="text-xs font-bold text-gray-400 mb-2 border-b border-gray-800 pb-1">MARKET CAP</h3>
          <Row label="Call Premium" val={c.mc_call_premium} fmt="$" />
          <Row label="Put Premium" val={c.mc_put_premium} fmt="$" />
          <Row label="Net Premium" val={netPremium} fmt="$" />
          <Row label="Call Delta" val={c.mc_call_delta} fmt="$" />
          <Row label="Put Delta" val={c.mc_put_delta} fmt="$" />
          <Row label="Call Gamma" val={c.mc_call_gamma} fmt="$" />
          <Row label="Put Gamma" val={c.mc_put_gamma} fmt="$" />
          <Row label="C/P Ratio" val={c.mc_call_put_ratio} fmt="n2" />
          <Row label="Volume" val={c.mc_volume} fmt="n0" />
          <Row label="Avg Volume" val={c.mc_avg_volume} fmt="n0" />
          <Row label="Vol Spike" val={c.volume_spike} fmt="x" />
          <Row label="IV30" val={c.mc_iv30} fmt="n1" />
          <Row label="IV vs HV" val={c.mc_iv30_vs_hv30} fmt="n2" />
          <Row label="PI" val={c.premium_imbalance} fmt="n2" />
          <Row label="DC" val={c.delta_conviction} fmt="n2" />
        </div>

        {/* Unusual Whales Data */}
        <div className="bg-gray-900/50 rounded-lg p-3 border border-gray-800">
          <h3 className="text-xs font-bold text-gray-400 mb-2 border-b border-gray-800 pb-1">UNUSUAL WHALES</h3>
          <Row label="Whale Count" val={c.uw_whale_count} fmt="n0" />
          <Row label="Bullish %" val={c.uw_bullish_pct} fmt="bull" />
          <Row label="True Bullish %" val={c.uw_true_bullish_pct} fmt="bull" />
          <Row label="Bullish Count" val={c.uw_bullish_count} fmt="n0" />
          <Row label="Bearish Count" val={c.uw_bearish_count} fmt="n0" />
          <Row label="Total Premium" val={c.uw_total_premium} fmt="$" />
          <Row label="Bullish Premium" val={c.uw_bullish_premium} fmt="$" />
          <Row label="Bearish Premium" val={c.uw_bearish_premium} fmt="$" />
          <Row label="Avg DTE" val={c.uw_avg_dte} fmt="n0" />
          <Row label="Top Strike" val={c.uw_top_strike} fmt="price" />
          <Row label="Largest Trade" val={c.uw_largest_trade} fmt="$" />
        </div>

        {/* E*Trade Data */}
        <div className="bg-gray-900/50 rounded-lg p-3 border border-gray-800">
          <h3 className="text-xs font-bold text-gray-400 mb-2 border-b border-gray-800 pb-1">E*TRADE</h3>
          <Row label="ET Vol Ratio" val={c.et_max_call_vol_ratio} fmt="n1" />
          <Row label="ET $ Volume" val={c.et_total_dollar_volume} fmt="$" />
          <Row label="ET Opt Volume" val={c.et_total_option_volume} fmt="n0" />
          <Row label="ET Hot Strikes" val={c.et_hot_strikes} fmt="str" />
          <div className="mt-2 pt-1 border-t border-gray-800" />
          <Row label="Combined Score" val={c.combined_score} fmt="n1" />
          <Row label="Exhaustion Flags" val={c.exhaustion_flags ?? (Array.isArray(c.flags) ? c.flags.join(', ') : c.flags)} fmt="str" />
        </div>

        {/* Day-over-Day Changes (raw diffs) */}
        <div className="bg-gray-900/50 rounded-lg p-3 border border-gray-800">
          <h3 className="text-xs font-bold text-gray-400 mb-2 border-b border-gray-800 pb-1">DAY-OVER-DAY</h3>
          <Row label="Premium Diff" val={c.premium_diff} fmt="$" />
          <Row label="Delta Diff" val={c.delta_diff} fmt="$" />
          <Row label="Gamma Diff" val={c.gamma_diff} fmt="$" />
        </div>
      </div>

      {/* Price & Flow Trend — raw numbers over time */}
      {history.length >= 3 && (() => {
        // Compute actual trends from history data
        const latest = history[0] || {}
        const slices = [
          { label: '1D', rows: history.slice(0, 1) },
          { label: '3D', rows: history.slice(0, 3) },
          { label: '5D', rows: history.slice(0, 5) },
          { label: '10D', rows: history.slice(0, 10) },
          { label: '1M', rows: history.slice(0, 21) },
        ].filter(s => s.rows.length > 0)

        return (
          <div className="bg-gray-900/50 rounded-lg p-3 border border-gray-800">
            <h3 className="text-xs font-bold text-gray-400 mb-2">PRICE & FLOW TREND (raw data)</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-gray-500">
                    <th className="px-2 py-1 text-left">Period</th>
                    <th className="px-2 py-1 text-right">Price Chg</th>
                    <th className="px-2 py-1 text-right">Avg Net Prem</th>
                    <th className="px-2 py-1 text-right">Avg PI</th>
                    <th className="px-2 py-1 text-right">Avg DC</th>
                    <th className="px-2 py-1 text-right">Avg Vol</th>
                    <th className="px-2 py-1 text-right">Total Whales</th>
                    <th className="px-2 py-1 text-right">Avg Bull%</th>
                    <th className="px-2 py-1 text-right">Avg IV30</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800/30">
                  {slices.map(({ label, rows }) => {
                    const first = rows[rows.length - 1]
                    const last = rows[0]
                    const priceChg = first?.price && last?.price
                      ? ((last.price - first.price) / first.price * 100) : null
                    const avg = (arr, key) => {
                      const vals = arr.map(r => Number(r[key])).filter(Number.isFinite)
                      return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
                    }
                    const sum = (arr, key) => {
                      const vals = arr.map(r => Number(r[key])).filter(Number.isFinite)
                      return vals.length ? vals.reduce((a, b) => a + b, 0) : null
                    }
                    const avgNet = avg(rows, 'net_premium')
                    const avgPI = avg(rows, 'pi') ?? avg(rows, 'premium_imbalance')
                    const avgDC = avg(rows, 'dc') ?? avg(rows, 'delta_conviction')
                    const avgVol = avg(rows, 'vol_ratio') ?? avg(rows, 'vol_vs_avg') ?? avg(rows, 'volume_spike')
                    const totalWhales = sum(rows, 'whale_count') ?? sum(rows, 'uw_whale_count')
                    const avgBull = avg(rows, 'whale_bull_pct') ?? avg(rows, 'uw_bullish_pct')
                    const avgIV = avg(rows, 'iv30') ?? avg(rows, 'mc_iv30')

                    return (
                      <tr key={label}>
                        <td className="px-2 py-1 text-gray-400 font-medium">{label}</td>
                        <td className={`px-2 py-1 text-right ${valColor(priceChg)}`}>
                          {priceChg != null ? `${priceChg > 0 ? '+' : ''}${fmtNum(priceChg, 2)}%` : '--'}
                        </td>
                        <td className={`px-2 py-1 text-right ${valColor(avgNet)}`}>{fmtDollar(avgNet)}</td>
                        <td className={`px-2 py-1 text-right ${valColor(avgPI)}`}>{avgPI != null ? fmtNum(avgPI, 2) : '--'}</td>
                        <td className="px-2 py-1 text-right text-gray-300">{avgDC != null ? fmtNum(avgDC, 2) : '--'}</td>
                        <td className="px-2 py-1 text-right text-gray-300">{avgVol != null ? `${fmtNum(avgVol, 1)}x` : '--'}</td>
                        <td className="px-2 py-1 text-right text-gray-300">{totalWhales != null ? Math.round(totalWhales) : '--'}</td>
                        <td className={`px-2 py-1 text-right ${bullColor(avgBull)}`}>{avgBull != null ? `${fmtNum(avgBull, 1)}%` : '--'}</td>
                        <td className="px-2 py-1 text-right text-gray-300">{avgIV != null ? fmtNum(avgIV, 1) : '--'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      })()}

      {/* Net Premium History Chart */}
      <div className="bg-gray-900/50 rounded-lg p-4 border border-gray-800">
        <h2 className="text-sm font-bold text-gray-300 mb-3">Net Premium History (30 days)</h2>
        {histLoading ? (
          <div className="text-gray-500 text-sm">Loading...</div>
        ) : history.length === 0 ? (
          <div className="text-gray-500 text-sm">No history data</div>
        ) : (
          <div className="space-y-1">
            {history.slice(0, 30).map((r, i) => (
              <div key={i} className="flex items-center gap-2 h-5">
                <span className="w-20 text-right text-xs text-gray-500">{r.upload_date?.slice(5) || r.date || '--'}</span>
                <div className="flex-1 flex items-center">
                  {r.net_premium >= 0 ? (
                    <>
                      <div className="w-1/2" />
                      <div className="h-4 bg-emerald-500 rounded-r"
                        style={{ width: `${Math.min(50, (r.net_premium / chartMax) * 50)}%` }} />
                    </>
                  ) : (
                    <>
                      <div className="flex-1 flex justify-end">
                        <div className="h-4 bg-red-500 rounded-l"
                          style={{ width: `${Math.min(50, (Math.abs(r.net_premium) / chartMax) * 50)}%` }} />
                      </div>
                      <div className="w-1/2" />
                    </>
                  )}
                </div>
                <span className={`w-16 text-right text-xs ${valColor(r.net_premium)}`}>{fmtDollar(r.net_premium)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Flow History Table — ALL columns from history endpoint */}
      <div className="bg-gray-900/50 rounded-lg p-4 border border-gray-800">
        <h2 className="text-sm font-bold text-gray-300 mb-3">Flow History</h2>
        {history.length === 0 ? (
          <div className="text-gray-500 text-sm">No data</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-900/50">
                <tr>
                  <th className="px-2 py-1 text-left text-gray-500">Date</th>
                  <th className="px-2 py-1 text-left text-gray-500">Price</th>
                  <th className="px-2 py-1 text-left text-gray-500">%Chg</th>
                  <th className="px-2 py-1 text-right text-gray-500">Net Prem</th>
                  <th className="px-2 py-1 text-right text-gray-500">Call$</th>
                  <th className="px-2 py-1 text-right text-gray-500">Put$</th>
                  <th className="px-2 py-1 text-right text-gray-500">PI</th>
                  <th className="px-2 py-1 text-right text-gray-500">Call Δ</th>
                  <th className="px-2 py-1 text-right text-gray-500">Put Δ</th>
                  <th className="px-2 py-1 text-left text-gray-500">DC</th>
                  <th className="px-2 py-1 text-left text-gray-500">IV30</th>
                  <th className="px-2 py-1 text-left text-gray-500">Vol</th>
                  <th className="px-2 py-1 text-left text-gray-500">σ2</th>
                  <th className="px-2 py-1 text-left text-gray-500">Gamma</th>
                  <th className="px-2 py-1 text-left text-gray-500">Whales</th>
                  <th className="px-2 py-1 text-left text-gray-500">Bull%</th>
                  <th className="px-2 py-1 text-right text-gray-500">Whale$</th>
                  <th className="px-2 py-1 text-left text-gray-500">ET CVR</th>
                  <th className="px-2 py-1 text-left text-gray-500">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/50">
                {history.map((r, i) => (
                  <tr key={i} className="hover:bg-gray-800/30">
                    <td className="px-2 py-1 text-gray-400">{r.upload_date?.slice(5) || r.date || '--'}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtPrice(r.price)}</td>
                    <td className={`px-2 py-1 ${valColor(r.pct_change)}`}>{fmtPct(r.pct_change)}</td>
                    <td className={`px-2 py-1 text-right font-medium ${valColor(r.net_premium)}`}>{fmtDollar(r.net_premium)}</td>
                    <td className="px-2 py-1 text-right text-emerald-400">{fmtDollar(r.call_premium)}</td>
                    <td className="px-2 py-1 text-right text-red-400">{fmtDollar(r.put_premium)}</td>
                    <td className={`px-2 py-1 ${valColor(r.pi)}`}>{fmtNum(r.pi, 2)}</td>
                    <td className="px-2 py-1 text-right text-emerald-400">{fmtDollar(r.call_delta)}</td>
                    <td className="px-2 py-1 text-right text-red-400">{fmtDollar(r.put_delta)}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtNum(r.dc, 2)}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtNum(r.iv30, 1)}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtRatio(r.vol_ratio, 1)}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtPct(r.sigma2_pct_change ?? r.sigma2 ?? r.sigma_pct)}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtDollar(r.gamma)}</td>
                    <td className="px-2 py-1 text-gray-300">{r.whale_count ?? '--'}</td>
                    <td className={`px-2 py-1 ${bullColor(r.whale_bull_pct)}`}>
                      {r.whale_bull_pct != null ? `${Math.round(r.whale_bull_pct)}%` : '--'}
                    </td>
                    <td className="px-2 py-1 text-right text-gray-300">{fmtDollar(r.whale_premium)}</td>
                    <td className="px-2 py-1 text-gray-300">{fmtNum(r.et_vol_ratio, 1)}</td>
                    <td className="px-2 py-1 text-gray-300">{r.score ?? '--'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Whale Trades */}
      {whaleTrades.length > 0 && (
        <div className="bg-gray-900/50 rounded-lg p-4 border border-gray-800">
          <h2 className="text-sm font-bold text-gray-300 mb-3">Whale Trades ({whaleTrades.length})</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-900/50">
                <tr>
                  {Object.keys(whaleTrades[0]).map(k => (
                    <th key={k} className="px-2 py-1 text-left text-gray-500">{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/50">
                {whaleTrades.map((w, i) => (
                  <tr key={i} className="hover:bg-gray-800/30">
                    {Object.values(w).map((v, j) => (
                      <td key={j} className="px-2 py-1 text-gray-300">{v != null ? String(v) : '--'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
