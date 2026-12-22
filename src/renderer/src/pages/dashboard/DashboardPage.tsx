import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LayoutGrid, Plus, Settings2, Trash2, X } from 'lucide-react'
import type { Device } from '@shared/device'
import { Combobox } from '@/components/ui/Combobox'
import { buttonStyles } from '@/components/ui/Dialog'
import { Panel, PanelDevice } from '@/components/ui/Panel'
import { deviceColor } from '@/lib/deviceColors'
import { useSelectedRocket } from '@/state/rockets'
import { FreshnessByDevice, FreshnessContext, NO_PACKETS, useFreshnessClock } from '@/state/freshness'
import { useTelemetry, withDevices } from '@/state/telemetry'
import { cn } from '@/lib/utils'
import { Grid } from './Grid'
import { PAGE_ICONS, PAGE_NAME_MAX, dashboards, type Dashboard, type PageIcon, type PanelItem } from './store'
import { deviceFor, panelSource } from './panelDevice'
import { PANEL_TYPES, panelConfig, panelOptions, panelType, type ColoredData, type PanelKind } from './panels'

const NONE: readonly Device[] = []

/** The devices of the flight or replay on screen or, before there is one, those that would be in it. */
function usePanelDevices(): readonly ColoredData[] {
  const telemetry = useTelemetry()
  const setUp = useSelectedRocket()?.devices ?? NONE
  return useMemo(
    () =>
      (telemetry.length > 0 ? telemetry : withDevices(setUp)).map((d, i) => ({ ...d, color: deviceColor(i) })),
    [telemetry, setUp],
  )
}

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
  const devices = usePanelDevices()
  const configured = useSelectedRocket()?.devices ?? NONE
  const setUp = useMemo(() => new Map(configured.map(d => [d.id, d])), [configured])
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

  function add(kind: PanelKind, device?: Device) {
    const panelId = dashboards.addPanel(id, kind, device)
    requestAnimationFrame(() =>
      document.querySelector(`[data-panel="${panelId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    )
  }

  return (
    <div className="relative h-full">
      <FreshnessByDevice value={freshness}>
        <Grid
          items={page.panels}
          editing={editing}
          minSize={p => panelType(p.kind).min}
          onChange={panels => dashboards.setPanels(id, panels)}
          renderItem={p => <PanelView pageId={id} panel={p} devices={devices} setUp={setUp} />}
          renderControls={p => <PanelControls pageId={id} panel={p} devices={devices} setUp={setUp} />}
        />
      </FreshnessByDevice>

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
          <AddMenu devices={devices} onAdd={add} />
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

interface PanelProps {
  pageId: string
  panel: PanelItem
  /** Those in the flight or replay on screen, or set up if there is none. */
  devices: readonly ColoredData[]
  /** Every device set up here, by id. */
  setUp: ReadonlyMap<string, Device>
}

/** A panel with its device's data, if it can be told which that is. */
function PanelView({ pageId, panel, devices, setUp }: PanelProps) {
  const type = panelType(panel.kind)
  const freshness = useContext(FreshnessByDevice)
  // Kept between renders, as a panel redraws what it shows when this changes.
  const source = useMemo(() => panelSource(panel, devices, setUp), [panel, devices, setUp])

  if ('problem' in source) return <EmptyPanel title={type.label}>{source.problem}</EmptyPanel>
  if ('choose' in source) {
    return (
      <EmptyPanel title={type.label}>
        {source.choose.map(({ device, driver }) => (
          <button
            key={device.id}
            className={cn(buttonStyles.outline, 'max-w-full px-3 py-1.5')}
            onClick={() => dashboards.setPanelDevice(pageId, panel.id, device, driver)}
          >
            <span className="truncate">{device.name}</span>
          </button>
        ))}
      </EmptyPanel>
    )
  }
  const only = source.show.length === 1 ? source.show[0].device : null
  const standingIn = only !== null && panel.device !== undefined && only.id !== panel.device
  return (
    <PanelDevice value={only && (devices.length > 1 || standingIn) ? only.name : null}>
      <FreshnessContext value={(only && freshness.get(only.id)) || NO_PACKETS}>{type.render(source.show, panel.config)}</FreshnessContext>
    </PanelDevice>
  )
}

/** A panel with no data to show: why, or the devices to choose from. */
function EmptyPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel title={title}>
      <div className="flex min-h-0 flex-1 flex-wrap content-center items-center justify-center gap-2 overflow-y-auto text-center text-xs text-muted-foreground">
        {children}
      </div>
    </Panel>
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

/** The kinds of panel, for each device what it can fill. With several devices, those come first. */
function AddMenu({ devices, onAdd }: { devices: readonly ColoredData[]; onAdd: (kind: PanelKind, device?: Device) => void }) {
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(open, ref, () => setOpen(false))

  const several = devices.length > 1
  const chosen = several ? devices.find(d => d.device.id === picked) : devices[0]
  const kinds = (Object.keys(PANEL_TYPES) as PanelKind[]).filter(kind => {
    const type = panelType(kind)
    if (several && !chosen) return type.several
    return !chosen || type.supports(chosen.driver, panelConfig(kind, {}))
  })
  const group = (id: string | null, name: string) => (
    <button
      key={id}
      className={cn('block w-full truncate rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-accent', (chosen?.device.id ?? null) === id && 'bg-accent font-medium')}
      onClick={() => setPicked(id)}
    >
      {name}
    </button>
  )

  return (
    <div ref={ref} className="relative">
      <button className={cn(barButton, 'font-medium')} onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <Plus className="h-4 w-4" /> Add panel
      </button>
      {open && (
        <div className="absolute bottom-full left-0 mb-2 flex rounded-lg border border-border bg-popover shadow-lg">
          {several && (
            <div className="w-36 border-r border-border p-1">
              {group(null, 'All devices')}
              {devices.map(d => group(d.device.id, d.device.name))}
            </div>
          )}
          <div className="w-44 p-1">
            {kinds.map(kind => {
              const { label, icon: Icon } = PANEL_TYPES[kind]
              return (
                <button
                  key={kind}
                  className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-accent"
                  onClick={() => {
                    // With one device there is nothing to choose, and the panel works in any flight.
                    onAdd(kind, several ? chosen?.device : undefined)
                    setOpen(false)
                  }}
                >
                  <Icon className="h-4 w-4 text-muted-foreground" /> {label}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

function PanelControls({ pageId, panel, devices, setUp }: PanelProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(open, ref, () => setOpen(false))

  const type = panelType(panel.kind)
  const own = deviceFor(panel, devices, setUp)
  const options = panelOptions(panel.kind, (own ? [own] : devices).map(d => d.driver))
  // Any device that can fill this kind of panel, whatever value it is set to now.
  const able = devices.filter(d => type.supports(d.driver, panel.config) || type.supports(d.driver, panelConfig(panel.kind, {})))
  const deviceChoices = [
    ...(type.several ? [{ value: '', label: 'All devices' }] : []),
    ...able.map(d => ({ value: d.device.id, label: d.device.name })),
  ]
  // Nothing to choose with one device, unless the panel is set to another.
  const choosesDevice = able.length > 1 || (panel.device !== undefined && !own)

  return (
    <div ref={ref} className="relative flex gap-1">
      {(options.length > 0 || choosesDevice) && (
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
          {choosesDevice && (
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Device
              <Combobox
                value={own?.device.id ?? panel.device ?? ''}
                options={deviceChoices}
                onChange={value => {
                  const picked = devices.find(d => d.device.id === value)
                  dashboards.setPanelDevice(pageId, panel.id, picked?.device, picked?.driver)
                }}
                format={value => setUp.get(value)?.name ?? ''}
                placeholder="Select…"
              />
            </label>
          )}
          {options.map(o => (
            <label key={o.key} className="flex flex-col gap-1 text-xs text-muted-foreground">
              {o.label}
              <Combobox
                value={panel.config[o.key]}
                options={o.choices}
                onChange={value => dashboards.configurePanel(pageId, panel.id, o.key, value)}
                format={value => type.options?.find(t => t.key === o.key)?.choices.find(c => c.value === value)?.label ?? value}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
