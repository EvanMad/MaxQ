import { Panel } from '@/components/ui/Panel'
import { useSvgId } from '@/components/charts/useSvgId'
import type { Packet } from '@shared/packet'

const SIZE = 140
const C = SIZE / 2 // centre
const R = 56
const POINTER = '#f59e0b'
/** Tick marks on the roll scale, in degrees either side of level. */
const TICKS = [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]

/** An artificial horizon: the sky and ground turn with the roll; the aircraft symbol stays level. */
export default function RollPanel({ latest }: { latest: Packet }) {
  const roll = latest.roll
  const clipId = useSvgId()

  return (
    <Panel title="Roll">
      <div className="flex flex-1 items-center gap-5">
        <div className="flex flex-col justify-center">
          <span className="font-mono text-4xl font-semibold tabular-nums text-amber-400">
            {roll > 0 ? '+' : ''}{roll}
          </span>
          <span className="mt-0.5 text-sm text-muted-foreground">degrees</span>
          <span className="mt-3 font-mono text-[10px] text-muted-foreground">
            {Math.abs(roll) < 5 ? 'level' : roll > 0 ? 'roll right' : 'roll left'}
          </span>
        </div>
        <div className="flex flex-1 items-center justify-center">
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-36 w-36">
            <defs>
              <clipPath id={clipId}>
                <circle cx={C} cy={C} r={R} />
              </clipPath>
            </defs>

            {/* Sky, ground and horizon line, turned by the roll */}
            <g clipPath={`url(#${clipId})`}>
              <g transform={`rotate(${roll} ${C} ${C})`}>
                <rect x={C - R - 2} y={C - R - 2} width={2 * R + 4} height={R + 2} fill="#1e3a5f" opacity="0.7" />
                <rect x={C - R - 2} y={C} width={2 * R + 4} height={R + 2} fill="#4a2c0a" opacity="0.6" />
                <line x1={C - R} y1={C} x2={C + R} y2={C} stroke="#94a3b8" strokeWidth="1.5" />
              </g>
            </g>

            {/* Outer ring */}
            <circle cx={C} cy={C} r={R} fill="none" className="stroke-border" strokeWidth="1.5" />

            {/* Roll scale around the top of the ring */}
            {TICKS.map(deg => {
              const major = deg % 30 === 0
              return (
                <line key={deg}
                  x1={C} y1={C - R + (major ? 7 : 4)} x2={C} y2={C - R + 1}
                  transform={`rotate(${deg} ${C} ${C})`}
                  className="stroke-muted-foreground" strokeWidth={major ? 1.5 : 1} opacity="0.6"
                />
              )
            })}

            {/* Roll pointer, turns with the roll */}
            <polygon
              points={`${C},${C - R + 10} ${C - 5},${C - R + 18} ${C + 5},${C - R + 18}`}
              fill={POINTER}
              transform={`rotate(${roll} ${C} ${C})`}
            />

            {/* Fixed aircraft symbol */}
            <line x1={C - 18} y1={C} x2={C - 5} y2={C} stroke={POINTER} strokeWidth="2.5" strokeLinecap="round" />
            <line x1={C + 5} y1={C} x2={C + 18} y2={C} stroke={POINTER} strokeWidth="2.5" strokeLinecap="round" />
            <circle cx={C} cy={C} r="3" fill={POINTER} />
          </svg>
        </div>
      </div>
    </Panel>
  )
}
