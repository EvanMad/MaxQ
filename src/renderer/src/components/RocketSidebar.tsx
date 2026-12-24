import { useCallback, useRef, useState } from 'react'
import { Download, PanelLeftClose, PanelLeftOpen, Pencil, Plus, SlidersHorizontal, Trash2, TriangleAlert, type LucideIcon } from 'lucide-react'
import { ContextMenu } from '@/components/ui/ContextMenu'
import { SortableList } from '@/components/ui/SortableList'
import { useSetting } from '@/lib/settings'
import { cn } from '@/lib/utils'
import { PAGE_ICONS, dashboards, usePagesSaveProblem, type Dashboard } from '@/pages/dashboard/store'
import { SETUP, type PageId } from '@/routes'
import type { CurrentRocket } from '@/state/currentRocket'

const MIN_WIDTH = 120
const MAX_WIDTH = 320
const DEFAULT_WIDTH = 160
const COLLAPSED_WIDTH = 48
/** Dragged narrower than this, it collapses. */
const COLLAPSE_BELOW = 90

function Item({ icon: Icon, label, active = false, collapsed, onClick, onContextMenu }: {
  icon: LucideIcon
  label: string
  active?: boolean
  /** Only its icon is shown. */
  collapsed: boolean
  onClick: () => void
  onContextMenu?: (e: React.MouseEvent) => void
}) {
  return (
    <button
      onClick={onClick}
      onContextMenu={onContextMenu}
      title={label}
      aria-current={active || undefined}
      className={cn(
        'flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-xs font-medium transition-colors',
        collapsed && 'justify-center',
        active
          ? 'bg-sidebar-accent text-sidebar-accent-foreground'
          : 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && <span className="truncate">{label}</span>}
    </button>
  )
}

/** Left of the page while a rocket is open: its name, its views and its setup. */
export default function RocketSidebar({ current, views, activePage, onNavigate, onNewView, onEditView, onDeleteView, onAddRocket }: {
  current: CurrentRocket
  views: readonly Dashboard[]
  activePage: PageId
  onNavigate: (page: PageId) => void
  onNewView: () => void
  onEditView: (id: string) => void
  onDeleteView: (id: string) => void
  /** Sets up a rocket only known from a recording. */
  onAddRocket: () => void
}) {
  const locked = current.fromRecording
  const problem = usePagesSaveProblem()
  /** The view whose right-click menu is open, and where. */
  const [menu, setMenu] = useState<{ view: Dashboard; x: number; y: number } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const [savedWidth, saveWidth] = useSetting('viewsWidth')
  const [savedCollapsed, saveCollapsed] = useSetting('viewsCollapsed')
  /** Its width while its edge is dragged. */
  const [dragged, setDragged] = useState<number | null>(null)
  /** The same, for the release: it can come before the last move is rendered. */
  const draggedTo = useRef<number | null>(null)
  const asideRef = useRef<HTMLElement>(null)

  const collapsed = dragged === null ? savedCollapsed : dragged < COLLAPSE_BELOW
  const clamp = (w: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, w))
  const width = collapsed ? COLLAPSED_WIDTH : clamp(dragged ?? savedWidth)

  function drag(e: React.PointerEvent) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const box = asideRef.current!.getBoundingClientRect()
    draggedTo.current = e.clientX - box.left
    setDragged(draggedTo.current)
  }

  function endDrag() {
    const to = draggedTo.current
    draggedTo.current = null
    setDragged(null)
    if (to === null) return // only clicked
    saveCollapsed(to < COLLAPSE_BELOW)
    if (to >= COLLAPSE_BELOW) saveWidth(Math.round(clamp(to)))
  }

  function cancelDrag() {
    draggedTo.current = null
    setDragged(null)
  }

  const toggleLabel = collapsed ? 'Expand' : 'Collapse'
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose

  return (
    <aside
      ref={asideRef}
      aria-label={current.rocket.name}
      style={{ width }}
      className="relative flex h-full shrink-0 flex-col border-r border-sidebar-border bg-sidebar/50"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize"
        onPointerDown={e => {
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={drag}
        onPointerUp={endDrag}
        onPointerCancel={cancelDrag}
        onDoubleClick={() => {
          saveCollapsed(false)
          saveWidth(DEFAULT_WIDTH)
        }}
        className={cn(
          'absolute inset-y-0 -right-[3px] z-10 w-1.5 cursor-col-resize touch-none transition-colors hover:bg-foreground/15',
          dragged !== null && 'bg-foreground/15',
        )}
      />
      <div className={cn('flex h-11 shrink-0 items-center border-b border-sidebar-border', collapsed ? 'justify-center' : 'gap-1 pl-4 pr-2')}>
        {!collapsed && (
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold" title={current.rocket.name}>{current.rocket.name}</h1>
        )}
        <button
          onClick={() => saveCollapsed(!collapsed)}
          title={toggleLabel}
          aria-label={toggleLabel}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        >
          <ToggleIcon className="h-4 w-4" />
        </button>
      </div>
      <nav aria-label="Views" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
        <SortableList items={views} onMove={dashboards.move} locked={locked}>
          {v => (
            <Item
              icon={PAGE_ICONS[v.icon]}
              collapsed={collapsed}
              label={v.name.trim() || 'Untitled'}
              active={v.id === activePage}
              onClick={() => onNavigate(v.id)}
              onContextMenu={e => {
                e.preventDefault()
                if (!locked) setMenu({ view: v, x: e.clientX, y: e.clientY })
              }}
            />
          )}
        </SortableList>
        {!locked && <Item icon={Plus} label="New view" collapsed={collapsed} onClick={onNewView} />}
      </nav>
      {problem && (
        <p role="alert" title={problem} className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-destructive">
          <TriangleAlert className="h-4 w-4 shrink-0" />
          {!collapsed && 'Views not saved'}
        </p>
      )}
      <div className="border-t border-sidebar-border p-2">
        {locked ? (
          <Item icon={Plus} label="Add rocket" collapsed={collapsed} onClick={onAddRocket} />
        ) : (
          <Item icon={SlidersHorizontal} label="Setup" collapsed={collapsed} active={activePage === SETUP} onClick={() => onNavigate(SETUP)} />
        )}
      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={closeMenu}
          items={[
            { label: 'Edit', icon: Pencil, onSelect: () => onEditView(menu.view.id) },
            { label: 'Export…', icon: Download, onSelect: () => void dashboards.export([menu.view], menu.view.name) },
            { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => onDeleteView(menu.view.id) },
          ]}
        />
      )}
    </aside>
  )
}
