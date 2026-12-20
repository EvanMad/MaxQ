import { Panel } from '@/components/ui/Panel'
import type { Packet } from '@shared/packet'

const SIZE = 140
const C = SIZE / 2 // centre
const R = 52
const ROCKET_LENGTH = 44 // centre to nose
const ROCKET_TAIL = 14   // centre to tail
const NOSE = 5
const LABELS = [0, 90, 180, 270]

/** The angle field is a byte: 0–255 spans a full turn. */
function toDegrees(raw: number): number {
  return Math.round((raw / 255) * 360)
}

/** Green near vertical, amber past 30°, red past 90°. */
function tiltColor(deg: number): string {
  return deg < 30 ? '#34d399' : deg < 90 ? '#f59e0b' : '#f87171'
}

/** The rocket's tilt from vertical: 0° points straight up, increasing clockwise. */
export default function AnglePanel({ latest }: { latest: Packet }) {
  const deg = toDegrees(latest.angle)
  const color = tiltColor(deg)

  return (
    <Panel title="Angle">
      <div className="flex flex-1 items-center gap-5">
        <div className="flex flex-col justify-center">
          <span className="font-mono text-4xl font-semibold tabular-nums" style={{ color }}>
            {deg}
          </span>
          <span className="mt-0.5 text-sm text-muted-foreground">degrees</span>
        </div>
        <div className="flex flex-1 items-center justify-center">
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-36 w-36">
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
              const a = ((d - 90) * Math.PI) / 180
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

            {/* Rocket, drawn pointing up and turned by the angle */}
            <g transform={`rotate(${deg} ${C} ${C})`} fill={color}>
              <line x1={C} y1={C + ROCKET_TAIL} x2={C} y2={C - ROCKET_LENGTH} stroke={color} strokeWidth="3" strokeLinecap="round" />
              <polygon points={`${C},${C - ROCKET_LENGTH - NOSE} ${C - NOSE * 0.6},${C - ROCKET_LENGTH} ${C + NOSE * 0.6},${C - ROCKET_LENGTH}`} />
            </g>
            <circle cx={C} cy={C} r="3" fill={color} />
          </svg>
        </div>
      </div>
    </Panel>
  )
}
