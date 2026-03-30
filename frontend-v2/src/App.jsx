import { Routes, Route } from 'react-router-dom'
import { ChartProvider } from './context/ChartContext'
import Nav from './components/Nav'
import ChartPanel from './components/ChartPanel'
import Journey from './pages/Journey'
import Dashboard from './pages/Dashboard'
import Upload from './pages/Upload'
import Trades from './pages/Trades'
import DayTrades from './pages/DayTrades'
import EtradeDash from './pages/EtradeDash'
import SymbolOverview from './pages/SymbolOverview'
import OptionsByExpiry from './pages/OptionsByExpiry'

export default function App() {
  return (
    <ChartProvider>
    <div className="min-h-screen">
      <Nav />
      <main className="ui-readable w-full px-2 sm:px-3 md:px-4 lg:px-6 py-4">
        <Routes>
          <Route path="/" element={<Journey />} />
          <Route path="/journey" element={<Journey />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/upload" element={<Upload />} />
          <Route path="/trades" element={<Trades />} />
          <Route path="/day-trades" element={<DayTrades />} />
          <Route path="/etrade" element={<EtradeDash />} />
          <Route path="/options-by-expiry" element={<OptionsByExpiry />} />
          <Route path="/symbol/:ticker" element={<SymbolOverview />} />
        </Routes>
      </main>
      <ChartPanel />
    </div>
    </ChartProvider>
  )
}
