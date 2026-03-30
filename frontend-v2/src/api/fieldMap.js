/**
 * fieldMap.js - Single point of truth for backend field names.
 */

const FIELD_MAP = {
  // Market CAP raw -> display names
  mc_call_delta: 'call_delta',
  mc_put_delta: 'put_delta',
  mc_call_premium: 'call_premium',
  mc_put_premium: 'put_premium',
  mc_call_gamma: 'call_gamma',
  mc_put_gamma: 'put_gamma',
  mc_volume: 'volume',
  mc_avg_volume: 'avg_volume',
  mc_iv30: 'iv30',
  mc_iv30_vs_hv30: 'iv_vs_hv',

  // Unusual Whales -> display names
  uw_whale_count: 'whale_count',
  uw_bullish_pct: 'whale_bull_pct',
  uw_avg_dte: 'whale_avg_dte',
  uw_total_premium: 'whale_premium',
  uw_largest_trade: 'whale_largest',
  uw_bearish_count: 'whale_bearish_count',
  uw_bullish_count: 'whale_bullish_count',

  // E*Trade -> display names
  et_max_call_vol_ratio: 'et_vol_ratio',
  et_total_dollar_volume: 'et_dollar_vol',
  et_total_option_volume: 'et_option_vol',
  et_hot_strikes: 'et_hot_strikes',

  // Computed metrics -> display names
  premium_imbalance: 'pi',
  delta_conviction: 'delta',
  combined_score: 'score',
  volume_spike: 'vol_ratio',
  sigma2_pct_change: 'sigma2',
  smart_money_flow: 'smart_flow',
  gamma_squeeze_score: 'gamma_score',
}

function toNumOrNull(v) {
  if (v === null || v === undefined) return null
  if (typeof v === 'string' && v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function num(v) {
  const n = toNumOrNull(v)
  return n === null ? 0 : n
}

/**
 * Normalize one backend row.
 * - Rename fields per FIELD_MAP
 * - Preserve nulls for source fields
 * - Compute net_premium/net_delta only when at least one operand exists
 */
export function normalize(row) {
  if (!row) return null
  const out = { ...row }

  for (const [from, to] of Object.entries(FIELD_MAP)) {
    if (from in out && !(to in out)) {
      out[to] = out[from]
    }
  }

  const callPremRaw = out.call_premium ?? out.mc_call_premium
  const putPremRaw = out.put_premium ?? out.mc_put_premium
  const hasPrem = toNumOrNull(callPremRaw) !== null || toNumOrNull(putPremRaw) !== null
  out.net_premium = hasPrem ? (num(callPremRaw) - num(putPremRaw)) : null

  const callDeltaRaw = out.call_delta ?? out.mc_call_delta
  const putDeltaRaw = out.put_delta ?? out.mc_put_delta
  const hasDelta = toNumOrNull(callDeltaRaw) !== null || toNumOrNull(putDeltaRaw) !== null
  out.net_delta = hasDelta ? (num(callDeltaRaw) + num(putDeltaRaw)) : null

  const scoreRaw = out.score ?? out.combined_score
  out.score = toNumOrNull(scoreRaw)

  return out
}

export function normalizeList(rows) {
  if (!Array.isArray(rows)) return []
  return rows.map(normalize)
}

export default FIELD_MAP
