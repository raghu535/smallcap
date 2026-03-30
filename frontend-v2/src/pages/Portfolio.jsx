import { useState } from 'react'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtPrice, fmtPct, fmtDollar, fmtNum, fmtInt, valColor } from '../utils/format'

export default function Portfolio() {
  const [accountId, setAccountId] = useState('')
  const [deciding, setDeciding] = useState(false)
  const [decisionResult, setDecisionResult] = useState(null)

  const { data: listData } = useApi(() => api.portfolioList(), [])
  const portfolios = listData?.portfolios || []

  const selectedId = accountId || (portfolios.length > 0 ? (portfolios[0].account_id || portfolios[0].id || 'default') : 'default')

  const { data: status, loading, refetch } = useApi(
    () => api.portfolioStatus(selectedId),
    [selectedId]
  )

  const { data: perfData } = useApi(() => api.agentPerformance(), [])
  const { data: dashboardData } = useApi(() => api.agentDashboard(), [])

  const positions = status?.positions || []
  const history = (status?.history || []).slice(0, 20)
  const cash = status?.cash || 0
  const equity = status?.equity || 0
  const total = status?.total || cash + equity

  const rawAgentPerf =
    perfData?.agent_performance ||
    (perfData && typeof perfData === 'object' && !Array.isArray(perfData)
      ? perfData
      : null)

  const governanceAgents = rawAgentPerf && Object.entries(rawAgentPerf)
    .filter(([, v]) =>
      v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      ('win_rate' in v || 'trades' in v || 'total_trades' in v || 'total_pnl' in v)
    )
    .map(([name, perf]) => ({ name, ...perf }))

  const dashboardAgents = Array.isArray(dashboardData?.summary)
    ? dashboardData.summary.map(a => ({
        name: a.agent,
        trades: a.total_trades,
        wins: a.winners,
        losses: a.losers,
        win_rate: a.win_rate,
        avg_return: a.avg_return,
        total_pnl: a.total_pl,
      }))
    : []

  const agents = governanceAgents?.length ? governanceAgents : dashboardAgents

  async function runDecisions() {
    setDeciding(true)
    setDecisionResult(null)
    try {
      const result = await api.portfolioDecide(selectedId)
      setDecisionResult(result)
      refetch()
    } catch (err) {
      setDecisionResult({ error: err.message })
    } finally {
      setDeciding(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header with account selector */}
      <div className="flex items-center gap-4">
        <h1 className="text-lg font-bold text-gray-200">Portfolio</h1>
        {portfolios.length > 1 && (
          <div className="flex gap-1">
            {portfolios.map(p => {
              const id = p.account_id || p.id || 'default'
              return (
                <button key={id} onClick={() => setAccountId(id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                    selectedId === id ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      : 'bg-gray-800/50 text-gray-400 border border-gray-700/50 hover:text-gray-200'
                  }`}>{p.name || id}</button>
              )
            })}
          </div>
        )}
        <button onClick={runDecisions} disabled={deciding}
          className="px-3 py-1.5 text-xs font-medium rounded bg-blue-500/20 text-blue-400 border border-blue-500/30 hover:bg-blue-500/30 disabled:opacity-50 transition-colors">
          {deciding ? 'Running...' : 'Run Agent'}
        </button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
          <div className="text-xs text-gray-500">Cash</div>
          <div className="text-lg font-bold text-gray-200">{fmtDollar(cash)}</div>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
          <div className="text-xs text-gray-500">Equity</div>
          <div className="text-lg font-bold text-gray-200">{fmtDollar(equity)}</div>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
          <div className="text-xs text-gray-500">Total</div>
          <div className="text-lg font-bold text-emerald-400">{fmtDollar(total)}</div>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
          <div className="text-xs text-gray-500">P&L %</div>
          <div className={`text-lg font-bold ${valColor(total - (status?.initial_balance || total))}`}>
            {total > 0 && status?.initial_balance ? fmtPct(((total - status.initial_balance) / status.initial_balance) * 100) : '--'}
          </div>
        </div>
      </div>

      {/* Decision results */}
      {decisionResult && (
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-4">
          <h3 className="text-sm font-bold text-gray-300 mb-2">Agent Decisions</h3>
          {decisionResult.error ? (
            <div className="text-red-400 text-xs">{decisionResult.error}</div>
          ) : (
            <div className="text-xs text-gray-300 space-y-1">
              {decisionResult.summary && (
                <div>
                  Buys: {decisionResult.summary.buys ?? decisionResult.summary.total_buys ?? 0},
                  {' '}Sells: {decisionResult.summary.sells ?? decisionResult.summary.total_sells ?? 0},
                  {' '}Holds: {decisionResult.summary.holds ?? 0}
                </div>
              )}
              {decisionResult.by_agent && Object.entries(decisionResult.by_agent).map(([agent, actions]) => (
                <div key={agent} className="text-gray-400">
                  <span className="text-white">{agent}:</span>{' '}
                  {Array.isArray(actions)
                    ? `${actions.length} actions`
                    : `${actions?.buys || 0} buys, ${actions?.sells || 0} sells, ${actions?.holds || 0} holds`}
                </div>
              ))}
              {Array.isArray(decisionResult.signals) && (
                <div className="text-gray-400">Signals: {decisionResult.signals.length}</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Positions table */}
      <div>
        <h2 className="text-sm font-bold text-gray-300 mb-2">Positions ({positions.length})</h2>
        {loading ? (
          <div className="text-center py-8 text-gray-500">Loading positions...</div>
        ) : positions.length === 0 ? (
          <div className="text-center py-8 text-gray-500">No open positions</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-900/50">
                <tr>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Symbol</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Shares</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Avg Price</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Current</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Mkt Value</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">P&L</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">P&L %</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Short?</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/50">
                {positions.map(p => {
                  const pnl = (p.current_price - p.avg_price) * p.shares * (p.is_short ? -1 : 1)
                  const pnlPct = p.avg_price ? ((p.current_price - p.avg_price) / p.avg_price * 100 * (p.is_short ? -1 : 1)) : 0
                  return (
                    <tr key={p.symbol} className="hover:bg-gray-800/30">
                      <td className="px-2 py-1.5 font-bold text-white">{p.symbol}</td>
                      <td className="px-2 py-1.5 text-gray-300">{fmtInt(p.shares)}</td>
                      <td className="px-2 py-1.5 text-gray-300">{fmtPrice(p.avg_price)}</td>
                      <td className="px-2 py-1.5 text-gray-300">{fmtPrice(p.current_price)}</td>
                      <td className="px-2 py-1.5 text-gray-300">{fmtDollar(p.market_value || p.current_price * p.shares)}</td>
                      <td className={`px-2 py-1.5 font-medium ${valColor(p.unrealized_pnl ?? pnl)}`}>
                        {fmtDollar(p.unrealized_pnl ?? pnl)}
                      </td>
                      <td className={`px-2 py-1.5 ${valColor(p.pnl_pct ?? pnlPct)}`}>
                        {fmtPct(p.pnl_pct ?? pnlPct)}
                      </td>
                      <td className="px-2 py-1.5 text-gray-400">{p.is_short ? 'SHORT' : ''}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Trade History */}
      {history.length > 0 && (
        <div>
          <h2 className="text-sm font-bold text-gray-300 mb-2">Recent Trades</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-900/50">
                <tr>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Date</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Symbol</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Side</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Shares</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Price</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/50">
                {history.map((h, i) => (
                  <tr key={i} className="hover:bg-gray-800/30">
                    <td className="px-2 py-1.5 text-gray-400 text-xs">{h.date || h.trade_date || h.timestamp || '--'}</td>
                    <td className="px-2 py-1.5 font-bold text-white">{h.symbol}</td>
                    <td className={`px-2 py-1.5 font-medium ${h.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'}`}>
                      {h.side || h.action}
                    </td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtInt(h.shares || h.quantity)}</td>
                    <td className="px-2 py-1.5 text-gray-300">{fmtPrice(h.price)}</td>
                    <td className="px-2 py-1.5 text-gray-500 text-xs">{h.reason || '--'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Agent Performance */}
      {agents.length > 0 && (
        <div>
          <h2 className="text-sm font-bold text-gray-300 mb-2">Agent Performance</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-900/50">
                <tr>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Agent</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Trades</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Wins</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Losses</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Win Rate</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Avg Return</th>
                  <th className="px-2 py-2 text-left text-xs text-gray-400">Total P&L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/50">
                {agents.map((perf) => (
                  <tr key={perf.name} className="hover:bg-gray-800/30">
                    <td className="px-2 py-1.5 font-medium text-white">{perf.name}</td>
                    <td className="px-2 py-1.5 text-gray-300">{perf.trades ?? perf.total_trades ?? '--'}</td>
                    <td className="px-2 py-1.5 text-emerald-400">{perf.wins ?? '--'}</td>
                    <td className="px-2 py-1.5 text-red-400">{perf.losses ?? '--'}</td>
                    <td className={`px-2 py-1.5 ${(perf.win_rate || 0) >= 50 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {fmtNum(perf.win_rate, 0)}%
                    </td>
                    <td className={`px-2 py-1.5 ${valColor(perf.avg_return)}`}>{fmtPct(perf.avg_return)}</td>
                    <td className={`px-2 py-1.5 font-medium ${valColor(perf.total_pnl)}`}>
                      {fmtDollar(perf.total_pnl)}
                    </td>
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
