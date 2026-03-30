import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtPct, fmtNum } from '../utils/format'

export default function MatrixHealth() {
  const { data, loading, error } = useApi(() => api.matrixHealth(), [])
  const { data: snapshots } = useApi(() => api.matrixSnapshots(12), [])

  if (loading) return <div className="text-center py-12 text-gray-500">Loading matrix health...</div>
  if (error) return <div className="text-center py-12 text-red-400">{error}</div>

  // Extract agent list from whatever the API returns
  const agents = data?.agents || data?.health || []
  const agentList = Array.isArray(agents) ? agents : Object.values(agents)

  // Filter out ghost agents
  const GHOST = new Set(['stealth_scanner', 'race_to_1m', 'gemini'])
  const filtered = agentList.filter(a => !GHOST.has(a.name || a.agent_name || a.agent))

  const snapshotList = Array.isArray(snapshots)
    ? snapshots
    : (snapshots?.snapshots || snapshots?.weekly_snapshots || [])

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-bold text-gray-200">Matrix Health</h2>

      {/* Agent Leaderboard */}
      <div>
        <h3 className="text-sm font-bold text-gray-400 mb-2">Agent Leaderboard</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-900/50">
              <tr>
                <th className="px-3 py-2 text-left text-xs text-gray-400">Agent</th>
                <th className="px-3 py-2 text-left text-xs text-gray-400">Status</th>
                <th className="px-3 py-2 text-left text-xs text-gray-400">Return</th>
                <th className="px-3 py-2 text-left text-xs text-gray-400">Win Rate</th>
                <th className="px-3 py-2 text-left text-xs text-gray-400">Trades</th>
                <th className="px-3 py-2 text-left text-xs text-gray-400">Profit Factor</th>
                <th className="px-3 py-2 text-left text-xs text-gray-400">Sharpe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/50">
              {filtered.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-8 text-gray-500">No agent data available</td></tr>
              ) : (
                filtered.map((a, i) => {
                  const name = a.name || a.agent_name || a.agent || `Agent ${i}`
                  const tradesCount = a.total_trades ?? a.trades?.trades ?? 0
                  const status = a.status || (tradesCount >= 10 ? 'PROVEN' : tradesCount >= 3 ? 'ACTIVE' : 'INCUBATOR')
                  const winRate = a.win_rate ?? a.trades?.trade_win_rate ?? a.signals?.win_rate ?? 0
                  const statusColor = status === 'PROVEN' ? 'text-emerald-400' :
                                     status === 'ACTIVE' ? 'text-yellow-400' : 'text-gray-500'
                  return (
                    <tr key={name} className="hover:bg-gray-800/30">
                      <td className="px-3 py-2 text-white font-medium">{name}</td>
                      <td className={`px-3 py-2 text-xs font-bold ${statusColor}`}>{status}</td>
                      <td className={`px-3 py-2 ${(a.total_return || 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {fmtPct(a.total_return ?? a.return_pct ?? 0)}
                      </td>
                      <td className="px-3 py-2 text-gray-300">{fmtNum(winRate, 1)}%</td>
                      <td className="px-3 py-2 text-gray-300">{tradesCount}</td>
                      <td className="px-3 py-2 text-gray-300">{fmtNum(a.profit_factor || 0, 2)}</td>
                      <td className="px-3 py-2 text-gray-300">{fmtNum(a.sharpe || 0, 2)}</td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Weekly Snapshots */}
      {snapshotList.length > 0 && (
        <div>
          <h3 className="text-sm font-bold text-gray-400 mb-2">Weekly Snapshots</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-900/50">
                <tr>
                  <th className="px-3 py-2 text-left text-xs text-gray-400">Week</th>
                  <th className="px-3 py-2 text-left text-xs text-gray-400">Agent</th>
                  <th className="px-3 py-2 text-left text-xs text-gray-400">Trades</th>
                  <th className="px-3 py-2 text-left text-xs text-gray-400">Win Rate</th>
                  <th className="px-3 py-2 text-left text-xs text-gray-400">Weekly %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/50">
                {snapshotList.slice(0, 50).map((s, i) => (
                  <tr key={i} className="hover:bg-gray-800/30">
                    <td className="px-3 py-2 text-gray-400">{s.week_ending || s.week}</td>
                    <td className="px-3 py-2 text-white">{s.agent_name || s.agent}</td>
                    <td className="px-3 py-2 text-gray-300">{s.trades ?? s.total_trades ?? 0}</td>
                    <td className="px-3 py-2 text-gray-300">{fmtNum(s.win_rate || 0, 1)}%</td>
                    <td className={`px-3 py-2 ${(s.weekly_return || 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {fmtPct(s.weekly_return || 0)}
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
