import { useEffect, useRef, useState } from 'react'
import { LayoutGrid, Plus, Settings2, Trash2, X } from 'lucide-react'
import { buttonStyles } from '@/components/ui/Dialog'
import { FreshnessContext, useFreshnessClock } from '@/state/freshness'
import { useFrames } from '@/state/telemetry'
import { cn } from '@/lib/utils'
import { Grid } from './Grid'
import { PAGE_ICONS, PAGE_NAME_MAX, dashboards, type Dashboard, type PageIcon, type PanelItem } from './store'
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
const barButton = 'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm hover:bg-accent'

/**
 * A page of panels the user arranges. Edit mode is held by the app, so the
 * sidebar can open a page for editing; `focusName` selects the name field, as
 * for a page just made.
 */
export default function DashboardPage({
  page,
  editing,
  onEditingChange,
  focusName = false,
  onDelete,
}: {
  page: Dashboard
  editing: boolean
  onEditingChange: (editing: boolean) => void
  focusName?: boolean
  onDelete: () => void
}) {
  const frames = useFrames()
  const freshness = useFreshnessClock()
  const id = page.id

  function stopEditing() {
    onEditingChange(false)
    dashboards.finishEditing(id)
  }

  useEffect(() => {
    if (!editing) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return // handled by a popover or dialog
      onEditingChange(false)
      dashboards.finishEditing(id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing, id, onEditingChange])

  // Leaving the page mid-edit still tidies the name.
  useEffect(() => () => dashboards.finishEditing(id), [id])

  function add(kind: PanelKind) {
    const panelId = dashboards.addPanel(id, kind)
    requestAnimationFrame(() =>
      document.querySelector(`[data-panel="${panelId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    )
  }

  return (
    <div className="relative h-full">
      <FreshnessContext value={freshness}>
        <Grid
          items={page.panels}
          editing={editing}
          minSize={p => panelType(p.kind).min}
          onChange={panels => dashboards.setPanels(id, panels)}
          renderItem={p => panelType(p.kind).render(frames, p.config)}
          renderControls={p => <PanelControls pageId={id} panel={p} />}
        />
      </FreshnessContext>

      {page.panels.length === 0 && !editing && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
          <p className="text-sm text-muted-foreground">No panels</p>
          <button className={buttonStyles.outline} onClick={() => onEditingChange(true)}>
            <Plus className="h-4 w-4" /> Add panels
          </button>
        </div>
      )}

      {editing ? (
        <div className="absolute bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-border bg-popover p-1 shadow-lg">
          <IconMenu icon={page.icon} onPick={icon => dashboards.setIcon(id, icon)} />
          <input
            value={page.name}
            onChange={e => dashboards.rename(id, e.target.value)}
            onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
            autoFocus={focusName}
            onFocus={e => focusName && e.currentTarget.select()}
            maxLength={PAGE_NAME_MAX}
            aria-label="Page name"
            placeholder="Page name"
            className="w-36 rounded-md border border-input bg-background px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <div className="mx-1 h-5 w-px bg-border" />
          <AddMenu onAdd={add} />
          <button className={cn(barButton, 'text-muted-foreground hover:text-destructive')} onClick={onDelete} title="Delete page" aria-label="Delete page">
            <Trash2 className="h-4 w-4" />
          </button>
          <button className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90" onClick={stopEditing}>
            Done
          </button>
        </div>
      ) : (
        page.panels.length > 0 && (
          <button
            className={cn(iconButton, 'absolute bottom-2 right-2 z-50 opacity-60 hover:opacity-100')}
            onClick={() => onEditingChange(true)}
            title="Edit page"
            aria-label="Edit page"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
        )
      )}
    </div>
  )
}

function IconMenu({ icon, onPick }: { icon: PageIcon; onPick: (icon: PageIcon) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(open, ref, () => setOpen(false))
  const Current = PAGE_ICONS[icon]

  return (
    <div ref={ref} className="relative">
      <button className={cn(barButton, 'px-2')} onClick={() => setOpen(o => !o)} title="Icon" aria-label="Icon" aria-expanded={open}>
        <Current className="h-4 w-4" />
      </button>
      {open && (
        <div className="absolute bottom-full left-0 mb-2 grid grid-cols-[repeat(4,2rem)] gap-1 rounded-lg border border-border bg-popover p-1.5 shadow-lg">
          {(Object.keys(PAGE_ICONS) as PageIcon[]).map(key => {
            const Icon = PAGE_ICONS[key]
            return (
              <button
                key={key}
                className={cn('flex h-8 w-8 items-center justify-center rounded-md hover:bg-accent', key === icon && 'bg-accent')}
                onClick={() => {
                  onPick(key)
                  setOpen(false)
                }}
                aria-label={key}
              >
                <Icon className="h-4 w-4" />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function AddMenu({ onAdd }: { onAdd: (kind: PanelKind) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(open, ref, () => setOpen(false))

  return (
    <div ref={ref} className="relative">
      <button className={cn(barButton, 'font-medium')} onClick={() => setOpen(o => !o)} aria-expanded={open}>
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

function PanelControls({ pageId, panel }: { pageId: string; panel: PanelItem }) {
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
      <button className={iconButton} onClick={() => dashboards.removePanel(pageId, panel.id)} title="Remove" aria-label="Remove">
        <X className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-1.5 flex w-52 flex-col gap-3 rounded-lg border border-border bg-popover p-3 shadow-lg">
          {options.map(o => (
            <label key={o.key} className="flex flex-col gap-1 text-xs text-muted-foreground">
              {o.label}
              <select
                value={panel.config[o.key]}
                onChange={e => dashboards.configurePanel(pageId, panel.id, o.key, e.target.value)}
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
