import { Plus } from 'lucide-react'
import { buttonStyles } from '@/components/ui/Dialog'
import { useRocketsProblem } from '@/state/rockets'

/** The page the app opens on, and the logo leads back to. */
export default function HomePage({ onNewRocket }: { onNewRocket: () => void }) {
  const problem = useRocketsProblem()
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Welcome to MaxQ Ground Station</h1>
      <p className="text-sm text-muted-foreground">Create and configure a rocket to start</p>
      <button className={`${buttonStyles.outline} mt-4`} onClick={onNewRocket}>
        <Plus className="h-4 w-4" /> New rocket
      </button>
      {problem && <p className="mt-4 text-sm text-destructive">{problem}</p>}
    </div>
  )
}
