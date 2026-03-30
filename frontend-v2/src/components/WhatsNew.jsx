import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { fmtDollar, fmtNum, fmtPrice, fmtPct, valColor, bullColor } from '../utils/format'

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

// Columns matching actual whatsnew API response (today sub-object fields)
const COLUMNS = [
  { key: 'symbol',     label: 'Symbol',    align: 'left',  fmt: v => v },
  { key: 'price',      label: 'Price',     align: 'right', fmt: v => fmtPrice(v) },
  { key: 'pct_change', label: '%Chg',      align: 'right', fmt: v => v != null ? `${v > 0 ? '+' : ''}${fmtNum(v, 1)}%` : '--', color: v => valColor(v) },
  { key: 'flags',      label: 'Flags',     align: 'left',  fmt: () => null, isFlags: true },
  { key: 'net_prem',   label: 'Net Prem',  align: 'right', fmt: v => fmtDollar(v), color: v => valColor(v) },
  { key: 'pi',         label: 'PI',        align: 'right', fmt: v => fmtNum(v, 2), color: v => valColor(v) },
  { key: 'dc',         label: 'DC',        align: 'right', fmt: v => fmtNum(v, 2) },
  { key: 'whales',     label: 'Whales',    align: 'right', fmt: v => v ?? '--' },
  { key: 'bull_pct',   label: 'Bull%',     align: 'right', fmt: v => v != null ? `${Math.round(v)}%` : '--', color: v => bullColor(v) },
  { key: 'vol',        label: 'Vol Spike', align: 'right', fmt: v => v != null ? fmtNum(v, 1) + 'x' : '--' },
  { key: 'score',      label: 'Score',     align: 'right', fmt: v => v != null ? fmtNum(v, 1) : '--' },
]

/** Flatten whatsnew item: merge today sub-object into top-level row */
function flattenRow(item) {
  const t = item.today || {}
  return {
    symbol: item.symbol,
    price: item.price,
    pct_change: item.pct_change,
    flags: item.flags || [],
    flag_count: item.flag_count || 0,
    net_prem: t.net_prem,
    pi: t.pi,
    dc: t.dc,
    whales: t.whales,
    bull_pct: t.bull_pct,
    vol: t.vol,
    score: t.score,
    // Keep yesterday for potential comparison display
    yesterday: item.yesterday,
  }
}

export default function WhatsNew() {
  const navigate = useNavigate()
  const { data, loading, error } = useApi(() => api.whatsNew(), [])
  const [sortCol, setSortCol] = useState('flag_count')
  const [sortAsc, setSortAsc] = useState(false)
  const [search, setSearch] = useState('')

  const rawItems = data?.symbols || data?.items || []

  const filtered = useMemo(() => {
    if (!rawItems.length) return []
    let rows = rawItems.map(flattenRow)
    if (search) {
      const q = search.toUpperCase()
      rows = rows.filter(r => r.symbol?.includes(q))
    }
    return [...rows].sort((a, b) => {
      let va = a[sortCol], vb = b[sortCol]
      if (sortCol === 'net_prem' && !sortAsc) {
        va = Math.abs(va || 0); vb = Math.abs(vb || 0)
      }
      const na = Number(va), nb = Number(vb)
      if (Number.isFinite(na) && Number.isFinite(nb)) return sortAsc ? na - nb : nb - na
      return sortAsc ? String(va ?? '').localeCompare(String(vb ?? '')) : String(vb ?? '').localeCompare(String(va ?? ''))
    })
  }, [rawItems, sortCol, sortAsc, search])

  function toggleSort(col) {
    if (sortCol === col) setSortAsc(v => !v)
    else { setSortCol(col); setSortAsc(false) }
  }

  if (loading) return <div className="text-gray-500 py-8 text-center">Loading what's new...</div>
  if (error) return <div className="text-red-400 py-8 text-center">{error}</div>
  if (!rawItems.length) return <div className="text-gray-500 py-8 text-center">No changes detected today</div>

  return (
    <div>
      <div className="flex items-center justify-between mb-3 gap-4">
        <span className="text-xs text-gray-500">
          Date: {data.today || data.date} | {data.count} symbols with changes
        </span>
        <input
          type="text"
          placeholder="Search symbol..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="bg-gray-800 border border-gray-700 rounded px-2 py-1 text-xs text-white w-32"
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-900/50 sticky top-0 z-10">
            <tr>
              {COLUMNS.map(col => (
                <th key={col.key}
                    className={`px-2 py-2 text-${col.align} text-xs text-gray-400 cursor-pointer hover:text-gray-200 select-none whitespace-nowrap`}
                    onClick={() => toggleSort(col.key)}>
                  {col.label}
                  {sortCol === col.key && <span className="ml-1">{sortAsc ? '▲' : '▼'}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800/50">
            {filtered.map(row => (
              <tr key={row.symbol}
                  className="hover:bg-gray-800/30 cursor-pointer"
                  onClick={() => navigate(`/symbol/${row.symbol}`)}>
                {COLUMNS.map(col => {
                  if (col.isFlags) {
                    return (
                      <td key={col.key} className="px-2 py-1.5">
                        <div className="flex flex-wrap gap-1">
                          {(row.flags || []).map((f, i) => (
                            <span key={i} className={`text-xs font-bold ${FLAG_STYLE[f] || 'text-gray-300'}`}>{f}</span>
                          ))}
                        </div>
                      </td>
                    )
                  }
                  const val = row[col.key]
                  const colorClass = col.color ? col.color(val) : 'text-gray-300'
                  return (
                    <td key={col.key}
                        className={`px-2 py-1.5 whitespace-nowrap ${col.align === 'right' ? 'text-right' : ''} ${col.key === 'symbol' ? 'font-bold text-white' : colorClass}`}>
                      {col.fmt(val)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
