import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import gsap from 'gsap'
import { PHONES, phones } from './phones'
import { play } from './sound'

// Three screens of the PGE app, rebuilt from the Figma designs so they can be used:
// restore the power, explore energy use, and build a payment plan. The 3D scene
// lays each one over its phone. Numbers are examples, as in the designs.

const money = (value: number) => `$${value.toFixed(2)}`

const ICONS: Record<string, ReactNode> = {
  home: <path d="M3 12 12 3.5 21 12M5.5 10v10.5h4.8V14h3.4v6.5h4.8V10" />,
  bill: <path d="M5 2.5h9.5L19 7v14.500H5zM14 2.500V7.500h5M14 10.700c-.6-.7-3.900-1.100-3.900.700s4.100 1 4.100 2.900-3.500 1.700-4.300.6M12 9.200v7.600" />,
  chart: <path d="M3.500 3.500h17v17h-17zM8 11v6M12 7v10M16 13.500V17" />,
  list: <path d="M14 20.500H4v-17h15V13M7.500 8h.1M10.500 8H16M7.500 12h.1M10.500 12H16M7.500 16h.1M10.500 16H13M18.500 15.500v6M15.500 18.500h6" />,
  bolt: <path d="M12 2.500a9.500 9.500 0 1 0 0 19 9.500 9.500 0 0 0 0-19M13 6.500 8.500 13H12l-1 4.500 4.500-6.500H12z" />,
  flash: <path d="M14 2.500 5.500 13.500H11L9.500 21.500 18.500 10H13z" />,
  lamp: <path d="M12 3v3M4 15a8 8 0 0 1 16 0zM9.500 15.500a2.500 2.500 0 0 0 5 0" />,
  bell: <path d="M6 17V11a6 6 0 0 1 12 0v6l1.500 1.500h-15zM10 21h4" />,
  plug: <path d="M3 5h5a4 4 0 0 1 0 8H7a3.500 3.500 0 0 0 0 7h5M12 16.500h3.500a3 3 0 0 1 0 7H12zM18.500 18.500H21M18.500 21.500H21" transform="translate(0 -2)" />,
  calendar: <path d="M13 20.500H3.500v-16h17V12M3.500 9h17M8 2.500v4M16 2.500v4M21 17.500a3.500 3.500 0 1 0-.5 2.500M21.500 14.500v3h-3" />,
  receipt: <path d="M7 17.500V3.500l2 1.300 2-1.300 2 1.300 2-1.300 2 1.300 2-1.300v17H5a2 2 0 0 1-2-2v-1h12v1a2 2 0 0 0 2 2M10 9h6M10 12.500h6" />,
  dryer: <path d="M4.500 2.500h15v19h-15zM8 5.500h.1M11 5.500h.1M12 9a5 5 0 1 0 0 10 5 5 0 0 0 0-10M10.500 12c-1 1.500 1 2.500 0 4M13.500 12c-1 1.500 1 2.500 0 4" />,
  cooling: <path d="M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10M12 10.500v3M10.500 12h3" />,
  water: <path d="M4.500 2.500h15v19h-15zM12 6c3 3 4 4.500 4 6.500a4 4 0 0 1-8 0c0-1.500 1-2.500 2-3.500.5 1 1 1.500 1.500 1.500C12.500 10 12.500 8 12 6M4.500 19c2.500-1.500 5 1 7.500 0s5-1 7.500 0" />,
  check: <path d="m5 12.500 4.500 4.500L19 7.500" />,
  down: <path d="m5 9 7 7 7-7" />,
  next: <path d="m9 5 7 7-7 7" />,
  back: <path d="M20 12H4m6-6-6 6 6 6" />,
  close: <path d="m5 5 14 14M19 5 5 19" />,
  moon: <path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500" />,
  sun: <path d="M12 7.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9M12 1.500v3M12 19.500v3M1.500 12h3M19.500 12h3M4.600 4.600l2.100 2.100M17.300 17.300l2.100 2.100M4.600 19.400l2.100-2.100M17.300 6.700l2.100-2.100" />,
}
const Icon = ({ name }: { name: string }) => (
  <svg className="ph-icon" viewBox="0 0 24 24" aria-hidden="true">
    {ICONS[name]}
  </svg>
)

