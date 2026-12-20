import { cn } from '@/lib/utils'
import luraEmblem from '@/assets/brand/lura-emblem.png'
import luraEmblemDark from '@/assets/brand/lura-emblem-dark.png'
import { ROUTES, type PageId, type Route } from '@/routes'

interface SidebarProps {
  activePage: PageId
  onNavigate: (page: PageId) => void
}

function NavButton({ route, active, onNavigate }: { route: Route; active: boolean; onNavigate: (p: PageId) => void }) {
  const Icon = route.icon
  return (
    <button
      onClick={() => onNavigate(route.id)}
      title={route.label}
      className={cn(
        'flex h-12 w-12 flex-col items-center justify-center gap-1 rounded-lg text-xs transition-colors',
        active
          ? 'bg-sidebar-accent text-sidebar-accent-foreground'
          : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
      )}
    >
      <Icon className="h-5 w-5" />
      <span className="text-[10px] leading-none">{route.label}</span>
    </button>
  )
}

export default function Sidebar({ activePage, onNavigate }: SidebarProps) {
  const buttons = (placement: Route['placement']) =>
    ROUTES.filter(r => r.placement === placement).map(r => (
      <NavButton key={r.id} route={r} active={r.id === activePage} onNavigate={onNavigate} />
    ))

  return (
    <aside className="flex h-full w-16 flex-col items-center border-r border-sidebar-border bg-sidebar py-4">
      <div className="mb-4 flex h-10 w-10 items-center justify-center" title="LURA">
        <img src={luraEmblem} alt="LURA" draggable={false} className="h-10 w-10 select-none dark:hidden" />
        <img src={luraEmblemDark} alt="LURA" draggable={false} className="hidden h-10 w-10 select-none dark:block" />
      </div>
      <nav className="flex flex-1 flex-col items-center gap-1">{buttons('top')}</nav>
      <div className="flex flex-col items-center gap-1">{buttons('bottom')}</div>
    </aside>
  )
}
