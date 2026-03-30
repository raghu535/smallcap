import { useState } from 'react'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { useChart } from '../context/ChartContext'
import { fmtDollar, fmtPrice, fmtPct } from '../utils/format'

const CATEGORIES = [
  { key: 'Long-Term', color: 'emerald' },
  { key: 'Medium-Term', color: 'blue' },
  { key: 'Short-Term', color: 'amber' },
  { key: 'Contrarian', color: 'purple' },
  { key: 'Index', color: 'cyan' },
  { key: 'Jackpot', color: 'yellow' },
  { key: 'Anomaly', color: 'rose' },
]

function plColor(v) { return v > 0 ? 'text-emerald-400' : v < 0 ? 'text-red-400' : 'text-gray-500' }
function wrColor(v) { return v >= 60 ? 'text-emerald-400' : v >= 40 ? 'text-yellow-400' : v > 0 ? 'text-red-400' : 'text-gray-500' }

export default function Agents() {
  const { data, loading, error } = useApi(() => api.agentDashboard(), [])
  const { openChart } = useChart()
  const [expandedAgent, setExpandedAgent] = useState(null)

  if (loading) return <div className="text-center py-12 text-gray-500">Loading agents...</div>
  if (error) return <div className="text-center py-12 text-red-400">{error}</div>

  const agents = data?.agents || {}
  const summary = data?.summary || []

  // Group by category
  const byCategory = {}
  for (const cat of CATEGORIES) {
    byCategory[cat.key] = summary.filter(s => s.category === cat.key)
  }

  // Top-level stats
  const totalPositions = summary.reduce((s, a) => s + (a.positions || 0), 0)
  const totalPL = summary.reduce((s, a) => s + (a.total_pl || 0), 0)
  const totalEquity = summary.reduce((s, a) => s + (a.portfolio_value || 0), 0)
  const totalTrades = summary.reduce((s, a) => s + (a.total_trades || 0), 0)
  const activeAgents = summary.filter(a => a.positions > 0).length

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-gray-200">Agent Dashboard</h2>
        <div className="flex items-center gap-3 text-xs">
          <span className="bg-emerald-500/10 text-emerald-400 px-2 py-1 rounded border border-emerald-500/20">
            {activeAgents}/{summary.length} active
          </span>
        </div>
      </div>

      {/* Summary row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MiniStat label="Total Positions" value={totalPositions} />
        <MiniStat label="Total Trades" value={totalTrades} />
        <MiniStat label="Total P&L" value={fmtDollar(totalPL)} color={plColor(totalPL)} />
        <MiniStat label="Total Equity" value={`$${Math.round(totalEquity).toLocaleString()}`} />
      </div>

      {/* Category tables */}
      {CATEGORIES.map(cat => {
        const catAgents = byCategory[cat.key] || []
        if (catAgents.length === 0) return null

        const catPositions = catAgents.reduce((s, a) => s + (a.positions || 0), 0)
        const catPL = catAgents.reduce((s, a) => s + (a.total_pl || 0), 0)

        return (
          <div key={cat.key} className="bg-gray-900/40 rounded-lg border border-gray-800 overflow-hidden">
            {/* Category header */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-gray-800/60">
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full bg-${cat.color}-500`} />
                <span className="text-sm font-bold text-gray-300">{cat.key}</span>
                <span className="text-xs text-gray-500">{catAgents.length} agents</span>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="text-gray-500">{catPositions} pos</span>
                <span className={plColor(catPL)}>{fmtDollar(catPL)} P&L</span>
              </div>
            </div>

            {/* Agent rows */}
            <table className="w-full text-xs">
              <thead>
                <tr className="text-gray-500 border-b border-gray-800/40">
                  <th className="text-left px-3 py-1.5 font-normal">Agent</th>
                  <th className="text-right px-2 py-1.5 font-normal">Pos</th>
                  <th className="text-right px-2 py-1.5 font-normal">Trades</th>
                  <th className="text-right px-2 py-1.5 font-normal">Win%</th>
                  <th className="text-right px-2 py-1.5 font-normal">P&L</th>
                  <th className="text-right px-3 py-1.5 font-normal">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/30">
                {catAgents.map(a => {
                  const isExpanded = expandedAgent === a.agent
                  const agentData = agents[a.agent]
                  const valDelta = (a.portfolio_value || 100000) - 100000

                  return (
                    <AgentRow
                      key={a.agent}
                      a={a}
                      valDelta={valDelta}
                      isExpanded={isExpanded}
                      agentData={agentData}
                      onToggle={() => setExpandedAgent(isExpanded ? null : a.agent)}
                      openChart={openChart}
                    />
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      })}
    </div>
  )
}

function AgentRow({ a, valDelta, isExpanded, agentData, onToggle, openChart }) {
  return (
    <>
      <tr
        className="hover:bg-gray-800/30 cursor-pointer transition-colors"
        onClick={onToggle}
      >
        <td className="px-3 py-2">
          <div className="flex items-center gap-2">
            <span className={`w-1.5 h-1.5 rounded-full ${a.positions > 0 ? 'bg-emerald-500' : 'bg-gray-600'}`} />
            <span className="text-white font-medium">{a.agent}</span>
            {a.positions > 0 && <span className="text-[10px] text-gray-600">▼</span>}
          </div>
        </td>
        <td className="text-right px-2 py-2">
          <span className={a.positions > 0 ? 'text-white' : 'text-gray-600'}>{a.positions}</span>
        </td>
        <td className="text-right px-2 py-2 text-gray-400">{a.total_trades}</td>
        <td className={`text-right px-2 py-2 ${wrColor(a.win_rate)}`}>
          {a.total_trades > 0 ? `${a.win_rate}%` : '--'}
        </td>
        <td className={`text-right px-2 py-2 font-medium ${plColor(a.total_pl)}`}>
          {a.total_pl !== 0 ? fmtDollar(a.total_pl) : '--'}
        </td>
        <td className="text-right px-3 py-2">
          <div className="flex flex-col items-end">
            <span className="text-gray-300">
              ${Math.round(a.portfolio_value || 100000).toLocaleString()}
            </span>
            {valDelta !== 0 && (
              <span className={`text-[10px] ${plColor(valDelta)}`}>
                {valDelta > 0 ? '+' : ''}{fmtDollar(valDelta)}
              </span>
            )}
          </div>
        </td>
      </tr>

      {/* Expanded detail */}
      {isExpanded && agentData && (
        <tr>
          <td colSpan={6} className="px-3 py-2 bg-gray-950/50">
            <ExpandedDetail data={agentData} openChart={openChart} />
          </td>
        </tr>
      )}
    </>
  )
}

function ExpandedDetail({ data, openChart }) {
  const positions = data.positions || []
  const trades = data.trades || []
  const balance = data.balance || {}

  return (
    <div className="space-y-3">
      {/* Balance bar */}
      <div className="flex items-center gap-4 text-xs text-gray-400">
        <span>Cash: <span className="text-gray-300">${Math.round(balance.cash || 0).toLocaleString()}</span></span>
        <span>Equity: <span className="text-gray-300">${Math.round(balance.equity || 0).toLocaleString()}</span></span>
      </div>

      {/* Positions */}
      {positions.length > 0 && (
        <div>
          <div className="text-[10px] text-gray-500 font-bold tracking-wider mb-1">POSITIONS</div>
          <div className="grid gap-1">
            {positions.map((p, i) => (
              <div key={i} className="flex items-center gap-3 text-xs py-0.5">
                <button
                  onClick={() => openChart(p.symbol)}
                  className="text-white font-medium hover:text-emerald-400 w-12"
                  title={`Chart ${p.symbol}`}
                >
                  {p.symbol}
                </button>
                <span className="text-gray-500 w-12 text-right">{p.shares} sh</span>
                <span className="text-gray-400 w-16 text-right">{fmtPrice(p.avg_price)}</span>
                <span className="text-gray-500">→</span>
                <span className="text-gray-300 w-16 text-right">{fmtPrice(p.current_price)}</span>
                <span className={`w-20 text-right font-medium ${plColor(p.unrealized_pl)}`}>
                  {fmtDollar(p.unrealized_pl)}
                </span>
                {/* Mini P&L bar */}
                <div className="flex-1 h-1.5 bg-gray-800 rounded-full overflow-hidden max-w-[80px]">
                  {p.unrealized_pl !== 0 && (
                    <div
                      className={`h-full rounded-full ${p.unrealized_pl >= 0 ? 'bg-emerald-500' : 'bg-red-500'}`}
                      style={{ width: `${Math.min(100, Math.abs(p.unrealized_pl_pct || 0) * 10)}%` }}
                    />
                  )}
                </div>
                {p.entry_date && (
                  <span className="text-gray-600 text-[10px]">{p.entry_date.slice(5, 10)}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent trades */}
      {trades.length > 0 && (
        <div>
          <div className="text-[10px] text-gray-500 font-bold tracking-wider mb-1">RECENT TRADES</div>
          <div className="grid gap-0.5">
            {trades.slice(0, 5).map((t, i) => (
              <div key={i} className="flex items-center gap-2 text-xs py-0.5">
                <span className={`w-8 font-medium ${t.action === 'BUY' ? 'text-emerald-400' : 'text-red-400'}`}>
                  {t.action}
                </span>
                <button
                  onClick={() => openChart(t.symbol)}
                  className="text-white font-medium hover:text-emerald-400 w-12"
                >
                  {t.symbol}
                </button>
                <span className="text-gray-400">{t.shares} @ {fmtPrice(t.price)}</span>
                <span className="text-gray-600">{fmtDollar(t.total)}</span>
                <span className="text-gray-600 text-[10px] ml-auto">{t.trade_date?.slice(5, 16)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {positions.length === 0 && trades.length === 0 && (
        <div className="text-gray-600 text-xs">No activity yet</div>
      )}
    </div>
  )
}

function MiniStat({ label, value, color }) {
  return (
    <div className="bg-gray-900/50 rounded border border-gray-800 px-3 py-2">
      <div className="text-[10px] text-gray-500 uppercase tracking-wider">{label}</div>
      <div className={`text-sm font-bold ${color || 'text-white'}`}>{value}</div>
    </div>
  )
}