/** A number that runs to its new value. */
function Num({ value, as }: { value: number; as: (n: number) => string }) {
  const span = useRef<HTMLSpanElement>(null)
  const at = useRef({ n: value })
  const write = useRef(as)
  useLayoutEffect(() => {
    write.current = as
  })
  useLayoutEffect(() => {
    const tween = gsap.to(at.current, { n: value, duration: 0.45, ease: 'power2.out', onUpdate: () => void (span.current && (span.current.textContent = write.current(at.current.n))) })
    return () => void tween.kill()
  }, [value])
  return <span ref={span}>{as(value)}</span>
}

// --- The frame that every screen shares ------------------------------------

function StatusBar() {
  return (
    <div className="ph-status">
      <span>9:41</span>
      <svg viewBox="0 0 76 14" aria-hidden="true">
        <path d="M0 9h3v4H0zM5 6.500h3V13H5zM10 4h3v9h-3zM15 1h3v12h-3z" />
        <path d="M26 5a11 11 0 0 1 16 0l-2 2a8 8 0 0 0-12 0zM30 9a5.600 5.600 0 0 1 8 0l-4 4z" />
        <rect x="49" y="1" width="23" height="12" rx="3.500" />
        <rect x="73.500" y="5" width="2" height="4" rx="1" />
      </svg>
    </div>
  )
}

function Header({ back = false }: { back?: boolean }) {
  return (
    <div className="ph-head">
      <StatusBar />
      <div className="ph-account">
        {back && (
          <span className="ph-back">
            <Icon name="back" /> Back
          </span>
        )}
        <span>
          Acc: 0163530000 <small>▾</small>
        </span>
        <Icon name="bell" />
        <svg className="ph-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M1.500 5.500h21M1.500 12h21M1.500 18.500h21" />
        </svg>
      </div>
    </div>
  )
}

/** The app's own menu. The three screens that are here can be reached with it. */
function Nav({ here, go }: { here: number; go: (phone: number) => void }) {
  const item = (icon: string, phone: number) => (
    <button type="button" key={icon} aria-current={phone === here ? 'page' : undefined} aria-label={PHONES[phone].name} onClick={() => phone !== here && go(phone)}>
      <Icon name={icon} />
    </button>
  )
  return (
    <div className="ph-nav" role="group" aria-label="App menu">
      <span>
        <Icon name="home" />
      </span>
      {item('bill', 2)}
      {item('chart', 0)}
      <span>
        <Icon name="list" />
      </span>
      {item('bolt', 1)}
    </div>
  )
}

// --- Outages: bring the power back to the house ----------------------------

const NODES = [62, 167, 272, 377]
const STAGES = [
  { status: 'Situation assessment', title: 'Your power is out', note: 'We have identified an outage at this location and our team is dispatching crews to assess the issue.', affected: 24 },
  { status: 'Cause determined', title: 'We found the cause', note: 'Our crew has finished their assessment and is developing a plan to restore your power.', affected: 16 },
  { status: 'Crew onsite', title: 'Almost there', note: 'Our crews are actively working to restore your power.', affected: 8 },
  { status: 'Power restored', title: 'Your power is back', note: 'Our crew has finished their work. If your power is still out, please check your circuit breaker.', affected: 0 },
]

const MOUNTAIN = 'M0 228 28 216 52 207 63 201 74 194 108 195 133 183 140 175 150 171 160 161 203 127 221 138 234 140 259 162 280 172 324 194 380 215 418 227.500 440 232V302H0z'
const LATTICE = 'l9 12-9 12 9 12-9 12 9 11m0-59-9 12 9 12-9 12 9 12-9 11'

