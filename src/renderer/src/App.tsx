import { useCallback, useMemo, useState } from 'react'
import { ThemeProvider } from '@/context/ThemeContext'
import Sidebar from '@/components/Sidebar'
import StatusBar from '@/components/StatusBar'
import { StartFlightDialog } from '@/components/FlightDialogs'
import { Dialog, buttonStyles } from '@/components/ui/Dialog'
import DashboardPage from '@/pages/dashboard/DashboardPage'
import { starterPages } from '@/pages/dashboard/pageData'
import { dashboards, usePages } from '@/pages/dashboard/store'
import { useCurrentRocket } from '@/state/currentRocket'
import { fixedRoute, type PageId } from '@/routes'

const ACTIVE_PAGE_KEY = 'active-page'

export default function App() {
  const current = useCurrentRocket()
  const saved = usePages(current?.rocket.id)
  // A rocket that isn't set up here has none of its own.
  const locked = !current || current.fromRecording
  const pages = useMemo(() => (current?.fromRecording ? starterPages(current.rocket.id, current.rocket.devices) : saved), [current, saved])
  const [active, setActive] = useState<PageId>(() => localStorage.getItem(ACTIVE_PAGE_KEY) ?? '')
  /** The user page in edit mode, if any. Only the open page can be. */
  const [editing, setEditing] = useState<string | null>(null)
  /** A page just made with +, whose name field starts selected. */
  const [created, setCreated] = useState<string | null>(null)
  /** The page waiting on delete confirmation. */
  const [deleting, setDeleting] = useState<string | null>(null)

  // A page that no longer exists, or is another rocket's, falls back to the first view.
  const open = fixedRoute(active) || pages.some(p => p.id === active) ? active : (pages[0]?.id ?? (current ? 'flights' : 'rockets'))
  const route = fixedRoute(open)
  const page = pages.find(p => p.id === open)
  const pageToDelete = pages.find(p => p.id === deleting)

  function navigate(id: PageId) {
    if (id !== open) {
      setEditing(null)
      setCreated(null)
    }
    setActive(id)
    localStorage.setItem(ACTIVE_PAGE_KEY, id)
  }

  function editPage(id: string) {
    navigate(id)
    setEditing(id)
  }

  function newPage() {
    const id = dashboards.create(current!.rocket.id)
    editPage(id)
    setCreated(id)
  }

  const setPageEditing = useCallback((on: boolean) => setEditing(on ? open : null), [open])

  return (
    <ThemeProvider>
      <div className="flex h-screen overflow-hidden bg-background text-foreground">
        <Sidebar
          pages={pages}
          locked={locked}
          activePage={open}
          onNavigate={navigate}
          onNewPage={newPage}
          onEditPage={editPage}
          onDeletePage={setDeleting}
        />
        <div className="flex flex-1 flex-col overflow-hidden">
          <StatusBar />
          <main className="flex-1 overflow-hidden">
            {route ? (
              <route.page />
            ) : (
              page && current && (
                <DashboardPage
                  key={page.id}
                  page={page}
                  current={current}
                  editing={editing === page.id}
                  onEditingChange={setPageEditing}
                  focusName={created === page.id}
                  onDelete={() => setDeleting(page.id)}
                />
              )
            )}
          </main>
        </div>
      </div>
      <StartFlightDialog />
      <Dialog
        open={!!pageToDelete}
        onClose={() => setDeleting(null)}
        title={`Delete “${pageToDelete?.name.trim() || 'Untitled'}”?`}
      >
        <div className="flex justify-end gap-2">
          <button className={buttonStyles.outline} onClick={() => setDeleting(null)}>Cancel</button>
          <button
            className={buttonStyles.destructive}
            onClick={() => {
              if (deleting === editing) setEditing(null)
              dashboards.remove(deleting!)
              setDeleting(null)
            }}
          >
            Delete
          </button>
        </div>
      </Dialog>
    </ThemeProvider>
  )
}
