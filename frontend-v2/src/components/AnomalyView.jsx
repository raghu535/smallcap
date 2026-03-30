import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtDollar, fmtNum, fmtPct, fmtPrice, valColor, bullColor } from '../utils/format'

/**
 * AnomalyView - Premium flips, sudden delta changes, volume explosions.
 * Backend returns flat anomaly items with flags as string arrays.
 */

const SEVERITY_STYLE = {
  HIGH: 'bg-red-500/20 text-red-400',
  MED: 'bg-yellow-500/20 text-yellow-400',
}

const FLAG_STYLE = {
  PI_FLIP: 'text-red-400',
  PREM_SURGE: 'text-orange-400',
  DELTA_SPIKE: 'text-yellow-400',
  VOL_EXPLOSION: 'text-purple-400',
  WHALE_SURGE: 'text-blue-400',
  WHALE_EXIT: 'text-red-400',
  SENTIMENT_FLIP: 'text-pink-400',
  SCORE_JUMP: 'text-gray-300',
}

export default function AnomalyView() {
  const { data, loading, error } = useApi(() => api.anomalies(), [])

  if (loading) return <div className="text-gray-500 py-8 text-center">Scanning for anomalies...</div>
  if (error) return <div className="text-red-400 py-8 text-center">{error}</div>

  const anomalies = data?.anomalies || data?.items || []

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs text-gray-500">
          {data?.date} | {data?.count} anomalies detected
        </span>
      </div>

      {anomalies.length === 0 ? (
        <div className="text-gray-500 py-8 text-center">No anomalies detected today</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-900/50 sticky top-0">
              <tr>
                <th className="px-2 py-2 text-left text-xs text-gray-400">Symbol</th>
                <th className="px-2 py-2 text-left text-xs text-gray-400">Sev</th>
                <th className="px-2 py-2 text-left text-xs text-gray-400">Flags</th>
                <th className="px-2 py-2 text-right text-xs text-gray-400">Price</th>
                <th className="px-2 py-2 text-right text-xs text-gray-400">%Chg</th>
                <th className="px-2 py-2 text-right text-xs text-gray-400">PI</th>
                <th className="px-2 py-2 text-right text-xs text-gray-400">DC</th>
                <th className="px-2 py-2 text-right text-xs text-gray-400">Whales</th>
                <th className="px-2 py-2 text-right text-xs text-gray-400">Vol</th>
                <th className="px-2 py-2 text-right text-xs text-gray-400">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/50">
              {anomalies.map((a) => (
                <tr key={a.symbol} className="hover:bg-gray-800/30">
                  <td className="px-2 py-1.5 font-bold text-white">{a.symbol}</td>
                  <td className="px-2 py-1.5">
                    <span className={`px-1.5 py-0.5 rounded text-xs font-bold ${SEVERITY_STYLE[a.severity] || ''}`}>
                      {a.severity}
                    </span>
                  </td>
                  <td className="px-2 py-1.5">
                    <div className="flex flex-wrap gap-1">
                      {(a.flags || []).map((f, i) => {
                        // flags can be strings or objects with type/detail
                        const flagName = typeof f === 'string' ? f : f.type
                        const flagDetail = typeof f === 'object' ? f.detail : null
                        return (
                          <span key={i} className={`text-xs font-bold ${FLAG_STYLE[flagName] || 'text-gray-300'}`} title={flagDetail || ''}>
                            {flagName}
                          </span>
                        )
                      })}
                    </div>
                  </td>
                  <td className="px-2 py-1.5 text-right text-gray-300">{fmtPrice(a.price)}</td>
                  <td className={`px-2 py-1.5 text-right text-xs ${valColor(a.pct_change)}`}>{fmtPct(a.pct_change)}</td>
                  <td className={`px-2 py-1.5 text-right ${valColor(a.pi)}`}>{fmtNum(a.pi, 2)}</td>
                  <td className="px-2 py-1.5 text-right text-gray-300">{fmtNum(a.dc, 2)}</td>
                  <td className="px-2 py-1.5 text-right text-gray-300">{a.whales ?? '--'}</td>
                  <td className="px-2 py-1.5 text-right text-gray-300">{a.volume != null ? fmtNum(a.volume, 1) + 'x' : '--'}</td>
                  <td className="px-2 py-1.5 text-right text-gray-300">{a.score != null ? fmtNum(a.score, 1) : '--'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
