import { useEffect, useRef, useState } from 'react'
import { LayoutGrid, Plus, Settings2, X } from 'lucide-react'
import { Dialog, buttonStyles } from '@/components/ui/Dialog'
import { useFrames } from '@/state/telemetry'
import { cn } from '@/lib/utils'
import { Grid } from './Grid'
import { dashboard, usePanels, type PanelItem } from './dashboard'
import { PANEL_TYPES, panelType, type PanelKind } from './panels'

/** Closes a popover on a click outside it or on Escape. */
function useDismiss(open: boolean, ref: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && close()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault() // so Escape closes the popover without also leaving edit mode
      close()
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, ref, close])
}

const iconButton =
  'flex h-7 w-7 items-center justify-center rounded-md border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:bg-accent hover:text-foreground'

export default function TrackingPage() {
  const frames = useFrames()
  const panels = usePanels()
  const [editing, setEditing] = useState(false)
  const [resetting, setResetting] = useState(false)

  useEffect(() => {
    if (!editing || resetting) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && setEditing(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing, resetting])

  function add(kind: PanelKind) {
    const id = dashboard.add(kind)
    requestAnimationFrame(() =>
      document.querySelector(`[data-panel="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    )
  }

  return (
    <div className="relative h-full">
      <Grid
        items={panels}
        editing={editing}
        minSize={p => panelType(p.kind).min}
        onChange={dashboard.set}
        renderItem={p => panelType(p.kind).render(frames, p.config)}
        renderControls={p => <PanelControls panel={p} />}
      />

      {panels.length === 0 && !editing && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
          <p className="text-sm text-muted-foreground">No panels</p>
          <button className={buttonStyles.outline} onClick={() => setEditing(true)}>
            <Plus className="h-4 w-4" /> Add panels
          </button>
        </div>
      )}

      {editing ? (
        <div className="absolute bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-border bg-popover p-1 shadow-lg">
          <AddMenu onAdd={add} />
          <button
            className="rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={() => setResetting(true)}
          >
            Reset
          </button>
          <button
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
            onClick={() => setEditing(false)}
          >
            Done
          </button>
        </div>
      ) : (
        panels.length > 0 && (
          <button
            className={cn(iconButton, 'absolute bottom-2 right-2 z-50 opacity-60 hover:opacity-100')}
            onClick={() => setEditing(true)}
            title="Edit layout"
            aria-label="Edit layout"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
        )
      )}

      <Dialog open={resetting} onClose={() => setResetting(false)} title="Reset layout?">
        <div className="flex justify-end gap-2">
          <button className={buttonStyles.outline} onClick={() => setResetting(false)}>Cancel</button>
          <button
            className={buttonStyles.primary}
            onClick={() => {
              dashboard.reset()
              setResetting(false)
            }}
          >
            Reset
          </button>
        </div>
      </Dialog>
    </div>
  )
}

function AddMenu({ onAdd }: { onAdd: (kind: PanelKind) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(open, ref, () => setOpen(false))

  return (
    <div ref={ref} className="relative">
      <button
        className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium hover:bg-accent"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
      >
        <Plus className="h-4 w-4" /> Add panel
      </button>
      {open && (
        <div className="absolute bottom-full left-0 mb-2 w-44 rounded-lg border border-border bg-popover p-1 shadow-lg">
          {(Object.keys(PANEL_TYPES) as PanelKind[]).map(kind => {
            const { label, icon: Icon } = PANEL_TYPES[kind]
            return (
              <button
                key={kind}
                className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-accent"
                onClick={() => {
                  onAdd(kind)
                  setOpen(false)
                }}
              >
                <Icon className="h-4 w-4 text-muted-foreground" /> {label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function PanelControls({ panel }: { panel: PanelItem }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(open, ref, () => setOpen(false))
  const options = panelType(panel.kind).options ?? []

  return (
    <div ref={ref} className="relative flex gap-1">
      {options.length > 0 && (
        <button
          className={cn(iconButton, open && 'bg-accent text-foreground')}
          onClick={() => setOpen(o => !o)}
          title="Settings"
          aria-label="Settings"
        >
          <Settings2 className="h-3.5 w-3.5" />
        </button>
      )}
      <button className={iconButton} onClick={() => dashboard.remove(panel.id)} title="Remove" aria-label="Remove">
        <X className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-1.5 flex w-52 flex-col gap-3 rounded-lg border border-border bg-popover p-3 shadow-lg">
          {options.map(o => (
            <label key={o.key} className="flex flex-col gap-1 text-xs text-muted-foreground">
              {o.label}
              <select
                value={panel.config[o.key]}
                onChange={e => dashboard.configure(panel.id, o.key, e.target.value)}
                className="rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                {o.choices.map(c => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
