/**
 * client.js — API fetch wrapper for SmallCap backend (port 9180)
 */

const BASE = '' // Vite proxy handles routing to localhost:9180

export async function apiFetch(path, options = {}) {
  try {
    const res = await fetch(`${BASE}${path}`, {
      headers: { 'Content-Type': 'application/json', ...options.headers },
      ...options,
    })
    if (!res.ok) {
      throw new Error(`API ${res.status}: ${res.statusText}`)
    }
    return await res.json()
  } catch (err) {
    console.error(`[API] ${path}:`, err.message)
    throw err
  }
}

/** Upload a file via FormData (no Content-Type header — browser sets boundary) */
export async function apiUpload(path, formData) {
  try {
    const res = await fetch(`${BASE}${path}`, {
      method: 'POST',
      body: formData,
    })
    if (!res.ok) {
      throw new Error(`Upload ${res.status}: ${res.statusText}`)
    }
    return await res.json()
  } catch (err) {
    console.error(`[Upload] ${path}:`, err.message)
    throw err
  }
}

// Convenience methods — mapped to smallcap backend endpoints
export const api = {
  // Flow data — /api/flow/all is the main "all symbols" endpoint
  trends: () => apiFetch('/api/flow/all'),
  whatsNew: () => apiFetch('/api/flow/whatsnew'),
  anomalies: () => apiFetch('/api/flow/anomalies'),
  leaderboard: (period = '1W') => apiFetch(`/api/flow/leaderboard?period=${period}`),
  deep: (sym) => apiFetch(`/api/flow/deep/${sym}`),
  history: (sym) => apiFetch(`/api/symbol/${sym}/flow-history`),

  // Symbol detail
  symbolDetail: (sym) => apiFetch(`/api/symbol/${sym}`),
  symbolHistory: (sym) => apiFetch(`/api/history/${sym}`),
  symbolTrends: (sym) => apiFetch(`/api/trends/${sym}`),

  // Scan & Regime
  scan: () => apiFetch('/api/scan'),
  regime: () => apiFetch('/api/regime'),

  // Options by Expiry — smallcap uses /api/expiry-calendar
  optionsByExpiry: () => apiFetch('/api/expiry-calendar'),

  // Upload — same endpoint pattern
  dates: () => apiFetch('/api/dates'),
  uploadHistory: () => apiFetch('/api/upload-history'),
  uploadFile: (source, file, date) => {
    const fd = new FormData()
    fd.append('file', file)
    return apiUpload(`/upload/${source}?upload_date=${date}`, fd)
  },

  // Day Trades
  dayTrades: (params = {}) => {
    const p = new URLSearchParams()
    if (params.upload_date) p.set('upload_date', params.upload_date)
    if (params.snapshot_time) p.set('snapshot_time', params.snapshot_time)
    return apiFetch(`/day-trades?${p}`)
  },

  // Swing Trades
  swingTrades: (bucket) => {
    const p = new URLSearchParams()
    if (bucket) p.set('bucket', bucket)
    return apiFetch(`/swing-trades?${p}`)
  },

  // E*Trade
  etradeDates: () => apiFetch('/api/etrade/dates'),
  etradeDashboard: (date) => apiFetch(`/api/etrade/dashboard${date ? '?date=' + date : ''}`),
  etradeStrikes: (symbol, date) => apiFetch(`/api/etrade/strikes?symbol=${symbol}&date=${date}`),
  etradeHistory: (days = 30) => apiFetch(`/api/etrade/history?days=${days}`),

  // Intel & Patterns
  intel: () => apiFetch('/api/intel'),
  journeys: () => apiFetch('/api/journeys'),

  // Symbol search
  searchSymbols: (q) => apiFetch(`/api/symbols/search?q=${q}`),

  // Morning snapshots
  morningSnapshots: () => apiFetch('/api/morning-snapshots'),

  // Cumulative flow data (stub — endpoint not yet implemented, falls back gracefully)
  cumulative: (days = 1) => apiFetch(`/api/flow/cumulative?days=${days}`),

  // Whale Calendar (expiry-based grouping)
  whaleExpiry: () => apiFetch('/api/expiry-calendar'),

  // Whale Tape (individual trades feed)
  whaleTape: (minPrem, limit = 100) => {
    const p = new URLSearchParams()
    if (minPrem) p.set('min_premium', minPrem)
    if (limit) p.set('limit', limit)
    return apiFetch(`/whale-tape?${p}`)
  },

  // Earnings (placeholder — endpoint not yet implemented)
  earnings: () => apiFetch('/api/earnings').catch(() => ({ earnings: [] })),
}
