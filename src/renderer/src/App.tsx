import { useCallback, useState } from 'react'
import { ThemeProvider } from '@/context/ThemeContext'
import { ConnectionProvider } from '@/context/ConnectionContext'
import Sidebar from '@/components/Sidebar'
import StatusBar from '@/components/StatusBar'
import { StartFlightDialog } from '@/components/FlightDialogs'
import { Dialog, buttonStyles } from '@/components/ui/Dialog'
import DashboardPage from '@/pages/dashboard/DashboardPage'
import { dashboards, usePages } from '@/pages/dashboard/store'
import { fixedRoute, type PageId } from '@/routes'

const ACTIVE_PAGE_KEY = 'active-page'

export default function App() {
  const pages = usePages()
  const [active, setActive] = useState<PageId>(() => localStorage.getItem(ACTIVE_PAGE_KEY) ?? '')
  /** The user page in edit mode, if any. Only the open page can be. */
  const [editing, setEditing] = useState<string | null>(null)
  /** A page just made with +, whose name field starts selected. */
  const [created, setCreated] = useState<string | null>(null)
  /** The page waiting on delete confirmation. */
  const [deleting, setDeleting] = useState<string | null>(null)

  // A page that no longer exists (deleted) falls back to the first user page, then Flights.
  const current = fixedRoute(active) || pages.some(p => p.id === active) ? active : (pages[0]?.id ?? 'flights')
  const route = fixedRoute(current)
  const page = pages.find(p => p.id === current)
  const pageToDelete = pages.find(p => p.id === deleting)

  function navigate(id: PageId) {
    if (id !== current) {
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
    const id = dashboards.create()
    editPage(id)
    setCreated(id)
  }

  const setPageEditing = useCallback((on: boolean) => setEditing(on ? current : null), [current])

  return (
    <ThemeProvider>
      <ConnectionProvider>
        <div className="flex h-screen overflow-hidden bg-background text-foreground">
          <Sidebar
            pages={pages}
            activePage={current}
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
                page && (
                  <DashboardPage
                    key={page.id}
                    page={page}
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
      </ConnectionProvider>
    </ThemeProvider>
  )
}
