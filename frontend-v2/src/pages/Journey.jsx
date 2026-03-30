import { useState, useMemo } from 'react'
import useApi from '../hooks/useApi'
import { api } from '../api/client'
import { normalizeList } from '../api/fieldMap'
import AllColumnsTable from '../components/AllColumnsTable'
import WhatsNew from '../components/WhatsNew'
import TimeframeTable from '../components/TimeframeTable'
import DeepView from '../components/DeepView'
import AnomalyView from '../components/AnomalyView'
import SymbolDetail from '../components/SymbolDetail'
import WhaleCalendar from '../components/WhaleCalendar'
import WhaleTape from '../components/WhaleTape'

const TABS = [
  { key: 'new',        label: "What's New" },
  { key: 'all',        label: 'All Stocks' },
  { key: '1d',         label: '1D' },
  { key: '3d',         label: '3D' },
  { key: '5d',         label: '5D' },
  { key: '10d',        label: '10D' },
  { key: '1m',         label: '1M' },
  { key: 'ytd',        label: '3M/YTD' },
  { key: 'deep',       label: 'Deep View' },
  { key: 'anom',       label: 'Anomalies' },
  { key: 'whale_cal',  label: 'Whale Calendar' },
  { key: 'whale_tape', label: 'Whale Tape' },
]

const TIMEFRAME_TABS = ['1d', '3d', '5d', '10d', '1m', 'ytd']

export default function Journey() {
  const [activeTab, setActiveTab] = useState('new')
  const [expandedSymbol, setExpandedSymbol] = useState(null)

  const { data: trendData, loading: trendLoading } = useApi(() => api.trends(), [])

  const allRows = useMemo(() => {
    if (!trendData) return []
    const raw = Array.isArray(trendData) ? trendData : (trendData.items || trendData.symbols || trendData.data || [])
    return normalizeList(raw)
  }, [trendData])

  // Raw trend rows (not normalized — keep original field names for direction data)
  const rawTrendRows = useMemo(() => {
    if (!trendData) return []
    return Array.isArray(trendData) ? trendData : (trendData.items || trendData.symbols || trendData.data || [])
  }, [trendData])

  function handleRowClick(row) {
    setExpandedSymbol(expandedSymbol === row.symbol ? null : row.symbol)
  }

  return (
    <div>
      {/* Tab bar */}
      <div className="flex gap-1 mb-4 overflow-x-auto pb-1">
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => { setActiveTab(t.key); setExpandedSymbol(null) }}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
              activeTab === t.key
                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                : 'bg-gray-800/50 text-gray-400 border border-gray-700/50 hover:text-gray-200'
            }`}
          >
            {t.label}
            {t.key === 'all' && allRows.length > 0 && (
              <span className="ml-1 text-gray-500">({allRows.length})</span>
            )}
          </button>
        ))}
      </div>

      {/* Date indicator */}
      {trendData?.date && (
        <div className="text-xs text-gray-500 mb-2">Data: {trendData.date}</div>
      )}

      {/* Tab content */}
      {activeTab === 'new' && <WhatsNew />}

      {activeTab === 'deep' && <DeepView />}

      {activeTab === 'anom' && <AnomalyView />}

      {/* Timeframe tabs — raw data + direction/confidence */}
      {TIMEFRAME_TABS.includes(activeTab) && (
        trendLoading
          ? <div className="text-center py-12 text-gray-500">Loading flow data...</div>
          : <TimeframeTable rows={rawTrendRows} timeframe={activeTab} />
      )}

      {activeTab === 'all' && (
        trendLoading
          ? <div className="text-center py-12 text-gray-500">Loading flow data...</div>
          : <AllColumnsTable
              rows={allRows}
              onRowClick={handleRowClick}
              expandedSymbol={expandedSymbol}
              expandedContent={expandedSymbol ? <SymbolDetail symbol={expandedSymbol} /> : null}
            />
      )}

      {activeTab === 'whale_cal' && <WhaleCalendar />}

      {activeTab === 'whale_tape' && <WhaleTape />}
    </div>
  )
}
