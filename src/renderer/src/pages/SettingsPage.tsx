import { useState } from 'react'
import { Download, Moon, Sun, Upload } from 'lucide-react'
import { useTheme } from '@/context/ThemeContext'
import { useCurrentRocket } from '@/state/currentRocket'
import { dashboards, pagesLoadProblem, usePages } from '@/pages/dashboard/store'

export default function SettingsPage() {
  const { theme, toggleTheme } = useTheme()

  return (
    <div className="mx-auto max-w-lg px-8 py-10">
      <h1 className="mb-8 text-xl font-semibold tracking-tight">Settings</h1>

      <div className="space-y-8">
        {/* Appearance */}
        <section>
          <h2 className="mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Appearance
          </h2>
          <div className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3">
            <div>
              <p className="text-sm font-medium">Theme</p>
              <p className="text-xs text-muted-foreground">
                {theme === 'dark' ? 'Dark mode' : 'Light mode'}
              </p>
            </div>
            <button
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-background transition-colors hover:bg-accent"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </section>

        <PageSettings />
      </div>
    </div>
  )
}

const outlineButton =
  'inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-sm transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'

/** The rocket's views to and from layout files, e.g. to back them up or share a layout. */
function PageSettings() {
  const current = useCurrentRocket()
  const rocket = current?.fromRecording ? null : (current?.rocket ?? null)
  const pages = usePages(rocket?.id)
  const [notice, setNotice] = useState<string | null>(pagesLoadProblem())

  async function exportAll() {
    const res = await dashboards.export(pages, `${rocket!.name} views`)
    if (res.ok) setNotice(`Saved ${res.path.split(/[\\/]/).pop()}`)
    else if (res.error) setNotice(res.error)
  }

  async function importFile() {
    const res = await window.api.layouts.import()
    if (!res.ok) {
      if (res.error) setNotice(res.error)
      return
    }
    const n = dashboards.import(res.pages, rocket!.id)
    setNotice(n === 0 ? `No views in ${res.file}` : `Added ${n} view${n === 1 ? '' : 's'}`)
  }

  return (
    <section>
      <h2 className="mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground">
        Views{rocket && ` · ${rocket.name}`}
      </h2>
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
        <p className="min-w-0 truncate text-sm text-muted-foreground" title={notice ?? undefined}>
          {notice ?? `${pages.length} view${pages.length === 1 ? '' : 's'}`}
        </p>
        <div className="flex shrink-0 gap-2">
          <button className={outlineButton} onClick={importFile} disabled={!rocket}>
            <Upload className="h-4 w-4" /> Import…
          </button>
          <button className={outlineButton} onClick={exportAll} disabled={pages.length === 0}>
            <Download className="h-4 w-4" /> Export…
          </button>
        </div>
      </div>
    </section>
  )
}
