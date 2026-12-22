import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface ComboboxOption {
  value: string
  label: string
}

const LIST_MAX_HEIGHT = 240
const GAP = 4

/**
 * A drop-down that can also be typed into, used for every choice in the app but
 * those with only a few fixed ones (`typeable={false}`).
 * Typing narrows the list. With `parse`, values that aren't in the list are
 * taken too; otherwise text that matches nothing goes back to the last choice.
 */
export function Combobox({ value, options, onChange, parse, format = v => v, id, label, placeholder, typeable = true, disabled, className }: {
  value: string
  options: readonly ComboboxOption[]
  onChange: (value: string) => void
  /** Reads typed text as a value, or null if it isn't one. */
  parse?: (text: string) => string | null
  /** Shows a value that isn't in the list. */
  format?: (value: string) => string
  id?: string
  /** Names it where there is no visible label. */
  label?: string
  placeholder?: string
  typeable?: boolean
  disabled?: boolean
  className?: string
}) {
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  /** What has been typed since the last choice; null when nothing has. */
  const [typed, setTyped] = useState<string | null>(null)
  /** The option picked out with the arrow keys. */
  const [active, setActive] = useState(-1)

  const query = typed?.trim().toLowerCase() ?? ''
  const shown = query ? options.filter(o => o.label.toLowerCase().includes(query)) : options
  const listed = open && shown.length > 0

  function close() {
    setOpen(false)
    setTyped(null)
    setActive(-1)
  }

  function show() {
    setOpen(true)
    setActive(-1)
  }

  function pick(next: string) {
    if (next !== value) onChange(next)
    close()
  }

  /** The value typed, if it is one. */
  function typedValue(): string | null {
    if (typed === null) return null
    const exact = options.find(o => o.label.toLowerCase() === query || o.value.toLowerCase() === query)
    return exact?.value ?? parse?.(typed.trim()) ?? null
  }

  // A popover sits above everything and isn't cut off by scrolling panels, yet stays inside its parent for clicks.
  useLayoutEffect(() => {
    const input = inputRef.current
    const list = listRef.current
    if (!listed || !input || !list) return
    list.showPopover()
    const box = input.getBoundingClientRect()
    const height = Math.min(list.scrollHeight + 2, LIST_MAX_HEIGHT)
    const below = box.bottom + GAP + height <= window.innerHeight
    list.style.top = `${below ? box.bottom + GAP : Math.max(GAP, box.top - GAP - height)}px`
    list.style.left = `${box.left}px`
    list.style.width = `${box.width}px`
  }, [listed, shown.length])

  // It is placed once, so it closes when what it is attached to moves.
  useEffect(() => {
    if (!listed) return
    const onScroll = (e: Event) => e.target !== listRef.current && setOpen(false)
    const onResize = () => setOpen(false)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [listed])

  useEffect(() => {
    if (active >= 0) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])

  function onKeyDown(e: React.KeyboardEvent) {
    if (!typeable && !open && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault()
      show()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return show()
      if (shown.length === 0) return
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive(a => (a === -1 && step === -1 ? shown.length - 1 : (a + step + shown.length) % shown.length))
    } else if (e.key === 'Enter' && (open || typed !== null)) {
      e.preventDefault()
      const next = shown[active]?.value ?? typedValue() ?? (query ? shown[0]?.value : undefined)
      if (next === undefined) close()
      else pick(next)
    } else if (e.key === 'Escape' && (open || typed !== null)) {
      // Closes the list only, not the panel settings or edit mode behind it.
      e.preventDefault()
      e.stopPropagation()
      close()
    }
  }

  return (
    <div className={cn('relative', className)}>
      <input
        ref={inputRef}
        id={id}
        aria-label={label}
        role="combobox"
        aria-expanded={listed}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        value={typed ?? options.find(o => o.value === value)?.label ?? format(value)}
        onChange={e => {
          setTyped(e.target.value)
          show()
        }}
        onClick={e => {
          if (open) return typeable ? undefined : close()
          if (typeable) e.currentTarget.select()
          show()
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          const next = typedValue()
          if (next === null) close()
          else pick(next)
        }}
        placeholder={placeholder}
        readOnly={!typeable}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        className={cn(
          'w-full rounded-md border border-input bg-background py-2 pl-3 pr-8 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50',
          !typeable && 'cursor-default select-none',
        )}
      />
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      {listed && (
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          popover="manual"
          style={{ maxHeight: LIST_MAX_HEIGHT }}
          onPointerDown={e => e.preventDefault()} // keeps the input focused
          className="fixed inset-auto m-0 overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          {shown.map((o, i) => (
            <div
              key={o.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={o.value === value}
              onMouseDown={e => e.preventDefault()}
              onClick={e => {
                e.preventDefault() // a surrounding label would click the input and open the list again
                pick(o.value)
              }}
              className={cn(
                'cursor-default truncate rounded px-2 py-1.5 text-sm hover:bg-accent',
                i === active && 'bg-accent',
                o.value === value && 'font-medium',
              )}
            >
              {o.label}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
