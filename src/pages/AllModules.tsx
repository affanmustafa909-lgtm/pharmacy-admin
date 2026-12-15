import { useMemo, useState } from 'react'
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Clock,
  CreditCard,
  Layers,
  Pill,
  Search,
  ShieldCheck,
  ShoppingBag,
  Wrench,
} from 'lucide-react'
import { useDashboard } from '../context/DashboardContext'
import {
  ALL_ECOSYSTEM_MODULES,
  ECOSYSTEM_CATEGORIES,
  type EcosystemCategoryId,
  type EcosystemModuleItem,
  type SourceAppLabel,
} from '../ecosystemCatalog'
import type { ModuleImplementationStatus, SidebarSubItem } from '../erpNav'

function StatusPill({ status }: { status: ModuleImplementationStatus }) {
  if (status === 'implemented') {
    return (
      <span className="erp-badge erp-badge-green">
        <CheckCircle2 size={12} /> Active
      </span>
    )
  }
  if (status === 'partial') {
    return (
      <span className="erp-badge erp-badge-amber">
        <Clock size={12} /> Partial
      </span>
    )
  }
  return (
    <span className="erp-badge erp-badge-slate">
      <Wrench size={12} /> Not implemented
    </span>
  )
}

function CategoryIcon({ id }: { id: EcosystemCategoryId }) {
  const s = { marginRight: 6, verticalAlign: '-2px' } as const
  if (id === 'business-mgmt') return <Briefcase size={16} style={s} />
  if (id === 'pharmacy-ops') return <ShoppingBag size={16} style={s} />
  if (id === 'inventory-purchasing') return <Pill size={16} style={s} />
  if (id === 'finance-accounting') return <CreditCard size={16} style={s} />
  if (id === 'reports-analytics') return <BarChart3 size={16} style={s} />
  if (id === 'staff-admin') return <ShieldCheck size={16} style={s} />
  return <Layers size={16} style={s} />
}

function SourceBadge({ source }: { source: SourceAppLabel }) {
  return (
    <span className="erp-badge erp-badge-slate" style={{ fontSize: 11, padding: '2px 7px', fontWeight: 600 }}>
      {source}
    </span>
  )
}

export function AllModulesPage({
  onSelectUnavailable,
}: {
  onSelectUnavailable: (item: SidebarSubItem) => void
}) {
  const { go, snapshot } = useDashboard()
  const [query, setQuery] = useState('')
  const [filterStatus, setFilterStatus] = useState<'all' | ModuleImplementationStatus>('all')
  const [filterCategory, setFilterCategory] = useState<'all' | EcosystemCategoryId>('all')
  const isOwner = snapshot?.admin.roleKey === 'ADMIN' || snapshot?.admin.deskRole === 'OWNER'

  const visibleAll = useMemo(
    () => ALL_ECOSYSTEM_MODULES.filter((m) => !m.ownerOnly || isOwner),
    [isOwner],
  )

  const stats = useMemo(
    () => ({
      total: visibleAll.length,
      implemented: visibleAll.filter((i) => i.status === 'implemented').length,
      partial: visibleAll.filter((i) => i.status === 'partial').length,
      missing: visibleAll.filter((i) => i.status === 'missing').length,
    }),
    [visibleAll],
  )

  const q = query.trim().toLowerCase()

  function handleCardClick(mod: EcosystemModuleItem) {
    if (mod.unavailableItem) {
      onSelectUnavailable(mod.unavailableItem)
      return
    }
    if (mod.adminPage) {
      go(mod.adminPage, mod.adminSearch)
    }
  }

  return (
    <div className="erp-stack">
      <div className="erp-page-head">
        <div>
          <h1 className="erp-h1">Module Directory</h1>
          <p className="erp-sub">
            Clean Hera Pharmacy business suite across operations, inventory, finance, reporting, and administration.
          </p>
        </div>
        <div className="erp-stat-strip">
          <span className="erp-badge erp-badge-green">{stats.implemented} Active</span>
          {stats.partial > 0 ? <span className="erp-badge erp-badge-amber">{stats.partial} Partial</span> : null}
          {stats.missing > 0 ? <span className="erp-badge erp-badge-slate">{stats.missing} Missing</span> : null}
        </div>
      </div>

      <div className="erp-toolbar card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <div className="erp-search-box" style={{ flex: '1 1 240px' }}>
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search business modules and workflows..."
            />
          </div>
          <div className="erp-filter-pills">
            {(['all', 'implemented', 'partial', 'missing'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={filterStatus === st ? 'chip on' : 'chip'}
                onClick={() => setFilterStatus(st)}
              >
                {st === 'all'
                  ? `All (${stats.total})`
                  : st === 'implemented'
                    ? 'Active'
                    : st === 'partial'
                      ? 'Partial'
                      : 'Not implemented'}
              </button>
            ))}
          </div>
        </div>

        <div className="erp-filter-pills" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className={filterCategory === 'all' ? 'chip on' : 'chip'}
            onClick={() => setFilterCategory('all')}
          >
            All Categories
          </button>
          {ECOSYSTEM_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={filterCategory === cat.id ? 'chip on' : 'chip'}
              onClick={() => setFilterCategory(cat.id)}
            >
              {cat.title}
            </button>
          ))}
        </div>
      </div>

      {ECOSYSTEM_CATEGORIES.filter((cat) => filterCategory === 'all' || filterCategory === cat.id).map((cat) => {
        const items = visibleAll.filter(
          (m) =>
            m.category === cat.id &&
            (filterStatus === 'all' || m.status === filterStatus) &&
            (!q || `${m.label} ${m.subGroup} ${m.sourceApp} ${m.description}`.toLowerCase().includes(q)),
        )
        if (!items.length) return null
        return (
          <section key={cat.id} className="card">
            <div className="block-head" style={{ flexWrap: 'wrap', gap: 6 }}>
              <div>
                <h2>
                  <CategoryIcon id={cat.id} />
                  {cat.title}
                </h2>
                <p className="sub" style={{ marginTop: 2 }}>{cat.subtitle}</p>
              </div>
              <span className="count-pill">{items.length} module(s)</span>
            </div>
            <div className="erp-module-grid">
              {items.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  className={`erp-module-card ${mod.status === 'missing' ? 'is-muted' : ''}`}
                  onClick={() => handleCardClick(mod)}
                >
                  <div className="erp-module-top">
                    <strong>{mod.label}</strong>
                    <StatusPill status={mod.status} />
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                    <SourceBadge source={mod.sourceApp} />
                    <span className="sub" style={{ fontSize: 11 }}>{mod.subGroup}</span>
                  </div>
                  <p className="erp-module-desc">{mod.description}</p>
                  <span className="erp-module-cta">
                    Open module <ArrowRight size={13} />
                  </span>
                </button>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
