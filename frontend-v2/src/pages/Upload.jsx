import { useState, useCallback } from 'react'
import { api } from '../api/client'

const SOURCES = [
  { key: 'marketcap', label: 'Market CAP', color: 'emerald' },
  { key: 'unusualwhales', label: 'Unusual Whales', color: 'blue' },
  { key: 'etrade', label: 'E*Trade', color: 'purple' },
]

function DropZone({ source, date, onComplete }) {
  const [status, setStatus] = useState('idle') // idle | uploading | success | error
  const [message, setMessage] = useState('')
  const [dragOver, setDragOver] = useState(false)

  const handleFile = useCallback(async (file) => {
    if (!file) return
    setStatus('uploading')
    setMessage(`Uploading ${file.name}...`)
    try {
      const result = await api.uploadFile(source.key, file, date)
      const rows = result.rows_imported || result.rows || result.count || '?'
      setStatus('success')
      setMessage(`${rows} rows imported. Scoring triggered.`)
      onComplete?.(source.key)
    } catch (err) {
      setStatus('error')
      setMessage(err.message)
    }
  }, [source.key, date, onComplete])

  const onDrop = useCallback((e) => {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files[0]
    handleFile(file)
  }, [handleFile])

  const onFileInput = (e) => {
    handleFile(e.target.files[0])
  }

  const borderColor = {
    idle: 'border-gray-700',
    uploading: 'border-yellow-500/50',
    success: 'border-emerald-500/50',
    error: 'border-red-500/50',
  }[status]

  const bgDrag = dragOver ? 'bg-gray-700/30' : 'bg-gray-900'

  return (
    <div
      className={`${bgDrag} ${borderColor} border-2 border-dashed rounded-lg p-6 text-center transition-colors`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
    >
      <div className={`text-sm font-bold mb-2 text-${source.color}-400`}>{source.label}</div>
      <div className="text-xs text-gray-500 mb-3">Drag & drop .csv or .xlsx</div>
      <label className="inline-block px-3 py-1.5 bg-gray-800 text-gray-300 text-xs rounded cursor-pointer hover:bg-gray-700 transition-colors">
        Browse File
        <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={onFileInput} />
      </label>
      {status !== 'idle' && (
        <div className={`mt-3 text-xs ${
          status === 'uploading' ? 'text-yellow-400' :
          status === 'success' ? 'text-emerald-400' :
          'text-red-400'
        }`}>
          {status === 'uploading' && <span className="inline-block animate-spin mr-1">⟳</span>}
          {message}
        </div>
      )}
    </div>
  )
}

export default function Upload() {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <h1 className="text-lg font-bold text-gray-200">Upload Data</h1>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="bg-gray-800 border border-gray-700 text-gray-200 text-sm rounded px-3 py-1.5"
        />
        <span className="text-xs text-amber-400/60">Small Cap (&lt;$30)</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {SOURCES.map(src => (
          <DropZone key={src.key} source={src} date={date} />
        ))}
      </div>

      <div className="text-xs text-gray-600">
        Upload order: Market CAP → Unusual Whales → E*Trade.
        Scoring recalculates automatically after each upload. Stocks ≥$30 filtered out.
      </div>
    </div>
  )
}