/** The drawing from the app's outage screen, by day and by night. */
const Valley = memo(function Valley() {
  return (
    <svg className="ph-valley" viewBox="0 0 440 334" aria-hidden="true">
      <rect className="ph-ground" y="302" width="440" height="32" />
      <g className="ph-stars">
        {[[127, 43], [89, 54], [195, 58], [253, 43], [314, 21], [406, 28], [362, 47], [286, 67], [231, 83], [163, 93], [110, 91], [35, 79], [63, 110], [328, 93], [391, 99]].map(([x, y], i) => (
          <circle key={x} cx={x} cy={y} r={1.100 + (i % 3) * 0.3} style={{ animationDelay: `${i * -0.7}s` }} />
        ))}
      </g>
      <path className="ph-peak-far" d={MOUNTAIN} />
      <path className="ph-peak-near" d="M0 228 28 216 52 207 63 201 74 194 108 195 133 183 140 175 150 171 160 161 203 127 195 136Q206 152 206 175C204 193 196 197 196 208 200 219 226 224 229 243L200 302H0z" />
      <path className="ph-hill-far" d="M60 250C95 236 120 238 135 246S165 246 185 240 215 244 245 242 330 250 440 256V302H60z" />
      <path className="ph-hill" d="M0 245C40 246 90 249 120 252S150 262 165 264 220 267 280 266 360 271 440 272V302H0z" />
      <g className="ph-steel">
        <path className="ph-beam" d="M20 217.500H99" />
        <path d={`M22 219v59h9v-59zM22 219${LATTICE}M88 219v59h9v-59zM88 219${LATTICE}`} />
        <path d="M53 264v14h9v-14zl9 14m0-14-9 14M70.500 264v14h9v-14zl9 14m0-14-9 14" />
        <path d="M32 236C33 250 36 258 40 261M53 219V236C52 250 50 258 46 261M62 219C65 235 64 243 60 249M71 219C69 235 69 243 72 249M80 219C82 235 81 243 78 249" />
        <path className="ph-pole" d="M167.700 187V278" />
        <path className="ph-beam" d="M152 197.700H183" />
        <path className="ph-post" d="M272 209V268" />
      </g>
      <g className="ph-metal">
        <path d="M37 260h11v18H37zM52 253h12v11H52zM69.500 253h12v11h-12zM154 190h3.500v5.500H154zM159.500 190h3.500v5.500h-3.500zM172 190h3.500v5.500H172zM177.500 190h3.500v5.500h-3.500zM273.500 213h4v6h-4z" />
      </g>
      <path d="M38.500 274h6v3h-6z" fill="#ffd23c" />
      <g className="ph-wire">
        <path d="M98 218C112 226 146 227 156 199" />
        <path d="M180 199C190 236 246 240 274 220" />
        <path d="M275 220C279 246 312 261 353 262" />
      </g>
      <g className="ph-current">
        <path pathLength="1" d="M98 218C112 226 146 227 156 199" style={{ '--part': 'var(--a)' } as CSSProperties} />
        <path pathLength="1" d="M180 199C190 236 246 240 274 220" style={{ '--part': 'var(--b)' } as CSSProperties} />
        <path pathLength="1" d="M275 220C279 246 312 261 353 262" style={{ '--part': 'var(--c)' } as CSSProperties} />
      </g>
      <circle className="ph-halo" cx="388" cy="262" r="58" />
      <g>
        <path d="M382.500 239h5v8h-5z" fill="#bdb8b0" />
        <path d="M353 278V261L370 245.500 385 260V278z" fill="#f3f1ec" />
        <path d="M359 278V260L369 250.500V278z" fill="#6d6d6d" />
        <path d="M384.500 260H421V278H384.500z" fill="#9da8ac" />
        <path d="M370 245H405L421.500 260.500H386z" fill="#d5d2cb" />
        <path d="M353 261 370 245.500 385.500 260.500" fill="none" stroke="#9da8ac" strokeWidth="2" />
        <path d="M374 267.500h6V278h-6z" fill="#003a5d" />
        <path className="ph-window" d="M372.500 254 379.500 260.500H372.500zM395.500 264h3v12.500h-3zM404.300 264h3v12.500h-3z" />
      </g>
    </svg>
  )
})

