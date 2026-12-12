import { LucideIcon } from 'lucide-react'

interface StatCardProps {
  icon: LucideIcon
  label: string
  value: string | number
  trend?: {
    value: number
    isPositive: boolean
  }
  iconColor?: string
  variant?: 'dark' | 'light'
}

export function StatCard({
  icon: Icon,
  label,
  value,
  trend,
  iconColor = 'from-slate-600 to-slate-700',
  variant = 'dark',
}: StatCardProps) {
  if (variant === 'light') {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-6 transition-all duration-300 hover:border-slate-400 hover:shadow-lg">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <p className="mb-2 text-sm text-gray-600">{label}</p>
            <p className="text-3xl font-bold text-slate-800">{value}</p>
            {trend && (
              <p
                className={`mt-2 text-sm ${trend.isPositive ? 'text-orange-600' : 'text-slate-700'}`}
              >
                {trend.isPositive ? '↑' : '↓'} {Math.abs(trend.value)}%
              </p>
            )}
          </div>
          <div
            className={`bg-gradient-to-r p-3 ${iconColor} rounded-xl shadow-sm`}
          >
            <Icon className="h-6 w-6 text-white" />
          </div>
        </div>
      </div>
    )
  }

  // Dark variant (original)
  return (
    <div className="rounded-2xl border border-gray-700/50 bg-gray-800/50 p-6 backdrop-blur-xl transition-all duration-300 hover:border-slate-400/50">
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <p className="mb-2 text-sm text-gray-400">{label}</p>
          <p className="bg-gradient-to-r from-slate-400 to-slate-300 bg-clip-text text-3xl font-bold text-transparent">
            {value}
          </p>
          {trend && (
            <p
              className={`mt-2 text-sm ${trend.isPositive ? 'text-orange-400' : 'text-slate-400'}`}
            >
              {trend.isPositive ? '↑' : '↓'} {Math.abs(trend.value)}%
            </p>
          )}
        </div>
        <div className={`bg-gradient-to-r p-3 ${iconColor} rounded-xl`}>
          <Icon className="h-6 w-6 text-white" />
        </div>
      </div>
    </div>
  )
}
