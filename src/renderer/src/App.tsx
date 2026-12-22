import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Rocket } from '@shared/device'
import { ThemeProvider } from '@/context/ThemeContext'
import RocketSidebar from '@/components/RocketSidebar'
import Sidebar from '@/components/Sidebar'
import StatusBar from '@/components/StatusBar'
import { StartFlightDialog } from '@/components/FlightDialogs'
import { Dialog, buttonStyles } from '@/components/ui/Dialog'
import DashboardPage from '@/pages/dashboard/DashboardPage'
import HomePage from '@/pages/HomePage'
import RocketSetup, { NewRocketDialog } from '@/pages/RocketSetup'
import { starterPages } from '@/pages/dashboard/pageData'
import { dashboards, usePages } from '@/pages/dashboard/store'
import { rocketFromRecording, useCurrentRocket, useLiveRocket } from '@/state/currentRocket'
import { useFlight } from '@/state/flight'
import { useReplay } from '@/state/replay'
import { saveRockets, selectRocket, useRockets } from '@/state/rockets'
import { useTelemetrySource } from '@/state/telemetry'
import { HOME, SETUP, fixedRoute, type PageId } from '@/routes'

/** Kept if the window reloads, but not from one run of the app to the next. */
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
  const [active, setActive] = useState<PageId>(() => sessionStorage.getItem(ACTIVE_PAGE_KEY) ?? HOME)
  /** The view last open for each rocket, to go back to. */
  const lastView = useRef(new Map<string, PageId>())
  /** The view in edit mode, if any. Only the open one can be. */
  const [editing, setEditing] = useState<string | null>(null)
  /** A view just made with +, whose name field starts selected. */
  const [created, setCreated] = useState<string | null>(null)
  /** The view waiting on delete confirmation. */
  const [deleting, setDeleting] = useState<string | null>(null)
  const [creatingRocket, setCreatingRocket] = useState(false)
  /** The rocket waiting on delete confirmation, and why it couldn't be. */
  const [deletingRocket, setDeletingRocket] = useState<{ rocket: Rocket; problem?: string } | null>(null)

  // A page that no longer exists, or is another rocket's, falls back to the rocket's first view.
  const home = active === HOME || (!current && !fixedRoute(active))
  const exists = home || fixedRoute(active) || (active === SETUP && current && !current.fromRecording) || views.some(v => v.id === active)
  const open = home ? HOME : exists ? active : (views[0]?.id ?? SETUP)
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
    sessionStorage.setItem(ACTIVE_PAGE_KEY, id)
  }

  function openRocket(id: string, page = lastView.current.get(id) ?? '') {
    if (id === current?.rocket.id && !route && !home && page !== SETUP) return // already there
    selectRocket(id)
    navigate(page)
  }

  const recording = live?.fromRecording ? live.rocket.name : null

  // A flight started from the home page opens its rocket.
  const flying = useFlight()?.file ?? null
  useEffect(() => {
    if (flying && home) navigate('')
  }, [flying])

  // A replay opens on its rocket, which can become known after the replay's state does.
  const openedReplay = useRef<number | null>(null)
  useEffect(() => {
    if (!replaying) openedReplay.current = null
    else if (live && openedReplay.current !== replay.load) {
      openedReplay.current = replay.load
      openRocket(live.rocket.id)
    }
  }, [replaying, replay.load, live])

  // One that isn't set up here goes when its replay is closed.
  const onRecording = !route && !home && current?.fromRecording === true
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

  async function deleteRocket(rocket: Rocket) {
    const problem = await saveRockets(rockets.filter(r => r.id !== rocket.id))
    if (problem) return setDeletingRocket({ rocket, problem })
    setDeletingRocket(null)
    dashboards.removeRocket(rocket.id)
    if (!route && current?.rocket.id === rocket.id) navigate(HOME)
  }

  /** Asks first. */
  function askToDelete(id: string) {
    const rocket = rockets.find(r => r.id === id)
    if (rocket) setDeletingRocket({ rocket })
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
          activeRocket={route || home ? null : (current?.rocket.id ?? null)}
          activePage={open}
          onHome={() => navigate(HOME)}
          onNavigate={navigate}
          onOpenRocket={openRocket}
          onEditRocket={id => openRocket(id, SETUP)}
          onDeleteRocket={askToDelete}
          onNewRocket={() => setCreatingRocket(true)}
        />
        <div className="flex flex-1 flex-col overflow-hidden">
          <StatusBar />
          <div className="flex min-h-0 flex-1">
            {!route && !home && current && (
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
              ) : home || !current ? (
                <HomePage onNewRocket={() => setCreatingRocket(true)} />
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
                  onDelete={() => askToDelete(current.rocket.id)}
                />
              )}
            </main>
          </div>
        </div>
      </div>
      <StartFlightDialog />
      {creatingRocket && <NewRocketDialog onClose={() => setCreatingRocket(false)} onCreate={rocket => void addRocket(rocket)} />}
      <Dialog open={!!deletingRocket} onClose={() => setDeletingRocket(null)} title={`Delete “${deletingRocket?.rocket.name}”?`}>
        {deletingRocket?.problem && <p className="mb-4 text-xs text-destructive">{deletingRocket.problem}</p>}
        <div className="flex justify-end gap-2">
          <button className={buttonStyles.outline} onClick={() => setDeletingRocket(null)}>Cancel</button>
          <button className={buttonStyles.destructive} onClick={() => void deleteRocket(deletingRocket!.rocket)}>Delete</button>
        </div>
      </Dialog>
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
