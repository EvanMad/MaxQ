import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import type { Rocket } from '@shared/device'
import { ThemeProvider } from '@/context/ThemeContext'
import RocketSidebar from '@/components/RocketSidebar'
import Sidebar from '@/components/Sidebar'
import StatusBar from '@/components/StatusBar'
import { StartFlightDialog } from '@/components/FlightDialogs'
import { Dialog, buttonStyles } from '@/components/ui/Dialog'
import DashboardPage from '@/pages/dashboard/DashboardPage'
import RocketSetup, { NewRocketDialog } from '@/pages/RocketSetup'
import { starterPages } from '@/pages/dashboard/pageData'
import { dashboards, usePages } from '@/pages/dashboard/store'
import { rocketFromRecording, useCurrentRocket, useLiveRocket } from '@/state/currentRocket'
import { useReplay } from '@/state/replay'
import { saveRockets, selectRocket, useRockets } from '@/state/rockets'
import { useTelemetrySource } from '@/state/telemetry'
import { SETUP, fixedRoute, type PageId } from '@/routes'

const ACTIVE_PAGE_KEY = 'active-page'

export default function App() {
  const rockets = useRockets()
  const current = useCurrentRocket()
  const live = useLiveRocket()
  const source = useTelemetrySource()
  const replay = useReplay()
  const replaying = replay.status !== 'empty'
  const saved = usePages(current?.rocket.id)
  // A rocket that isn't set up here has no views of its own.
  const views = useMemo(() => (current?.fromRecording ? starterPages(current.rocket.id, current.rocket.devices) : saved), [current, saved])
  const [active, setActive] = useState<PageId>(() => localStorage.getItem(ACTIVE_PAGE_KEY) ?? '')
  /** The view last open for each rocket, to go back to. */
  const lastView = useRef(new Map<string, PageId>())
  /** The view in edit mode, if any. Only the open one can be. */
  const [editing, setEditing] = useState<string | null>(null)
  /** A view just made with +, whose name field starts selected. */
  const [created, setCreated] = useState<string | null>(null)
  /** The view waiting on delete confirmation. */
  const [deleting, setDeleting] = useState<string | null>(null)
  const [creatingRocket, setCreatingRocket] = useState(false)

  // A page that no longer exists, or is another rocket's, falls back to the rocket's first view.
  const exists = fixedRoute(active) || (active === SETUP && current && !current.fromRecording) || views.some(v => v.id === active)
  const open = exists ? active : (views[0]?.id ?? SETUP)
  const route = fixedRoute(open)
  const view = views.find(v => v.id === open)
  const viewToDelete = views.find(v => v.id === deleting)

  function navigate(id: PageId) {
    if (id !== open) {
      setEditing(null)
      setCreated(null)
    }
    if (current && views.some(v => v.id === id)) lastView.current.set(current.rocket.id, id)
    setActive(id)
    localStorage.setItem(ACTIVE_PAGE_KEY, id)
  }

  function openRocket(id: string, page = lastView.current.get(id) ?? '') {
    if (id === current?.rocket.id && !route && page !== SETUP) return // already there
    selectRocket(id)
    navigate(page)
  }

  const recording = live?.fromRecording ? live.rocket.name : null

  // A replay opens on its rocket, which can become known after the replay's state does.
  const openedReplay = useRef<string | null>(null)
  useEffect(() => {
    if (replay.name === null) openedReplay.current = null
    else if (live && openedReplay.current !== replay.name) {
      openedReplay.current = replay.name
      openRocket(live.rocket.id)
    }
  }, [replay.name, live])

  // One that isn't set up here goes when its replay is closed.
  const onRecording = !route && current?.fromRecording === true
  const wasOnRecording = useRef(false)
  useEffect(() => {
    if (wasOnRecording.current && !onRecording && !source) navigate('flights')
    wasOnRecording.current = onRecording
  }, [onRecording, source])

  async function addRocket(rocket: Rocket, copyOf?: Rocket, page: PageId = SETUP): Promise<string | null> {
    const problem = await saveRockets([...rockets, rocket])
    if (problem) return problem
    if (copyOf) dashboards.copyRocket(copyOf, rocket)
    else dashboards.addRocket(rocket)
    openRocket(rocket.id, page)
    return null
  }

  function editView(id: string) {
    navigate(id)
    setEditing(id)
  }

  function newView() {
    const id = dashboards.create(current!.rocket.id)
    editView(id)
    setCreated(id)
  }

  const setViewEditing = useCallback((on: boolean) => setEditing(on ? open : null), [open])

  return (
    <ThemeProvider>
      <div className="flex h-screen overflow-hidden bg-background text-foreground">
        <Sidebar
          rockets={rockets}
          recording={recording}
          live={live && { id: live.rocket.id, as: replaying ? 'replay' : 'flight' }}
          activeRocket={route ? null : (current?.rocket.id ?? null)}
          activePage={open}
          onNavigate={navigate}
          onOpenRocket={openRocket}
          onEditRocket={id => openRocket(id, SETUP)}
          onNewRocket={() => setCreatingRocket(true)}
        />
        <div className="flex flex-1 flex-col overflow-hidden">
          <StatusBar />
          <div className="flex min-h-0 flex-1">
            {!route && current && (
              <RocketSidebar
                current={current}
                views={views}
                activePage={open}
                onNavigate={navigate}
                onNewView={newView}
                onEditView={editView}
                onDeleteView={setDeleting}
                onAddRocket={() => source && void addRocket(rocketFromRecording(source, rockets), undefined, '')}
              />
            )}
            <main className="min-w-0 flex-1 overflow-hidden">
              {route ? (
                <route.page />
              ) : !current ? (
                <div className="flex h-full flex-col items-center justify-center gap-3">
                  <p className="text-sm text-muted-foreground">No rockets</p>
                  <button className={buttonStyles.outline} onClick={() => setCreatingRocket(true)}>
                    <Plus className="h-4 w-4" /> New rocket
                  </button>
                </div>
              ) : view ? (
                <DashboardPage
                  key={view.id}
                  page={view}
                  current={current}
                  editing={editing === view.id}
                  onEditingChange={setViewEditing}
                  focusName={created === view.id}
                  onDelete={() => setDeleting(view.id)}
                />
              ) : (
                <RocketSetup
                  key={current.rocket.id}
                  rocket={rockets.find(r => r.id === current.rocket.id)!}
                  onAdd={addRocket}
                  onRemoved={() => navigate('')}
                />
              )}
            </main>
          </div>
        </div>
      </div>
      <StartFlightDialog />
      {creatingRocket && <NewRocketDialog onClose={() => setCreatingRocket(false)} onCreate={rocket => void addRocket(rocket)} />}
      <Dialog
        open={!!viewToDelete}
        onClose={() => setDeleting(null)}
        title={`Delete “${viewToDelete?.name.trim() || 'Untitled'}”?`}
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
