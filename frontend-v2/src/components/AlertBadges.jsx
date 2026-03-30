/**
 * AlertBadges — Colored pills for exhaustion flags + earnings
 */

const FLAG_STYLES = {
  DELTA_SPIKE:    'bg-red-500/20 text-red-400',
  VOL_EXHAUSTION: 'bg-orange-500/20 text-orange-400',
  VOL_EXHAUST:    'bg-orange-500/20 text-orange-400',
  PREMIUM_TRAP:   'bg-yellow-500/20 text-yellow-400',
  PREM_FLIP:      'bg-yellow-500/20 text-yellow-400',
  CROWDED:        'bg-purple-500/20 text-purple-400',
  WHALE_HEDGING:  'bg-blue-500/20 text-blue-400',
  EARN:           'bg-orange-500/20 text-orange-300',
}

const FLAG_SHORT = {
  DELTA_SPIKE: 'DELTA',
  VOL_EXHAUSTION: 'VOL',
  VOL_EXHAUST: 'VOL',
  PREMIUM_TRAP: 'TRAP',
  PREM_FLIP: 'FLIP',
  CROWDED: 'CROWD',
  WHALE_HEDGING: 'HEDGE',
  EARN: 'E',
}

export default function AlertBadges({ flags, hasEarnings = false }) {
  const parsed = parseFlags(flags)
  if (hasEarnings && !parsed.includes('EARN')) {
    parsed.push('EARN')
  }
  if (parsed.length === 0) return null

  return (
    <span className="inline-flex gap-1 flex-wrap">
      {parsed.map((flag) => (
        <span
          key={flag}
          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
            FLAG_STYLES[flag] || 'bg-gray-600/30 text-gray-400'
          }`}
          title={flag}
        >
          {FLAG_SHORT[flag] || flag}
        </span>
      ))}
    </span>
  )
}

function parseFlags(flags) {
  if (!flags) return []
  if (Array.isArray(flags)) return flags
  if (typeof flags === 'string') {
    return flags.split(',').map(f => f.trim()).filter(Boolean)
  }
  return []
}
