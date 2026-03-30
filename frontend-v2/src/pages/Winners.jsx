import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtDollar, fmtNum, fmtPct, fmtPrice, fmtRatio, valColor, bullColor } from '../utils/format'

const TF_OPTIONS = [
  { label: '1D', days: 1 },
  { label: '3D', days: 3 },
  { label: '5D', days: 5 },
  { label: '10D', days: 10 },
  { label: '1M', days: 21 },
]

/** Small ranked-list card */
function LeaderCard({ title, subtitle, rows, columns, navigate }) {
  if (!rows || rows.length === 0) {
    return (
      <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
        <h3 className="text-xs font-bold text-gray-400 mb-1">{title}</h3>
        <div className="text-gray-600 text-xs py-4 text-center">No data</div>
      </div>
    )
  }

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
      <h3 className="text-xs font-bold text-gray-400 mb-0.5">{title}</h3>
      {subtitle && <div className="text-[10px] text-gray-600 mb-2">{subtitle}</div>}
      <table className="w-full text-xs">
        <thead>
          <tr>
            <th className="text-left text-gray-600 pb-1">#</th>
            <th className="text-left text-gray-600 pb-1">Symbol</th>
            {columns.map(c => (
              <th key={c.key} className={`${c.align === 'left' ? 'text-left' : 'text-right'} text-gray-600 pb-1`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.symbol}
                className="hover:bg-gray-800/30 cursor-pointer border-t border-gray-800/30"
                onClick={() => navigate(`/symbol/${r.symbol}`)}>
              <td className="py-0.5 text-gray-600">{i + 1}</td>
              <td className="py-0.5 font-bold text-white">{r.symbol}</td>
              {columns.map(c => (
                <td key={c.key} className={`py-0.5 ${c.align === 'left' ? '' : 'text-right'} ${c.color ? c.color(r[c.key]) : 'text-gray-300'}`}>
                  {c.fmt(r[c.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function Winners() {
  const [days, setDays] = useState(5)
  const navigate = useNavigate()
  const { data, loading } = useApi(() => api.leaders(days), [days])
  const { data: maData, loading: maLoading } = useApi(() => api.maCrossovers(), [])

  const L = data?.leaders || {}
  const crossovers = maData?.crossovers || []

  return (
    <div className="space-y-4">
      {/* Header + timeframe tabs */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-gray-200">Winners & Losers</h1>
          {data?.period && <div className="text-xs text-gray-500">{data.period} · {data.total_symbols} symbols</div>}
        </div>
        <div className="flex gap-1">
          {TF_OPTIONS.map(tf => (
            <button key={tf.days} onClick={() => setDays(tf.days)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                days === tf.days
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-gray-800/50 text-gray-400 border border-gray-700/50 hover:text-gray-200'
              }`}>{tf.label}</button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12 text-gray-500">Loading rankings...</div>
      ) : (
        <>
          {/* Row 1: Price winners & losers */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <LeaderCard
              title="PRICE GAINERS"
              subtitle="Biggest price increase"
              rows={L.price_gainers}
              navigate={navigate}
              columns={[
                { key: 'price', label: 'Price', align: 'right', fmt: v => fmtPrice(v), color: () => 'text-gray-300' },
                { key: 'price_chg', label: '%Chg', align: 'right', fmt: v => fmtPct(v), color: v => valColor(v) },
                { key: 'net_premium', label: 'Net Prem', align: 'right', fmt: v => fmtDollar(v), color: v => valColor(v) },
                { key: 'vol_spike', label: 'Vol', align: 'right', fmt: v => `${fmtNum(v, 1)}x`, color: () => 'text-gray-300' },
              ]}
            />
            <LeaderCard
              title="PRICE LOSERS"
              subtitle="Biggest price drop"
              rows={L.price_losers}
              navigate={navigate}
              columns={[
                { key: 'price', label: 'Price', align: 'right', fmt: v => fmtPrice(v), color: () => 'text-gray-300' },
                { key: 'price_chg', label: '%Chg', align: 'right', fmt: v => fmtPct(v), color: v => valColor(v) },
                { key: 'net_premium', label: 'Net Prem', align: 'right', fmt: v => fmtDollar(v), color: v => valColor(v) },
                { key: 'vol_spike', label: 'Vol', align: 'right', fmt: v => `${fmtNum(v, 1)}x`, color: () => 'text-gray-300' },
              ]}
            />
          </div>

          {/* Row 2: Premium leaders */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <LeaderCard
              title="CALL PREMIUM (Bullish $)"
              subtitle="Most net call premium flowing in"
              rows={L.call_premium}
              navigate={navigate}
              columns={[
                { key: 'net_premium', label: 'Net Prem', align: 'right', fmt: v => fmtDollar(v), color: v => valColor(v) },
                { key: 'call_premium', label: 'Call$', align: 'right', fmt: v => fmtDollar(v), color: () => 'text-emerald-400' },
                { key: 'pi', label: 'PI', align: 'right', fmt: v => fmtNum(v, 2), color: v => valColor(v) },
                { key: 'price_chg', label: '%Chg', align: 'right', fmt: v => fmtPct(v), color: v => valColor(v) },
              ]}
            />
            <LeaderCard
              title="PUT PREMIUM (Bearish $)"
              subtitle="Most net put premium flowing in"
              rows={L.put_premium}
              navigate={navigate}
              columns={[
                { key: 'net_premium', label: 'Net Prem', align: 'right', fmt: v => fmtDollar(v), color: v => valColor(v) },
                { key: 'put_premium', label: 'Put$', align: 'right', fmt: v => fmtDollar(v), color: () => 'text-red-400' },
                { key: 'pi', label: 'PI', align: 'right', fmt: v => fmtNum(v, 2), color: v => valColor(v) },
                { key: 'price_chg', label: '%Chg', align: 'right', fmt: v => fmtPct(v), color: v => valColor(v) },
              ]}
            />
          </div>

          {/* Row 3: Volume & Whales */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <LeaderCard
              title="HIGH VOLUME (>1.5x avg)"
              subtitle="Highest volume spike — low volume excluded"
              rows={L.high_volume}
              navigate={navigate}
              columns={[
                { key: 'vol_spike', label: 'Vol', align: 'right', fmt: v => `${fmtNum(v, 1)}x`, color: () => 'text-yellow-400' },
                { key: 'net_premium', label: 'Net Prem', align: 'right', fmt: v => fmtDollar(v), color: v => valColor(v) },
                { key: 'pi', label: 'PI', align: 'right', fmt: v => fmtNum(v, 2), color: v => valColor(v) },
                { key: 'price_chg', label: '%Chg', align: 'right', fmt: v => fmtPct(v), color: v => valColor(v) },
              ]}
            />
            <LeaderCard
              title="MOST WHALES"
              subtitle="Highest whale trade count"
              rows={L.most_whales}
              navigate={navigate}
              columns={[
                { key: 'whales', label: 'Whales', align: 'right', fmt: v => v, color: () => 'text-blue-400' },
                { key: 'bull_pct', label: 'Bull%', align: 'right', fmt: v => v != null ? `${Math.round(v)}%` : '--', color: v => bullColor(v) },
                { key: 'whale_premium', label: 'Whale$', align: 'right', fmt: v => fmtDollar(v), color: () => 'text-gray-300' },
                { key: 'price_chg', label: '%Chg', align: 'right', fmt: v => fmtPct(v), color: v => valColor(v) },
              ]}
            />
          </div>

          {/* Row 4: Whale Premium & ETrade */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <LeaderCard
              title="WHALE PREMIUM"
              subtitle="Biggest whale dollar flow"
              rows={L.whale_premium}
              navigate={navigate}
              columns={[
                { key: 'whale_premium', label: 'Whale$', align: 'right', fmt: v => fmtDollar(v), color: () => 'text-blue-400' },
                { key: 'whales', label: 'Count', align: 'right', fmt: v => v, color: () => 'text-gray-300' },
                { key: 'bull_pct', label: 'Bull%', align: 'right', fmt: v => v != null ? `${Math.round(v)}%` : '--', color: v => bullColor(v) },
                { key: 'max_whale_trade', label: 'Max Trade', align: 'right', fmt: v => fmtDollar(v), color: () => 'text-gray-300' },
              ]}
            />
            <LeaderCard
              title="ETRADE HOT (CVR > 2x)"
              subtitle="Highest call volume ratio on ETrade"
              rows={L.etrade_cvr}
              navigate={navigate}
              columns={[
                { key: 'et_cvr', label: 'CVR', align: 'right', fmt: v => `${fmtNum(v, 1)}x`, color: () => 'text-orange-400' },
                { key: 'et_dollar_vol', label: 'ET $Vol', align: 'right', fmt: v => fmtDollar(v), color: () => 'text-gray-300' },
                { key: 'net_premium', label: 'Net Prem', align: 'right', fmt: v => fmtDollar(v), color: v => valColor(v) },
                { key: 'price_chg', label: '%Chg', align: 'right', fmt: v => fmtPct(v), color: v => valColor(v) },
              ]}
            />
          </div>

          {/* Row 5: Flow direction */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <LeaderCard
              title="STRONGEST BULLISH FLOW (PI > 0.2)"
              subtitle="Highest premium imbalance toward calls"
              rows={L.bullish_pi}
              navigate={navigate}
              columns={[
                { key: 'pi', label: 'PI', align: 'right', fmt: v => fmtNum(v, 2), color: () => 'text-emerald-400' },
                { key: 'dc', label: 'DC', align: 'right', fmt: v => fmtNum(v, 2), color: () => 'text-gray-300' },
                { key: 'net_premium', label: 'Net Prem', align: 'right', fmt: v => fmtDollar(v), color: v => valColor(v) },
                { key: 'price_chg', label: '%Chg', align: 'right', fmt: v => fmtPct(v), color: v => valColor(v) },
              ]}
            />
            <LeaderCard
              title="STRONGEST BEARISH FLOW (PI < -0.2)"
              subtitle="Highest premium imbalance toward puts"
              rows={L.bearish_pi}
              navigate={navigate}
              columns={[
                { key: 'pi', label: 'PI', align: 'right', fmt: v => fmtNum(v, 2), color: () => 'text-red-400' },
                { key: 'dc', label: 'DC', align: 'right', fmt: v => fmtNum(v, 2), color: () => 'text-gray-300' },
                { key: 'net_premium', label: 'Net Prem', align: 'right', fmt: v => fmtDollar(v), color: v => valColor(v) },
                { key: 'price_chg', label: '%Chg', align: 'right', fmt: v => fmtPct(v), color: v => valColor(v) },
              ]}
            />
          </div>
        </>
      )}

      {/* MA Crossovers — linked to flow data */}
      <div className="bg-gray-900 border border-gray-800 rounded-lg p-4">
        <h2 className="text-sm font-bold text-gray-300 mb-1">MA CROSSOVERS + FLOW</h2>
        <div className="text-[10px] text-gray-600 mb-3">Stocks crossing moving averages — with latest flow data</div>
        {maLoading ? (
          <div className="text-gray-500 text-xs py-4 text-center">Loading MA data...</div>
        ) : crossovers.length === 0 ? (
          <div className="text-gray-500 text-xs py-4 text-center">No MA crossovers detected today. Need 2yr price data — run backfill if needed.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-gray-500">
                  <th className="px-2 py-1 text-left">Symbol</th>
                  <th className="px-2 py-1 text-right">Price</th>
                  <th className="px-2 py-1 text-left">Crossover</th>
                  <th className="px-2 py-1 text-right">10MA</th>
                  <th className="px-2 py-1 text-right">20MA</th>
                  <th className="px-2 py-1 text-right">50MA</th>
                  <th className="px-2 py-1 text-right">200MA</th>
                  <th className="px-2 py-1 text-right">Support</th>
                  <th className="px-2 py-1 text-right">Resistance</th>
                  <th className="px-2 py-1 text-right">Net Prem</th>
                  <th className="px-2 py-1 text-right">PI</th>
                  <th className="px-2 py-1 text-right">Whales</th>
                  <th className="px-2 py-1 text-right">Bull%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/30">
                {crossovers.map((s, i) => (
                  <tr key={s.symbol} className="hover:bg-gray-800/30 cursor-pointer"
                      onClick={() => navigate(`/symbol/${s.symbol}`)}>
                    <td className="px-2 py-1 font-bold text-white">{s.symbol}</td>
                    <td className="px-2 py-1 text-right text-gray-300">{fmtPrice(s.price)}</td>
                    <td className="px-2 py-1">
                      {(s.crossovers || []).map((c, ci) => (
                        <span key={ci} className={`inline-block mr-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                          c.includes('ABOVE') || c === 'GOLDEN_CROSS'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-red-500/20 text-red-400'
                        }`}>{c.replace('CROSSED_', '').replace('_', ' ')}</span>
                      ))}
                    </td>
                    <td className={`px-2 py-1 text-right ${s.price > (s.ma10 || 0) ? 'text-emerald-400' : 'text-red-400'}`}>
                      {s.ma10 ? fmtPrice(s.ma10) : '--'}
                    </td>
                    <td className={`px-2 py-1 text-right ${s.price > (s.ma20 || 0) ? 'text-emerald-400' : 'text-red-400'}`}>
                      {s.ma20 ? fmtPrice(s.ma20) : '--'}
                    </td>
                    <td className={`px-2 py-1 text-right ${s.price > (s.ma50 || 0) ? 'text-emerald-400' : 'text-red-400'}`}>
                      {s.ma50 ? fmtPrice(s.ma50) : '--'}
                    </td>
                    <td className={`px-2 py-1 text-right ${s.price > (s.ma200 || 0) ? 'text-emerald-400' : 'text-red-400'}`}>
                      {s.ma200 ? fmtPrice(s.ma200) : '--'}
                    </td>
                    <td className="px-2 py-1 text-right text-gray-400">{s.support ? fmtPrice(s.support) : '--'}</td>
                    <td className="px-2 py-1 text-right text-gray-400">{s.resistance ? fmtPrice(s.resistance) : '--'}</td>
                    <td className={`px-2 py-1 text-right ${valColor(s.net_premium)}`}>{fmtDollar(s.net_premium)}</td>
                    <td className={`px-2 py-1 text-right ${valColor(s.pi)}`}>{fmtNum(s.pi, 2)}</td>
                    <td className="px-2 py-1 text-right text-gray-300">{s.whales ?? '--'}</td>
                    <td className={`px-2 py-1 text-right ${bullColor(s.bull_pct)}`}>
                      {s.bull_pct != null ? `${Math.round(s.bull_pct)}%` : '--'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
