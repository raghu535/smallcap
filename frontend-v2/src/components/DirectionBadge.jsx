/**
 * DirectionBadge — LONG/SHORT badge with confidence level
 */
export default function DirectionBadge({ direction, confidence }) {
  if (!direction) return <span className="text-gray-500">--</span>

  const isLong = direction === 'LONG'
  const bg = isLong ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'
  const confColor = confidence === 'HIGH' ? 'text-yellow-400' :
                    confidence === 'MED' ? 'text-gray-300' : 'text-gray-500'

  return (
    <span className="inline-flex items-center gap-1">
      <span className={`px-1.5 py-0.5 rounded text-xs font-bold ${bg}`}>
        {direction}
      </span>
      {confidence && (
        <span className={`text-[10px] ${confColor}`}>{confidence}</span>
      )}
    </span>
  )
}
