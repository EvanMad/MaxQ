import { Check } from 'lucide-react'

export function Checkbox({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <span className="relative flex h-4 w-4 shrink-0">
      <input
        type="checkbox"
        className="peer h-4 w-4 appearance-none rounded border border-input bg-background outline-none checked:border-0 checked:bg-primary focus-visible:ring-2 focus-visible:ring-ring"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
      />
      <Check
        strokeWidth={3}
        className="pointer-events-none absolute inset-0 m-auto h-3 w-3 text-primary-foreground opacity-0 peer-checked:opacity-100"
      />
    </span>
  )
}
