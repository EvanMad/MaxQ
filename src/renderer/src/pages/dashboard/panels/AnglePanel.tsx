import { Panel } from '@/components/ui/Panel'
import type { ParsedFrame } from '@/state/telemetry'
import { cn } from '@/lib/utils'
import { DialLayout } from './DialLayout'

const SIZE = 140
const C = SIZE / 2 // centre
const R = 52
const ROCKET_LENGTH = 44 // centre to nose
const ROCKET_TAIL = 14   // centre to tail
const NOSE = 5
const LABELS = [0, 90, 180]
/** The angle sent when the rocket is upright. */
const UPRIGHT = 90

/** Green within 30° of upright, amber within 60°, red beyond. */
function tiltColor(deg: number): string {
  const tilt = Math.abs(deg - UPRIGHT)
  return tilt < 30 ? '#34d399' : tilt < 60 ? '#f59e0b' : '#f87171'
}

/** The rocket's angle, 0–180°: 90° points straight up, 0° left and 180° right. */
export function AnglePanel({ frames }: { frames: readonly ParsedFrame[] }) {
  const angle = frames.at(-1)?.values.angle ?? null
  const deg = angle ?? UPRIGHT
  const color = tiltColor(deg)

  return (
    <Panel title="Angle">
      <DialLayout
        value={angle !== null ? `${deg}°` : '—'}
        dial={
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className={cn('h-full w-full', angle === null && 'opacity-40')}>
            {/* Outer ring */}
            <circle cx={C} cy={C} r={R} fill="none" className="stroke-border" strokeWidth="1" />

            {/* Ticks every 30°, longer every 90° */}
            {Array.from({ length: 12 }, (_, i) => {
              const major = i % 3 === 0
              return (
                <line key={i}
                  x1={C} y1={C - R + (major ? 7 : 4)} x2={C} y2={C - R}
                  transform={`rotate(${i * 30} ${C} ${C})`}
                  className="stroke-muted-foreground" strokeWidth={major ? 1.5 : 0.75} opacity="0.4"
                />
              )
            })}

            {LABELS.map(d => {
              const a = ((d - 180) * Math.PI) / 180
              return (
                <text key={d}
                  x={(C + Math.cos(a) * (R - 14)).toFixed(1)}
                  y={(C + Math.sin(a) * (R - 14)).toFixed(1)}
                  textAnchor="middle" dominantBaseline="central"
                  fontSize="7" className="fill-muted-foreground" opacity="0.55">
                  {d}°
                </text>
              )
            })}

            {/* Rocket, drawn pointing up and turned by its distance from upright */}
            <g transform={`rotate(${deg - UPRIGHT} ${C} ${C})`} fill={color}>
              <line x1={C} y1={C + ROCKET_TAIL} x2={C} y2={C - ROCKET_LENGTH} stroke={color} strokeWidth="3" strokeLinecap="round" />
              <polygon points={`${C},${C - ROCKET_LENGTH - NOSE} ${C - NOSE * 0.6},${C - ROCKET_LENGTH} ${C + NOSE * 0.6},${C - ROCKET_LENGTH}`} />
            </g>
            <circle cx={C} cy={C} r="3" fill={color} />
          </svg>
        }
      />
    </Panel>
  )
}
