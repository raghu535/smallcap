/**
 * format.js - Number formatting, color helpers, and display utilities
 */

function toFiniteNumber(val) {
  if (val === null || val === undefined) return null
  if (typeof val === 'string' && val.trim() === '') return null
  const n = Number(val)
  return Number.isFinite(n) ? n : null
}

/** Format dollar amount: $1.2M, $500K, $1,234 */
export function fmtDollar(val) {
  const n = toFiniteNumber(val)
  if (n === null) return '--'
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(0)}K`
  return `${sign}$${abs.toFixed(0)}`
}

/** Format percentage: +3.5%, -1.2% */
export function fmtPct(val, decimals = 1) {
  const n = toFiniteNumber(val)
  if (n === null) return '--'
  const sign = n > 0 ? '+' : ''
  return `${sign}${n.toFixed(decimals)}%`
}

/** Format number with fixed decimals, or '--' */
export function fmtNum(val, decimals = 2) {
  const n = toFiniteNumber(val)
  if (n === null) return '--'
  return n.toFixed(decimals)
}

/** Format integer, or '--' */
export function fmtInt(val) {
  const n = toFiniteNumber(val)
  if (n === null) return '--'
  return Math.round(n).toLocaleString()
}

/** Format price: $123.45 */
export function fmtPrice(val) {
  const n = toFiniteNumber(val)
  if (n === null) return '--'
  return `$${n.toFixed(2)}`
}

/** Format x-ratio: 1.5x */
export function fmtRatio(val, decimals = 1) {
  const n = toFiniteNumber(val)
  if (n === null) return '--'
  return `${n.toFixed(decimals)}x`
}

/** Color class for positive/negative values */
export function valColor(val) {
  const n = toFiniteNumber(val)
  if (n === null) return 'text-gray-400'
  if (n > 0) return 'text-emerald-400'
  if (n < 0) return 'text-red-400'
  return 'text-gray-400'
}

/** Color class for bull percentage (green > 60, red < 40) */
export function bullColor(pct) {
  const n = toFiniteNumber(pct)
  if (n === null) return 'text-gray-400'
  if (n >= 60) return 'text-emerald-400'
  if (n <= 40) return 'text-red-400'
  return 'text-yellow-400'
}

/** Color class for score */
export function scoreColor(score) {
  const n = toFiniteNumber(score)
  if (n === null) return 'text-gray-400'
  if (n >= 70) return 'text-emerald-400'
  if (n >= 40) return 'text-yellow-400'
  return 'text-red-400'
}
