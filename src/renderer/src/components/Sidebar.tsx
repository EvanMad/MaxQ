import { useCallback, useState } from 'react'
import { Pencil, Plus, Rocket as RocketIcon, Trash2, type LucideIcon } from 'lucide-react'
import type { Rocket } from '@shared/device'
import { cn } from '@/lib/utils'
import { useSetting } from '@/lib/settings'
import { ContextMenu } from '@/components/ui/ContextMenu'
import { SortableList } from '@/components/ui/SortableList'
import luraEmblem from '@/assets/brand/lura-emblem.png'
import luraEmblemDark from '@/assets/brand/lura-emblem-dark.png'
import { orderRoutes, type PageId } from '@/routes'
import { RECORDING } from '@/state/currentRocket'
import { saveRockets } from '@/state/rockets'

interface SidebarProps {
  rockets: readonly Rocket[]
  /** The name of the rocket replayed, if it isn't set up here. */
  recording: string | null
  /** The id of the rocket in a flight or replay, and which. */
  live: { id: string; as: 'flight' | 'replay' } | null
  /** The rocket whose page is open; null on a fixed page. */
  activeRocket: string | null
  activePage: PageId
  onHome: () => void
  onNavigate: (page: PageId) => void
  onOpenRocket: (id: string) => void
  onEditRocket: (id: string) => void
  onDeleteRocket: (id: string) => void
  onNewRocket: () => void
}

function NavButton({ icon: Icon, label, active, live, dashed, onClick, onContextMenu }: {
  icon: LucideIcon
  label: string
  active: boolean
  live?: 'flight' | 'replay'
  dashed?: boolean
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
        'relative flex h-12 w-12 shrink-0 flex-col items-center justify-center gap-1 rounded-lg text-xs transition-colors',
        dashed && 'border border-dashed border-sidebar-foreground/40',
        active
          ? 'bg-sidebar-accent text-sidebar-accent-foreground'
          : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
      )}
    >
      <Icon className="h-5 w-5" />
      <span className="w-full truncate px-0.5 text-center text-[10px] leading-none">{label}</span>
      {live === 'flight' && <span aria-label="Flying" className="absolute right-1.5 top-1 h-2 w-2 animate-pulse rounded-full border-2 border-sidebar bg-red-500 box-content" />}
      {live === 'replay' && <span aria-label="Replaying" className="absolute right-1.5 top-1 h-2 w-2 rounded-full border-2 border-sidebar bg-blue-500 box-content" />}
    </button>
  )
}

/** The rockets, and the app's fixed pages below them. A rocket's own views are in the sidebar beside this (RocketSidebar). */
export default function Sidebar({ rockets, recording, live, activeRocket, activePage, onHome, onNavigate, onOpenRocket, onEditRocket, onDeleteRocket, onNewRocket }: SidebarProps) {
  const [order, setOrder] = useSetting('sidebarOrder')
  const routes = orderRoutes(order)
  /** The rocket whose right-click menu is open, and where. */
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])

  function moveRoute(id: string, index: number) {
    const ids = routes.map(r => r.id as string).filter(r => r !== id)
    ids.splice(index, 0, id)
    setOrder(ids)
  }

  function moveRocket(id: string, index: number) {
    const list = rockets.filter(r => r.id !== id)
    list.splice(index, 0, rockets.find(r => r.id === id)!)
    void saveRockets(list)
  }

  return (
    <aside className="flex h-full w-16 flex-col items-center border-r border-sidebar-border bg-sidebar py-4">
      <button onClick={onHome} title="Home" aria-label="Home" className="mb-4 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg">
        <img src={luraEmblem} alt="LURA" draggable={false} className="h-10 w-10 select-none dark:hidden" />
        <img src={luraEmblemDark} alt="LURA" draggable={false} className="hidden h-10 w-10 select-none dark:block" />
      </button>

      <nav aria-label="Rockets" className="flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto">
        <SortableList items={rockets} onMove={moveRocket}>
          {r => (
            <NavButton
              icon={RocketIcon}
              label={r.name}
              active={r.id === activeRocket}
              live={live?.id === r.id ? live.as : undefined}
              onClick={() => onOpenRocket(r.id)}
              onContextMenu={e => {
                e.preventDefault()
                setMenu({ id: r.id, x: e.clientX, y: e.clientY })
              }}
            />
          )}
        </SortableList>
        {recording !== null && (
          <NavButton icon={RocketIcon} label={recording} active={activeRocket === RECORDING} live="replay" dashed onClick={() => onOpenRocket(RECORDING)} />
        )}
        <button
          onClick={onNewRocket}
          title="New rocket"
          aria-label="New rocket"
          className="flex h-8 w-12 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
        >
          <Plus className="h-4 w-4" />
        </button>
      </nav>

      <div className="flex flex-col items-center gap-1 border-t border-sidebar-border pt-3">
        <SortableList items={routes} onMove={moveRoute}>
          {r => <NavButton icon={r.icon} label={r.label} active={r.id === activePage} onClick={() => onNavigate(r.id)} />}
        </SortableList>
      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={closeMenu}
          items={[
            { label: 'Edit', icon: Pencil, onSelect: () => onEditRocket(menu.id) },
            {
              label: 'Delete',
              icon: Trash2,
              destructive: true,
              disabled: live?.as === 'flight' && live.id === menu.id,
              onSelect: () => onDeleteRocket(menu.id),
            },
          ]}
        />
      )}
    </aside>
  )
}
