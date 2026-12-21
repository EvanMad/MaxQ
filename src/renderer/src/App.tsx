import { useState } from 'react'
import { ThemeProvider } from '@/context/ThemeContext'
import { ConnectionProvider } from '@/context/ConnectionContext'
import Sidebar from '@/components/Sidebar'
import StatusBar from '@/components/StatusBar'
import { StartFlightDialog } from '@/components/FlightDialogs'
import { DEFAULT_PAGE, ROUTES, type PageId } from '@/routes'

export default function App() {
  const [activePage, setActivePage] = useState<PageId>(DEFAULT_PAGE)
  const Page = ROUTES.find(r => r.id === activePage)!.page

  return (
    <ThemeProvider>
      <ConnectionProvider>
        <div className="flex h-screen overflow-hidden bg-background text-foreground">
          <Sidebar activePage={activePage} onNavigate={setActivePage} />
          <div className="flex flex-1 flex-col overflow-hidden">
            <StatusBar />
            <main className="flex-1 overflow-hidden"><Page /></main>
          </div>
        </div>
        <StartFlightDialog />
      </ConnectionProvider>
    </ThemeProvider>
  )
}
