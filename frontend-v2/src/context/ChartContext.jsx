import { createContext, useContext, useState, useCallback } from 'react'

const ChartContext = createContext(null)

export function ChartProvider({ children }) {
  const [chartSymbol, setChartSymbol] = useState(null)
  const openChart = useCallback((sym) => setChartSymbol(sym), [])
  const closeChart = useCallback(() => setChartSymbol(null), [])

  return (
    <ChartContext.Provider value={{ chartSymbol, openChart, closeChart }}>
      {children}
    </ChartContext.Provider>
  )
}

export function useChart() {
  const ctx = useContext(ChartContext)
  if (!ctx) throw new Error('useChart must be used within ChartProvider')
  return ctx
}
