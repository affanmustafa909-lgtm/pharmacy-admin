import { useId, useState } from 'react'
import { compactMoney, money } from '../lib/format'
import type { MonthPoint } from '../types'

export function SalesChart({ data }: { data: MonthPoint[] }) {
  const rawId = useId().replace(/:/g, '')
  const [hovered, setHovered] = useState<number | null>(null)
  const hasValues = data.some((point) => point.sales > 0 || point.returns > 0)

  if (data.length === 0 || !hasValues) {
    return (
      <div className="empty" style={{ minHeight: 220 }}>
        No sales or returns recorded for this period.
      </div>
    )
  }

  const max = Math.max(...data.flatMap((point) => [point.sales, point.returns]), 1)
  const padLeft = 48
  const padTop = 14
  const width = 640
  const height = 196
  const plotW = width - padLeft - 12
  const slot = plotW / Math.max(data.length, 1)
  const activePoint = hovered !== null ? data[hovered] ?? null : null
  const activePct = hovered !== null ? ((padLeft + (hovered + 0.5) * slot) / width) * 100 : 50

  const trendPoints = data
    .map((point, index) => {
      const salesH = (point.sales / max) * (height - 14)
      const cx = padLeft + index * slot + slot / 2 + 4
      const cy = padTop + height - salesH
      return `${cx.toFixed(1)},${cy.toFixed(1)}`
    })
    .join(' ')

  return (
    <div className="chart-interactive" onMouseLeave={() => setHovered(null)}>
      {activePoint ? (
        <div
          className="chart-tooltip"
          role="status"
          style={{
            left: `${Math.min(82, Math.max(18, activePct))}%`,
          }}
        >
          <strong>{activePoint.month}</strong>
          <div>Sales: <b>{money(activePoint.sales)}</b></div>
          <div>Returns: <b>{money(activePoint.returns)}</b></div>
          <div>Net: <b>{money(activePoint.sales - activePoint.returns)}</b></div>
        </div>
      ) : null}
      <svg className="chart" viewBox={`0 0 ${width} ${padTop + height + 28}`} role="img" aria-label="Sales and returns trend">
        <defs>
          <pattern id={rawId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
            <rect width="6" height="6" fill="#ff4d3a" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(255,255,255,0.45)" strokeWidth="2.2" />
          </pattern>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((step) => {
          const y = padTop + height - height * step
          return (
            <g key={step}>
              <line
                x1={padLeft}
                x2={width - 8}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeDasharray={step === 0 ? undefined : '3 4'}
                opacity={step === 0 ? 0.14 : 0.08}
              />
              {step === 0 || step === 0.5 || step === 1 ? (
                <text x={padLeft - 6} y={y + 3.5} textAnchor="end" fontSize="10" fill="currentColor" opacity="0.5">
                  {compactMoney(max * step)}
                </text>
              ) : null}
            </g>
          )
        })}
        {data.length > 1 ? (
          <polyline
            fill="none"
            stroke="#0f766e"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.72"
            points={trendPoints}
          />
        ) : null}
        {data.map((point, index) => {
          const sales = (point.sales / max) * (height - 14)
          const returns = (point.returns / max) * (height - 14)
          const x = padLeft + index * slot + slot / 2
          const isHot = hovered === index
          const labelStep = data.length > 12 ? Math.ceil(data.length / 8) : 1
          const showLabel = index % labelStep === 0 || index === data.length - 1 || isHot
          const barW = Math.min(16, Math.max(8, slot * 0.28))
          return (
            <g
              key={point.month}
              tabIndex={0}
              style={{ cursor: 'pointer', outline: 'none' }}
              onMouseEnter={() => setHovered(index)}
              onFocus={() => setHovered(index)}
              onClick={() => setHovered((prev) => (prev === index ? null : index))}
            >
              <rect
                x={padLeft + index * slot}
                y={padTop}
                width={slot}
                height={height + 24}
                fill={isHot ? 'currentColor' : 'transparent'}
                opacity={isHot ? 0.04 : 0}
                rx="6"
              />
              <rect
                className="bar-col"
                x={x - barW - 1}
                y={padTop + height - returns}
                width={barW}
                height={returns}
                rx="4"
                fill="var(--bar)"
                opacity={hovered === null || isHot ? 1 : 0.45}
                style={{ animationDelay: `${index * 30}ms` }}
              />
              <rect
                className="bar-col"
                x={x + 1}
                y={padTop + height - sales}
                width={barW}
                height={sales}
                rx="4"
                fill={`url(#${rawId})`}
                opacity={hovered === null || isHot ? 1 : 0.45}
                style={{ animationDelay: `${index * 30 + 60}ms` }}
              />
              {isHot && point.sales > 0 ? (
                <circle cx={x + 4} cy={padTop + height - sales} r="4" fill="#0f766e" stroke="var(--card)" strokeWidth="2" />
              ) : null}
              {showLabel ? (
                <text
                  x={x}
                  y={padTop + height + 18}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight={isHot ? 700 : 400}
                  fill="currentColor"
                  opacity={isHot ? 0.95 : 0.55}
                >
                  {point.month}
                </text>
              ) : null}
            </g>
          )
        })}
      </svg>
    </div>
  )
}
