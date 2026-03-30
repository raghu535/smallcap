import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useChart } from '../context/ChartContext'

export default function ChartPanel() {
  const { chartSymbol, closeChart } = useChart()
  const navigate = useNavigate()
  const panelRef = useRef(null)
  const containerRef = useRef(null)
  const loadedSymbolRef = useRef(null)
  const isOpen = !!chartSymbol

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return
    const handler = (e) => { if (e.key === 'Escape') closeChart() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isOpen, closeChart])

  // Create/update TradingView widget when symbol changes
  useEffect(() => {
    if (!chartSymbol || !containerRef.current) return

    // Same symbol — don't reload (preserves indicators when closing/reopening)
    if (loadedSymbolRef.current === chartSymbol) return

    loadedSymbolRef.current = chartSymbol

    // Clear previous widget
    containerRef.current.innerHTML = ''

    // Create a container div for the widget
    const widgetDiv = document.createElement('div')
    widgetDiv.className = 'tradingview-widget-container'
    widgetDiv.style.height = '100%'
    widgetDiv.style.width = '100%'

    const innerDiv = document.createElement('div')
    innerDiv.className = 'tradingview-widget-container__widget'
    innerDiv.style.height = '100%'
    innerDiv.style.width = '100%'
    widgetDiv.appendChild(innerDiv)

    // Create the script that TradingView's embed widget expects
    const script = document.createElement('script')
    script.type = 'text/javascript'
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js'
    script.async = true
    script.textContent = JSON.stringify({
      symbol: chartSymbol,
      interval: 'D',
      timezone: 'America/New_York',
      theme: 'dark',
      style: '1',
      locale: 'en',
      allow_symbol_change: true,
      save_image: true,
      hide_side_toolbar: false,
      withdateranges: true,
      calendar: false,
      support_host: 'https://www.tradingview.com',
      width: '100%',
      height: '100%',
    })

    widgetDiv.appendChild(script)
    containerRef.current.appendChild(widgetDiv)
  }, [chartSymbol])

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/40 z-40 transition-opacity duration-300 ${
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={closeChart}
      />

      {/* Panel */}
      <div
        ref={panelRef}
        className={`fixed top-0 right-0 bottom-0 z-50 bg-gray-950 border-l border-gray-700 flex flex-col
          w-full md:w-[55vw] lg:w-[50vw]
          transition-transform duration-300 ease-in-out
          ${isOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-gray-800 bg-gray-900/80">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold text-white">{chartSymbol}</span>
            <button
              onClick={() => { navigate(`/symbol/${chartSymbol}`); closeChart() }}
              className="text-xs text-emerald-400 hover:text-emerald-300 underline"
            >
              Full Detail
            </button>
          </div>
          <button
            onClick={closeChart}
            className="text-gray-400 hover:text-white text-xl px-2"
            title="Close (Esc)"
          >
            ✕
          </button>
        </div>

        {/* Chart container — TradingView widget renders here */}
        <div className="flex-1 min-h-0">
          <div ref={containerRef} className="w-full h-full" />
        </div>
      </div>
    </>
  )
}