function Outage({ stage, held, onPull, onLet, onStep, report, restore }: { stage: number; held: boolean; onPull: (v: number) => void; onLet: () => void; onStep: (by: number) => void; report: () => void; restore: () => void }) {
  const now = STAGES[stage]
  return (
    <div className="ph-app ph-outage" data-stage={stage}>
      <Valley />
      <Header />
      <div className="ph-track">
        <i />
        {NODES.map((x, i) => (
          <b key={x} style={{ left: x }} className={i <= stage ? 'ok' : ''}>
            {i <= stage ? <Icon name="check" /> : '!'}
          </b>
        ))}
        {stage < 3 && (
          <span className="ph-pull">
            <Icon name="flash" />
          </span>
        )}
        <input
          type="range"
          min="0"
          max="3"
          step="any"
          defaultValue="0"
          aria-label="Pull the power along the line to the house"
          aria-valuetext={now.status}
          onInput={(event) => onPull(+event.currentTarget.value)}
          onPointerUp={onLet}
          onPointerCancel={onLet}
          onKeyDown={(event) => {
            const by = { ArrowRight: 1, ArrowUp: 1, End: 3, ArrowLeft: -1, ArrowDown: -1, Home: -3 }[event.key]
            if (!by) return
            event.preventDefault()
            onStep(by)
          }}
        />
      </div>
      <p className="ph-title">
        {now.title}
        <small>{stage === 3 ? 'Thank you for your patience.' : held ? 'Pull the spark along the line to the house.' : 'Estimated restoration: 12:56 a.m.'}</small>
      </p>
      <div className="ph-sheet">
        <div className="ph-card">
          <h4>
            <Icon name="home" /> 0163530000 (Primary)
          </h4>
          <dl>
            <dt>Estimated restoration:</dt>
            <dd>Mon 12, 12:56 a.m.</dd>
            <dt>Restoration status:</dt>
            <dd className="ph-link">{now.status}</dd>
            <dt>Cause of outage:</dt>
            <dd>{stage === 0 ? 'Being checked' : 'Downed power line'}</dd>
          </dl>
          <p className="ph-note">{now.note}</p>
        </div>
        <div className="ph-tiles">
          <button type="button" onClick={report} aria-disabled={stage === 0}>
            Report an outage
            <Icon name="flash" />
          </button>
          <button type="button" onClick={restore} aria-disabled={stage === 3}>
            My power is on
            <Icon name="lamp" />
          </button>
        </div>
      </div>
    </div>
  )
}

// --- Energy use: every day and month, by time of day -----------------------

type Bar = { label: string; under: string; name: string; use: [number, number, number]; heat: number; share: [number, number, number] }
const bar = (label: string, under: string, name: string, off: number, part: number, peak: number, heat: number, share: [number, number, number]): Bar => ({ label, under, name, use: [off, part, peak], heat, share })
const PERIODS = {
  day: {
    top: 10,
    bars: [
      bar('10', 'Mon', 'Monday 10', 2.2, 1.15, 0.65, 58, [12, 31, 22]),
      bar('11', 'Tue', 'Tuesday 11', 2, 3.85, 1.65, 64, [28, 34, 14]),
      bar('12', 'Wed', 'Wednesday 12', 1.9, 3, 0.95, 52, [8, 22, 31]),
      bar('13', 'Thu', 'Thursday 13', 2.2, 1.15, 0.65, 66, [10, 38, 19]),
      bar('14', 'Fri', 'Friday 14', 1.25, 5, 3.3, 76, [18, 51, 9]),
      bar('15', 'Sat', 'Saturday 15', 2, 2.9, 0.95, 65, [36, 24, 17]),
      bar('16', 'Sun', 'Sunday 16', 2.2, 1.15, 0.65, 57, [14, 27, 25]),
    ],
  },
  month: {
    top: 200,
    bars: [
      bar('Nov', '2024', 'November', 52, 44, 24, 47, [16, 4, 29]),
      bar('Dec', '2024', 'December', 58, 56, 34, 41, [18, 2, 33]),
      bar('Jan', '2025', 'January', 60, 70, 43, 39, [19, 2, 36]),
      bar('Feb', '2025', 'February', 56, 60, 36, 43, [17, 2, 34]),
      bar('Mar', '2025', 'March', 54, 48, 28, 49, [16, 6, 28]),
      bar('Apr', '2025', 'April', 50, 38, 21, 55, [15, 14, 24]),
      bar('May', '2025', 'May', 52, 52, 38, 66, [13, 33, 19]),
    ],
  },
}
type Period = keyof typeof PERIODS
/** What the peak part costs once it is moved to the night. */
const NIGHT_RATE = 0.22
const shifted = (use: Bar['use'], shift: boolean): Bar['use'] => (shift ? [use[0] + use[2] * NIGHT_RATE, use[1], 0] : use)
const sum = (use: number[]) => use.reduce((a, b) => a + b, 0)

