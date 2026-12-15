import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Printer, ScanBarcode } from 'lucide-react'
import { Modal } from './Modal'
import { money } from '../lib/format'

interface CameraScanModalProps {
  open: boolean
  title?: string
  onClose: () => void
  onDetected: (code: string) => void
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>
}

export function CameraScanModal({
  open,
  title = 'Scan Barcode / QR',
  onClose,
  onDetected,
}: CameraScanModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [manualCode, setManualCode] = useState('')
  const [cameraError, setCameraError] = useState('')
  const [cameraActive, setCameraActive] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    let stream: MediaStream | null = null
    let timer = 0

    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera access is not available in this browser. Use a USB/Bluetooth barcode scanner or enter the code below.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
          setCameraActive(true)
        }
        if (!Detector) {
          setCameraError('Live camera preview is active, but automatic BarcodeDetector is unsupported in this browser. Enter or scan with keyboard-wedge below.')
          return
        }
        const detector = new Detector({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
        })
        const tick = async () => {
          if (cancelled || !videoRef.current) return
          try {
            const found = await detector.detect(videoRef.current)
            const code = found.find((f) => f.rawValue?.trim())?.rawValue?.trim()
            if (code) {
              onDetected(code)
              onClose()
              return
            }
          } catch {
            // Keep scanning frame-by-frame
          }
          timer = window.setTimeout(tick, 320)
        }
        timer = window.setTimeout(tick, 320)
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            err instanceof Error
              ? `Camera unavailable (${err.message}). Use keyboard-wedge scanner or type barcode below.`
              : 'Camera unavailable. Use keyboard-wedge scanner or type barcode below.',
          )
        }
      }
    }

    setCameraError('')
    setCameraActive(false)
    void start()

    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
      if (stream) stream.getTracks().forEach((t) => t.stop())
      setCameraActive(false)
    }
  }, [open, onClose, onDetected])

  return (
    <Modal
      open={open}
      title={title}
      subtitle="Supports live camera barcode detection (where browser supports BarcodeDetector) and USB/Bluetooth keyboard-wedge scanners."
      onClose={onClose}
    >
      <div className="stack">
        {cameraActive ? (
          <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid var(--line)', background: '#000' }}>
            <video ref={videoRef} playsInline muted style={{ width: '100%', maxHeight: 240, objectFit: 'cover', display: 'block' }} />
          </div>
        ) : null}
        {cameraError ? (
          <div className="sub" style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--soft)' }}>
            {cameraError}
          </div>
        ) : null}
        <form
          className="inline-actions"
          onSubmit={(e) => {
            e.preventDefault()
            if (!manualCode.trim()) return
            onDetected(manualCode.trim())
            setManualCode('')
            onClose()
          }}
        >
          <input
            autoFocus
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Scan with barcode gun or type barcode / SKU + Enter"
            style={{ flex: 1 }}
          />
          <button type="submit" className="btn-dark">
            <ScanBarcode size={14} /> Apply code
          </button>
        </form>
      </div>
    </Modal>
  )
}

export function CameraScanButton({
  onDetected,
  label = 'Camera scan',
}: {
  onDetected: (code: string) => void
  label?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn-soft" onClick={() => setOpen(true)}>
        <Camera size={14} /> {label}
      </button>
      <CameraScanModal open={open} onClose={() => setOpen(false)} onDetected={onDetected} />
    </>
  )
}

export interface PrintableLabelItem {
  name: string
  sku: string
  barcode?: string | null
  price: number
  batch?: string
  expiry?: string
  storeName?: string
}

function buildBarcodeBars(code: string): number[] {
  const bars: number[] = [2, 1, 2, 1]
  for (let i = 0; i < code.length; i += 1) {
    const ch = code.charCodeAt(i)
    bars.push(((ch >> 4) & 3) + 1)
    bars.push((ch & 3) + 1)
    bars.push(((ch >> 2) & 2) + 1)
    bars.push(1)
  }
  bars.push(2, 1, 2)
  return bars
}

export function BarcodeLabelModal({
  item,
  onClose,
}: {
  item: PrintableLabelItem | null
  onClose: () => void
}) {
  const [copies, setCopies] = useState(2)
  const codeValue = useMemo(() => (item?.barcode?.trim() || item?.sku || '').trim(), [item])
  const bars = useMemo(() => buildBarcodeBars(codeValue || 'HERA'), [codeValue])

  if (!item) return null

  const totalWidth = bars.reduce((s, w) => s + w * 2, 0)

  return (
    <Modal
      open={Boolean(item)}
      title={`Print label · ${item.name}`}
      subtitle={`SKU ${item.sku}${item.barcode ? ` · Barcode ${item.barcode}` : ''}`}
      onClose={onClose}
    >
      <div className="stack">
        <div className="inline-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <label className="field" style={{ maxWidth: 140 }}>
            Label copies
            <select value={copies} onChange={(e) => setCopies(Number(e.target.value))}>
              {[1, 2, 4, 6, 8].map((n) => (
                <option key={n} value={n}>{n} labels</option>
              ))}
            </select>
          </label>
          <button type="button" className="btn-dark" onClick={() => window.print()}>
            <Printer size={14} /> Print labels
          </button>
        </div>

        <div className="barcode-label-sheet">
          {Array.from({ length: copies }).map((_, idx) => {
            let x = 0
            return (
              <div key={idx} className="barcode-label-card">
                <div className="barcode-label-top">
                  <strong>{item.name}</strong>
                  <span>{money(item.price)}</span>
                </div>
                <svg viewBox={`0 0 ${totalWidth} 36`} className="barcode-label-svg" aria-label={`Barcode ${codeValue}`}>
                  {bars.map((w, bi) => {
                    const rectX = x
                    x += w * 2
                    if (bi % 2 === 1) return null
                    return <rect key={bi} x={rectX} y="2" width={w * 2} height="32" fill="#111827" />
                  })}
                </svg>
                <div className="barcode-label-foot">
                  <span>{codeValue}</span>
                  <span>
                    {item.batch ? `B:${item.batch}` : ''}
                    {item.expiry ? ` · E:${item.expiry}` : ''}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </Modal>
  )
}
