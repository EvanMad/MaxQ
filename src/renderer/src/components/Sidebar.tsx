import { useCallback, useState } from 'react'
import { Download, Pencil, Plus, Trash2, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSetting } from '@/lib/settings'
import { ContextMenu } from '@/components/ui/ContextMenu'
import luraEmblem from '@/assets/brand/lura-emblem.png'
import luraEmblemDark from '@/assets/brand/lura-emblem-dark.png'
import { orderRoutes, type PageId } from '@/routes'
import { PAGE_ICONS, dashboards, type Dashboard } from '@/pages/dashboard/store'

interface SidebarProps {
  pages: readonly Dashboard[]
  /** The pages can't be changed, or added to. */
  locked: boolean
  activePage: PageId
  onNavigate: (page: PageId) => void
  onNewPage: () => void
  onEditPage: (id: string) => void
  onDeletePage: (id: string) => void
}

function NavButton({ icon: Icon, label, active, onClick, onContextMenu }: {
  icon: LucideIcon
  label: string
  active: boolean
  onClick: () => void
  onContextMenu?: (e: React.MouseEvent) => void
}) {
  return (
    <button
      onClick={onClick}
      onContextMenu={onContextMenu}
      title={label}
      className={cn(
        'flex h-12 w-12 shrink-0 flex-col items-center justify-center gap-1 rounded-lg text-xs transition-colors',
        active
          ? 'bg-sidebar-accent text-sidebar-accent-foreground'
          : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
      )}
    >
      <Icon className="h-5 w-5" />
      <span className="w-full truncate px-0.5 text-center text-[10px] leading-none">{label}</span>
    </button>
  )
}

/**
 * Items that can be dragged into a new order. Each list only takes drops of
 * its own items, so items never move between lists.
 */
function SortableList<T extends { id: string }>({
  items,
  onMove,
  locked = false,
  children,
}: {
  items: readonly T[]
  /** Called with the item's new index once dropped. */
  onMove: (id: string, index: number) => void
  locked?: boolean
  children: (item: T) => React.ReactNode
}) {
  const [dragging, setDragging] = useState<string | null>(null)
  /** Where the item would land: before the item at this index (items.length for the end). */
  const [dropAt, setDropAt] = useState<number | null>(null)

  function end() {
    setDragging(null)
    setDropAt(null)
  }

  function drop() {
    if (dragging && dropAt != null) {
      const from = items.findIndex(i => i.id === dragging)
      const to = from < dropAt ? dropAt - 1 : dropAt
      if (to !== from) onMove(dragging, to)
    }
    end()
  }

  const marker = 'pointer-events-none absolute left-1 right-1 h-0.5 rounded bg-foreground/60'

  return items.map((item, i) => (
    <div
      key={item.id}
      draggable={!locked}
      className={cn('relative', dragging === item.id && 'opacity-40')}
      onDragStart={e => {
        e.dataTransfer.effectAllowed = 'move'
        setDragging(item.id)
      }}
      onDragEnd={end}
      onDragOver={e => {
        if (!dragging) return // another list's item
        e.preventDefault()
        const box = e.currentTarget.getBoundingClientRect()
        setDropAt(e.clientY > box.top + box.height / 2 ? i + 1 : i)
      }}
      onDrop={drop}
    >
      {dragging && dropAt === i && <div className={cn(marker, '-top-[3px]')} />}
      {children(item)}
      {dragging && dropAt === items.length && i === items.length - 1 && <div className={cn(marker, '-bottom-[3px]')} />}
    </div>
  ))
}

export default function Sidebar({ pages, locked, activePage, onNavigate, onNewPage, onEditPage, onDeletePage }: SidebarProps) {
  const [order, setOrder] = useSetting('sidebarOrder')
  const routes = orderRoutes(order)
  /** The user page whose right-click menu is open, and where. */
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])

  function moveRoute(id: string, index: number) {
    const ids = routes.map(r => r.id as string).filter(r => r !== id)
    ids.splice(index, 0, id)
    setOrder(ids)
  }

  return (
    <aside className="flex h-full w-16 flex-col items-center border-r border-sidebar-border bg-sidebar py-4">
      <div className="mb-4 flex h-10 w-10 shrink-0 items-center justify-center" title="LURA">
        <img src={luraEmblem} alt="LURA" draggable={false} className="h-10 w-10 select-none dark:hidden" />
        <img src={luraEmblemDark} alt="LURA" draggable={false} className="hidden h-10 w-10 select-none dark:block" />
      </div>

      <nav className="flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto">
        <SortableList items={pages} onMove={dashboards.move} locked={locked}>
          {p => (
            <NavButton
              icon={PAGE_ICONS[p.icon]}
              label={p.name.trim() || 'Untitled'}
              active={p.id === activePage}
              onClick={() => onNavigate(p.id)}
              onContextMenu={e => {
                e.preventDefault()
                if (locked) return
                setMenu({ id: p.id, x: e.clientX, y: e.clientY })
              }}
            />
          )}
        </SortableList>
        {!locked && (
          <button
            onClick={onNewPage}
            title="New view"
            aria-label="New view"
            className="flex h-8 w-12 shrink-0 items-center justify-center rounded-lg border border-dashed border-sidebar-border text-muted-foreground transition-colors hover:border-sidebar-foreground/40 hover:text-sidebar-foreground"
          >
            <Plus className="h-4 w-4" />
          </button>
        )}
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
            { label: 'Edit', icon: Pencil, onSelect: () => onEditPage(menu.id) },
            { label: 'Export…', icon: Download, onSelect: () => void dashboards.export(pages.filter(p => p.id === menu.id), pages.find(p => p.id === menu.id)?.name ?? '') },
            { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => onDeletePage(menu.id) },
          ]}
        />
      )}
    </aside>
  )
}
