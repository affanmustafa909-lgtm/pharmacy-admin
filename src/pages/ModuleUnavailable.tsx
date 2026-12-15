import { ArrowLeft, Wrench } from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import type { SidebarSubItem } from '../erpNav'

export function ModuleUnavailablePage({
  item,
  onOpenAllModules,
}: {
  item: SidebarSubItem
  onOpenAllModules: () => void
}) {
  const { go } = useDashboard()

  return (
    <div className="erp-stack">
      <div className="card erp-unavailable-card">
        <div className="erp-unavailable-icon">
          <Wrench size={26} />
        </div>
        <span className="erp-badge erp-badge-slate">Not Yet Implemented</span>
        <h1 className="erp-h1" style={{ marginTop: 8 }}>{item.label}</h1>
        <p className="erp-sub" style={{ maxWidth: 520, margin: '0 auto' }}>
          {item.description}
        </p>
        <p className="erp-sub" style={{ maxWidth: 520, margin: '8px auto 0' }}>
          Hera Admin never displays simulated or placeholder ERP data. When backend support for{' '}
          <strong>{item.label}</strong> is added, this screen will connect directly to live records.
        </p>
        <div className="action-row" style={{ justifyContent: 'center', marginTop: 20 }}>
          <button type="button" className="primary" onClick={() => go('overview')}>
            <ArrowLeft size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Back to Dashboard
          </button>
          <button type="button" onClick={onOpenAllModules}>
            Browse All Modules
          </button>
          <button type="button" onClick={() => go('reports')}>
            Open Reports
          </button>
        </div>
      </div>
    </div>
  )
}