/** A smooth line through the temperatures, in a box of 100 by 100. */
function heatLine(bars: Bar[]) {
  const points = bars.map((b, i) => [((i + 0.5) / bars.length) * 100, 100 - ((b.heat - 20) / 70) * 100])
  return points.reduce((d, [x, y], i) => {
    if (!i) return `M0 ${y + 4}L${x} ${y}`
    const [px, py] = points[i - 1]
    const mid = (px + x) / 2
    return `${d}C${mid} ${py} ${mid} ${y} ${x} ${y}`
  }, '') + `L100 ${points.at(-1)![1] - 3}`
}

function Energy({ period, picked, shift, setPeriod, pick, toggle }: { period: Period; picked: number; shift: boolean; setPeriod: (p: Period) => void; pick: (i: number) => void; toggle: () => void }) {
  const { bars, top } = PERIODS[period]
  const now = bars[picked]
  const use = shifted(now.use, shift)
  const saved = sum(bars.map((b) => b.use[2])) * (1 - NIGHT_RATE)
  return (
    <div className="ph-app ph-energy">
      <Header />
      <div className="ph-tabs">
        <span className="on">My Energy Use</span>
        <span>Home Energy Analysis</span>
      </div>
      <div className="ph-row">
        <div className="ph-toggle" role="group" aria-label="Period">
          {(['day', 'month'] as const).map((p) => (
            <button type="button" key={p} aria-pressed={p === period} onClick={() => setPeriod(p)}>
              {p === 'day' ? 'Day' : 'Month'}
            </button>
          ))}
        </div>
        <span className="ph-key">°F Avg. Temperature</span>
      </div>
      <p className="ph-picked">
        <strong>{now.name}</strong>
        <span>
          Total <Num value={sum(use)} as={money} />
        </span>
      </p>
      <div className="ph-parts">
        {(['Peak Time', 'Partial-Peak', 'Off-Peak'] as const).map((name, i) => (
          <div key={name} className={`ph-part p${2 - i}`}>
            {name}
            <strong>
              <Num value={use[2 - i]} as={money} />
            </strong>
          </div>
        ))}
      </div>
      <button type="button" className="ph-shift" role="switch" aria-checked={shift} onClick={toggle}>
        <Icon name="flash" />
        <span>
          <strong>Energy Shifting</strong>
          {shift ? `You save ${money(saved)} ${period === 'day' ? 'this week' : 'over these months'}` : 'Move peak use to off-peak hours'}
        </span>
        <i />
      </button>
      <div className="ph-chart">
        <div className="ph-axis">
          {[1, 0.75, 0.5, 0.25, 0].map((k) => (
            <span key={k}>{top > 100 ? `$${top * k}` : money(top * k)}</span>
          ))}
        </div>
        <div className="ph-plot">
          {bars.map((b, i) => {
            const [off, part, peak] = shifted(b.use, shift).map((n) => (n / top) * 100)
            return (
              <div key={i} className={i === picked ? 'on' : ''} style={{ '--i': i } as CSSProperties}>
                <i className="p2" style={{ bottom: `${off + part}%`, height: `${peak}%` }} />
                <i className="p1" style={{ bottom: `${off}%`, height: `${part}%` }} />
                <i className="p0" style={{ height: `${off}%` }} />
                <span>
                  {b.label}
                  <small>{b.under}</small>
                </span>
              </div>
            )
          })}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={heatLine(bars)} style={{ d: `path("${heatLine(bars)}")` } as CSSProperties} />
          </svg>
          <input type="range" min="0" max="6" step="1" value={picked} aria-label={period === 'day' ? 'Day' : 'Month'} aria-valuetext={`${now.name}, ${money(sum(use))}`} onChange={(event) => pick(+event.currentTarget.value)} />
        </div>
      </div>
    </div>
  )
}

