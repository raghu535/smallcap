/**
 * Sparkline — Inline SVG premium trend chart (7-day)
 */
export default function Sparkline({ data, width = 80, height = 24 }) {
  if (!data || data.length < 2) return <span className="text-gray-600">--</span>

  const values = data.map(Number).filter(Number.isFinite)
  if (values.length < 2) return <span className="text-gray-600">--</span>

  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1

  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width
    const y = height - ((v - min) / range) * (height - 4) - 2
    return `${x},${y}`
  }).join(' ')

  const isUp = values[values.length - 1] > values[0]
  const color = isUp ? '#34d399' : '#f87171'

  return (
    <svg width={width} height={height} className="inline-block">
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
