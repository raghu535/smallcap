import { NavLink } from 'react-router-dom'

const groups = [
  {
    label: 'Analysis',
    links: [
      { to: '/', label: 'Journey' },
      { to: '/dashboard', label: 'Dashboard' },
    ],
  },
  {
    label: 'Data',
    links: [
      { to: '/upload', label: 'Upload' },
      { to: '/etrade', label: 'E*Trade' },
    ],
  },
  {
    label: 'Trading',
    links: [
      { to: '/trades', label: 'Swing Trades' },
      { to: '/day-trades', label: 'Day Trades' },
    ],
  },
  {
    label: 'Research',
    links: [
      { to: '/options-by-expiry', label: 'By Expiry' },
    ],
  },
]

export default function Nav() {
  return (
    <nav className="bg-gray-900 border-b border-gray-800 px-4 py-2 flex items-center gap-1 overflow-x-auto">
      <span className="text-lg font-bold text-amber-400 mr-3 whitespace-nowrap">SmallCap Flow</span>
      {groups.map((group, gi) => (
        <div key={group.label} className="flex items-center">
          {gi > 0 && <div className="w-px h-4 bg-gray-700 mx-1.5" />}
          {group.links.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `text-sm font-medium px-2.5 py-1.5 rounded transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-amber-500/20 text-amber-400'
                    : 'text-gray-400 hover:text-gray-200'
                }`
              }
            >
              {label}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}