// --- Payment plan: how much, for how long ----------------------------------

const BALANCE = 310
const CHARGES = 347.5
const MONTHS = ['Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct']
const short = (value: number) => (Number.isInteger(value) ? `$${value}` : money(value))

function Plan({ months, done, setMonths, setDone }: { months: number; done: boolean; setMonths: (n: number) => void; setDone: (done: boolean) => void }) {
  const each = BALANCE / months
  return (
    <div className="ph-app ph-plan">
      <Header back />
      <div className="ph-step">
        <svg viewBox="0 0 60 60" aria-hidden="true">
          <circle cx="30" cy="30" r="27" />
          <circle cx="30" cy="30" r="27" pathLength="1" className="on" style={{ strokeDashoffset: done ? 0 : 0.75 }} />
        </svg>
        <span>{done ? '4 of 4' : '1 of 4'}</span>
        <p>
          <strong>{done ? 'Your Plan Is Set' : 'Create Your Plan'}</strong>
          {done ? 'Nothing left to do' : 'Next: Review Your Plan'}
        </p>
      </div>
      {done ? (
        <div className="ph-sheet ph-done">
          <span className="ph-tick">
            <Icon name="check" />
          </span>
          <h4>Thank you!</h4>
          <p>
            We’ll add <strong>{short(each)}</strong> to your bill each month, from November to {['', '', 'December', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October'][months]}. Then you’re all caught up.
          </p>
          <button type="button" className="ph-button" onClick={() => setDone(false)}>
            Change my plan
          </button>
        </div>
      ) : (
        <div className="ph-sheet">
          <div className="ph-card ph-two">
            <p>
              Account Balance <strong>{money(BALANCE)}</strong>
            </p>
            <p>
              Due Date <strong>Nov 6, 2024</strong>
            </p>
          </div>
          <div className="ph-card ph-line">
            <Icon name="plug" /> <span>Current Charges</span> <strong>{money(CHARGES)}</strong>
          </div>
          <b className="ph-sign">+</b>
          <div className="ph-card">
            <h4>
              <Icon name="calendar" /> Monthly Installments
            </h4>
            <p>Use the slider to find a monthly installment that works for you.</p>
            <p className="ph-each">
              {short(each)}/{months} mo
            </p>
            <div className="ph-slide" style={{ '--k': (months - 2) / 10 } as CSSProperties}>
              <i />
              <b />
              <input type="range" min="2" max="12" step="1" value={months} aria-label="Number of months" aria-valuetext={`${months} months, ${short(each)} a month`} onChange={(event) => setMonths(+event.currentTarget.value)} />
            </div>
          </div>
          <b className="ph-sign">=</b>
          <div className="ph-card ph-line">
            <Icon name="receipt" /> <span>Total monthly bill estimate</span>{' '}
            <strong>
              <Num value={CHARGES + each} as={money} />
            </strong>
          </div>
          <button type="button" className="ph-button" onClick={() => setDone(true)}>
            Submit first payment <Icon name="next" />
          </button>
        </div>
      )}
    </div>
  )
}

// --- The three together ----------------------------------------------------

const TASKS = ['Shift your energy use', 'Restore the power', 'Build a payment plan']

export const LivePhones = memo(function LivePhones({ still }: { still: boolean }) {
  const [awake, setAwake] = useState(false)
  const [held, setHeld] = useState(-1)
  const [dark, setDark] = useState(false)

  const [stage, setStage] = useState(0)
  const [period, setPeriod] = useState<Period>('day')
  const [picked, setPicked] = useState(4)
  const [shift, setShift] = useState(false)
  const [months, setMonths] = useState(10)
  const [done, setDone] = useState(false)

  const layer = useRef<HTMLDivElement>(null)
  const power = useRef({ v: 0, stage: 0 })

  /** Shows how far the power has come. Only a new stage redraws the screen. */
  const paint = useCallback((aloud: boolean) => {
    const slot = phones.slots[1]
    const { v } = power.current
    const near = Math.floor(v + 0.03)
    slot?.style.setProperty('--v', v.toFixed(4))
    ;['--a', '--b', '--c'].forEach((name, i) => slot?.style.setProperty(name, Math.min(Math.max(v - i, 0), 1).toFixed(4)))
    slot?.querySelectorAll<HTMLInputElement>('.ph-track input').forEach((input) => {
      if (Math.abs(+input.value - v) > 0.001) input.value = String(v)
    })
    if (near !== power.current.stage) {
      if (aloud && near > power.current.stage) play('step', near === 3 ? 5 : near)
      power.current.stage = near
      setStage(near)
    }
  }, [])
  const flow = useCallback(
    (v: number, seconds: number, aloud = true) => {
      gsap.killTweensOf(power.current)
      gsap.to(power.current, { v, duration: still ? 0 : seconds, ease: 'power2.inOut', onUpdate: () => paint(aloud), onComplete: () => paint(aloud) })
    },
    [paint, still],
  )

  const drop = useCallback(() => {
    if (phones.held < 0) return
    const slot = phones.slots[phones.held]
    const focused = slot?.contains(document.activeElement)
    phones.held = -1
    phones.chosen = null
    setHeld(-1)
    delete document.documentElement.dataset.phone
    if (focused) requestAnimationFrame(() => slot?.querySelector<HTMLElement>('.ph-pick')?.focus({ preventScroll: true }))
  }, [])

  const take = useCallback(
    (index: number) => {
      const before = phones.held
      if (before < 0) setDark(phones.night[index] > 0.5)
      // Going from one to the next keeps the visitor's choice of light or dark.
      phones.held = index
      setHeld(index)
      document.documentElement.dataset.phone = PHONES[index].id
      play('open')
      if (index === 1) flow(0, 0.5, false)
      requestAnimationFrame(() => phones.slots[index]?.querySelector<HTMLElement>('.ph-close')?.focus({ preventScroll: true }))
    },
    [flow],
  )

  useEffect(() => {
    phones.onAwake = setAwake
    phones.drop = drop
    setAwake(phones.awake)
    return () => {
      phones.held = -1
      phones.awake = false
      delete document.documentElement.dataset.phone
    }
  }, [drop])

  // Drawing these screens for the first time takes the browser a moment. It does that now,
  // while the opening is still dark, so the ride doesn't stutter when they appear.
  const [warm, setWarm] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setWarm(false), 2600)
    return () => clearTimeout(timer)
  }, [])

  // Escape, or a click next to the phone, puts it down.
  useEffect(() => {
    if (held < 0) return
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && drop()
    const onDown = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('.ph-slot, .top')) drop()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [held, drop])

  // Until one is picked up, the phones show by themselves what they can do.
  useEffect(() => {
    if (!awake || still || held >= 0) return
    let beat = 0
    const show = () => {
      beat++
      setPicked((i) => (i + 1) % 7)
      if (beat % 5 === 0) setShift((on) => !on)
      setMonths(7 + Math.round(5 * Math.sin(beat * 0.8)))
      if (beat % 5 === 1) flow(3, 4.4, false)
      if (beat % 5 === 0) flow(0, 0.6, false)
    }
    const timer = setInterval(show, 1500)
    return () => clearInterval(timer)
  }, [awake, still, held, flow])
  useEffect(() => {
    if (held < 0) return
    setDone(false)
    if (held === 0) setShift(false)
    if (held === 2) setMonths(10)
  }, [held])

  const pull = (v: number) => {
    gsap.killTweensOf(power.current)
    power.current.v = v
    paint(true)
  }
  const pick = (i: number) => {
    if (i !== picked) play('tick')
    setPicked(i)
  }
  const now = PERIODS[period].bars[picked]

  const screens = [
    <Energy period={period} picked={picked} shift={shift} setPeriod={setPeriod} pick={pick} toggle={() => setShift(!shift)} />,
    <Outage
      stage={stage}
      held={held === 1}
      onPull={pull}
      onLet={() => power.current.v < 2.97 && flow(Math.floor(power.current.v + 0.03), 0.5)}
      onStep={(by) => flow(gsap.utils.clamp(0, 3, power.current.stage + by), 0.7)}
      report={() => stage > 0 && flow(0, 0.7)}
      restore={() => stage < 3 && flow(3, 2)}
    />,
    <Plan
      months={months}
      done={done}
      setMonths={(n) => {
        play('tick')
        setMonths(n)
      }}
      setDone={(yes) => {
        setDone(yes)
        if (yes) play('open')
      }}
    />,
  ]

  /** What floats next to the phone in the hand. */
  const around = [
    <>
      {([['Cooling', 'cooling'], ['Clothes Dryer', 'dryer'], ['Water Heating', 'water']] as const).map(([name, icon], i) => (
        <div key={name} className="ph-chip" style={{ '--n': i } as CSSProperties}>
          <strong>
            <Num value={now.share[[1, 0, 2][i]]} as={(n) => `${Math.round(n)}%`} />
          </strong>
          <Icon name={icon} />
          {name}
        </div>
      ))}
      <div key={String(shift)} className="ph-leap" aria-hidden="true">
        {shift && PERIODS[period].bars.map((b, i) => <i key={i} style={{ '--i': i, height: (b.use[2] / PERIODS[period].top) * 270, bottom: ((b.use[0] + b.use[1]) / PERIODS[period].top) * 270 } as CSSProperties} />)}
      </div>
    </>,
    <>
      {[
        ['Customers with Power', 99.93 + (24 - STAGES[stage].affected) * 0.0025, (n: number) => `${n.toFixed(2)}%`],
        ['Customers Affected', STAGES[stage].affected, (n: number) => String(Math.round(n))],
        ['Active Outages', stage === 3 ? 13 : 14, (n: number) => String(Math.round(n))],
      ].map(([name, value, as], i) => (
        <div key={name as string} className="ph-chip" style={{ '--n': i } as CSSProperties}>
          <strong>
            <Num value={value as number} as={as as (n: number) => string} />
          </strong>
          {name as string}
        </div>
      ))}
      {stage === 3 && (
        <div className="ph-burst" aria-hidden="true">
          {Array.from({ length: 26 }, (_, i) => (
            <i key={i} style={{ '--turn': `${i * 137.5}deg`, '--far': `${230 + ((i * 53) % 190)}px`, animationDelay: `${(i % 6) * 0.03}s` } as CSSProperties} />
          ))}
        </div>
      )}
    </>,
    <>
      {MONTHS.slice(0, months).map((name, i) => (
        <div key={name} className="ph-coupon" style={{ '--n': i, '--row': Math.floor(i / 2), '--col': i % 2 } as CSSProperties}>
          {name}
          <strong>{short(BALANCE / months)}</strong>
          {done && i === 0 && <Icon name="check" />}
        </div>
      ))}
    </>,
  ]

  return (
    <div ref={layer} className={awake ? 'phones' : warm ? 'phones warm' : 'phones asleep'}>
      {PHONES.map(({ id, name }, i) => {
        const mine = held === i
        return (
          <div key={id} ref={(slot) => void (phones.slots[i] = slot)} className={mine ? 'ph-slot held' : 'ph-slot'} role="group" aria-label={`PGE app: ${name}`}>
            {mine && (
              <div className="ph-tools">
                <button type="button" className="ph-close" aria-label="Put the phone down" onClick={drop}>
                  <Icon name="close" />
                </button>
                <button
                  type="button"
                  aria-label={dark ? 'Light mode' : 'Dark mode'}
                  onClick={() => {
                    phones.chosen = dark ? 0 : 1
                    setDark(!dark)
                  }}
                >
                  <Icon name={dark ? 'sun' : 'moon'} />
                </button>
              </div>
            )}
            <div className="ph-glass">
              {(['day', 'night'] as const).map((theme) => (
                <div key={theme} className={`ph-screen ${theme}`} inert={!mine || dark !== (theme === 'night')}>
                  {screens[i]}
                  <Nav here={i} go={take} />
                </div>
              ))}
              <i className="ph-edge" />
            </div>
            {!mine && (
              <button type="button" className="ph-pick" aria-label={`Pick up this phone: ${TASKS[i]}`} onClick={() => take(i)}>
                <span>{TASKS[i]}</span>
              </button>
            )}
            {mine && <div className="ph-around">{around[i]}</div>}
          </div>
        )
      })}
    </div>
  )
})
