import { memo, useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as Point, type ReactNode } from 'react'
import gsap from 'gsap'
import { PHONES, phones } from './phones'
import { play } from './sound'

// The PGE app on the three phones. Every screen is Alican's own design, exported from Figma:
// the pictures in public/pge are those exports, cut into the part that scrolls, the fixed
// header and the fixed menu. What a visitor can change is drawn on top from the same export
// (pge-parts.json): the chart, the outage line, the payment slider and their lettering.

type Parts = typeof import('./pge-parts.json')

const file = (name: string) => `${import.meta.env.BASE_URL}pge/${name}.webp`

const ICONS: Record<string, ReactNode> = {
  flash: <path d="M14 2.500 5.500 13.500H11L9.500 21.500 18.500 10H13z" />,
  close: <path d="M5 5l14 14M19 5 5 19" />,
  sun: <path d="M12 7.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9M12 1.500v2.500M12 20v2.500M1.500 12H4M20 12h2.500M4.600 4.600l1.800 1.800M17.600 17.600l1.800 1.800M19.400 4.600l-1.800 1.800M6.400 17.600l-1.800 1.800" />,
  moon: <path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z" />,
}

function Icon({ name }: { name: string }) {
  return (
    <svg className="ph-icon" viewBox="0 0 24 24" aria-hidden="true">
      {ICONS[name]}
    </svg>
  )
}

/** Shapes from the design, as they were exported. */
const Shapes = memo(function Shapes({ html, ...rest }: { html: string; className?: string; style?: CSSProperties }) {
  return <g {...rest} dangerouslySetInnerHTML={{ __html: html }} />
})

/** An unseen button over something that is already drawn. */
function Spot({ box: [left, top, width, height], label, onClick, ...rest }: { box: number[]; label: string; onClick: () => void; 'aria-pressed'?: boolean }) {
  return <button type="button" className="ph-spot" style={{ left, top, width, height }} aria-label={label} onClick={onClick} {...rest} />
}

type Go = (phone: number, night: 0 | 1) => void

/** The app's own menu. "Programs" has no screen here, so it does nothing. */
function Menu({ image, here, go }: { image: string; here: string; go: Go }) {
  const items = [['Home', 0, 0, 1], ['Current bill', 88, 2, 1], ['Energy use', 176, 0, 0], ['Outages', 352, 1, 0]] as const
  return (
    <div className="ph-menu" role="group" aria-label="App menu">
      <img src={file(image)} alt="" />
      {items.map(([name, left, phone, night]) => name !== here && <Spot key={name} box={[left, 0, 88, 91]} label={name} onClick={() => go(phone, night)} />)}
    </div>
  )
}

/** One screen: a long page that scrolls under its header. */
function Screen({ name, height, top, children, menu, night }: { name: string; height: number; top: [string, number]; children: ReactNode; menu?: ReactNode; night?: boolean }) {
  const grip = useRef<{ y: number; from: number; id: number; far: boolean } | null>(null)
  // A mouse can also drag the page, as a finger would.
  const onDown = (event: Point<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button || event.target instanceof HTMLInputElement) return
    grip.current = { y: event.clientY, from: event.currentTarget.scrollTop, id: event.pointerId, far: false }
  }
  const onMove = (event: Point<HTMLDivElement>) => {
    const g = grip.current
    if (!g) return
    if (!event.buttons) return void (grip.current = null)
    const by = event.clientY - g.y
    if (!g.far && Math.abs(by) < 6) return
    if (!g.far) event.currentTarget.setPointerCapture(g.id)
    g.far = true
    event.currentTarget.scrollTop = g.from - (by * 956) / event.currentTarget.getBoundingClientRect().height
  }
  return (
    <div className={top[0] === 'outage-top' ? 'ph-app ph-lit' : 'ph-app'}>
      <div className="ph-scroll" tabIndex={-1} role="region" aria-label={name} onScroll={(event) => event.currentTarget.parentElement!.classList.toggle('ph-moved', event.currentTarget.scrollTop > 6)} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => (grip.current = null)}>
        <div className="ph-page" style={{ height }}>
          {children}
        </div>
      </div>
      <img className={top[0] === 'home-top' ? 'ph-top clear' : night ? 'ph-top blur' : 'ph-top'} src={file(top[0])} height={top[1]} alt="" />
      {menu}
    </div>
  )
}

/** How tall each slice of a long page is. Small slices reach the screen without a pause. */
const SLICE = 500

const Page = ({ src, height, alt = '', on = true }: { src: string; height: number; alt?: string; on?: boolean }) => (
  <div className={on ? 'ph-body' : 'ph-body off'} role="img" aria-label={alt} aria-hidden={!on}>
    {Array.from({ length: Math.ceil(height / SLICE) }, (_, i) => (
      <img key={i} src={file(`${src}.${i}`)} width="440" height={Math.min(SLICE, height - i * SLICE)} alt="" draggable={false} />
    ))}
  </div>
)

// --- Outages: bring the power back to the house ----------------------------

const STAGES = ['Transformer and distribution line out', 'Crew onsite', 'Has your power been restored?', 'Power restored']
/** Up to where the line is green, at each stage. */
const GREEN = [165, 270, 375, 440]

function Outage({ parts, stage, held, night, onPull, onLet, onStep, report, restore, go }: { parts: Parts; stage: number; held: boolean; night: boolean; onPull: (v: number) => void; onLet: () => void; onStep: (by: number) => void; report: () => void; restore: () => void; go: Go }) {
  const { red, green, redNight, greenNight, wires, h } = parts.outage
  const pages = night ? ['outage-night-0', 'outage-night-3'] : ['outage-0', 'outage-1', 'outage-2', 'outage-3']
  const page = night ? pages[stage === 3 ? 1 : 0] : pages[stage]
  // "My power is on" and "Report an outage", where this screen has them.
  const cards = night ? (stage === 3 ? 989 : 1477) : [1521, 1001, 1153, 989][stage]
  const first = stage === 3 || (stage === 2 && !night)
  const [bad, good] = night ? [redNight, greenNight] : [red, green]
  const y = night ? 316 : 317
  return (
    <Screen name="Outages" height={h[page as keyof typeof h]} top={[night ? 'outage-night-top' : 'outage-top', 120]} night={night} menu={!night && <Menu image={stage === 3 ? 'outage-bar' : 'outage-bar-out'} here="Outages" go={go} />}>
      {pages.map((src) => (
        <Page key={src} src={src} height={h[src as keyof typeof h]} on={src === page} alt="The outage screen of the PGE app" />
      ))}
      <svg className="ph-over" viewBox="0 0 440 400" width="440" height="400" aria-hidden="true">
        <g className="ph-current">
          {wires.map((d, i) => (
            <path key={i} pathLength="1" d={d} style={{ '--part': `var(--${'abc'[i]})`, '--way': i === 0 ? -1 : 1 } as CSSProperties} />
          ))}
        </g>
        <rect y={y} width="440" height="4" fill="#CC0000" />
        <rect className="ph-green" y={y} width="440" height="4" fill="#14785A" style={{ transform: `scaleX(${GREEN[stage] / 440})` }} />
        <Shapes html={good[0]} />
        {bad.map((html, i) => (
          <Shapes key={i} html={i < stage ? good[i + 1] : html} />
        ))}
      </svg>
      {held && stage < 3 && (
        <span className="ph-pull" style={{ top: y + 2 }}>
          <Icon name="flash" />
        </span>
      )}
      <input
        className="ph-line"
        type="range"
        min="0"
        max="3"
        step="any"
        defaultValue="0"
        aria-label="Pull the power along the line to the house"
        aria-valuetext={STAGES[stage]}
        onInput={(event) => onPull(+event.currentTarget.value)}
        onPointerUp={onLet}
        onPointerCancel={onLet}
        onKeyDown={(event) => {
          const by = { ArrowRight: 1, ArrowUp: 1, End: 3, ArrowLeft: -1, ArrowDown: -1, Home: -3 }[event.key]
          if (!by) return
          event.preventDefault()
          event.stopPropagation()
          onStep(by)
        }}
      />
      {!first && <Spot box={[19, cards, 167, 225]} label="My power is on" onClick={restore} />}
      <Spot box={[first ? 19 : 194, cards, 167, 225]} label="Report an outage" onClick={report} />
    </Screen>
  )
}

// --- Energy use: every day and month ---------------------------------------

type Period = 'day' | 'month'
const NAMES = {
  day: ['Monday 16', 'Tuesday 17', 'Wednesday 18', 'Thursday 19', 'Friday 20', 'Saturday 21', 'Sunday 22'],
  month: ['December 2024', 'January 2025', 'February 2025', 'March 2025', 'April 2025', 'May 2025'],
}

const Chart = memo(function Chart({ html, picked, height }: { html: string; picked: number; height: number }) {
  const svg = useRef<SVGSVGElement>(null)
  useEffect(() => {
    svg.current?.querySelectorAll('.col').forEach((col, i) => col.classList.toggle('picked', i === picked))
    svg.current?.querySelectorAll('.title').forEach((title, i) => title.classList.toggle('picked', i === picked))
  }, [picked, html])
  return <svg ref={svg} className="ph-over" viewBox={`0 0 440 ${height}`} width="440" height={height} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />
})

function Energy({ parts, period, picked, setPeriod, pick, go }: { parts: Parts; period: Period; picked: number; setPeriod: (p: Period) => void; pick: (i: number) => void; go: Go }) {
  const { h, svg, x } = parts.energy[period]
  const [left, right] = [x[0][0], x[x.length - 1][0] + x[x.length - 1][1]]
  return (
    <Screen name="Energy use" height={h} top={['energy-top', 182]} menu={<Menu image="energy-bar" here="Energy use" go={go} />}>
      <Page src="energy-day" height={parts.energy.day.h} on={period === 'day'} alt="The energy use screen of the PGE app, by day" />
      <Page src="energy-month" height={parts.energy.month.h} on={period === 'month'} alt="The energy use screen of the PGE app, by month" />
      <Chart html={svg} picked={picked} height={h} />
      <Spot box={[30, 608, 95, 45]} label="Day" aria-pressed={period === 'day'} onClick={() => setPeriod('day')} />
      <Spot box={[125, 608, 95, 45]} label="Month" aria-pressed={period === 'month'} onClick={() => setPeriod('month')} />
      <input
        className="ph-bars"
        type="range"
        min="0"
        max={x.length - 1}
        step="1"
        value={picked}
        style={{ left, width: right - left, '--thumb': `${(right - left) / x.length}px` } as CSSProperties}
        aria-label={period === 'day' ? 'Day' : 'Month'}
        aria-valuetext={NAMES[period][picked]}
        onChange={(event) => pick(+event.currentTarget.value)}
      />
    </Screen>
  )
}

// --- Payment plan: how much, for how long ----------------------------------

const BALANCE = 310
const MONTHS = ['Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct']
/** The slider goes from 3 to 12 months. At 10 the thumb is where it is in the design. */
const [FEWEST, MOST] = [3, 12]
const thumbAt = (months: number) => 316 + (months - 10) * 36
const short = (value: number) => (Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`)

function Plan({ parts, months, setMonths, go }: { parts: Parts; months: number; setMonths: (n: number) => void; go: Go }) {
  const { h, each, total } = parts.plan
  const x = thumbAt(months)
  return (
    <Screen name="Payment plan" height={h} top={['plan-top', 121]} menu={<Spot box={[20, 60, 90, 42]} label="Back to the current bill" onClick={() => go(2, 1)} />}>
      <Page src="plan" height={h} alt="Create a payment plan, a screen of the PGE app" />
      <svg className="ph-over" viewBox={`0 0 440 ${h}`} width="440" height={h} aria-hidden="true">
        <path d={`M45 1097H${x}V1107H45A5 5 0 0 1 45 1097`} fill="#217C96" />
        <circle cx={x} cy="1102" r="12" fill="#217C96" />
        <Shapes html={each[months - 2]} />
        <Shapes html={total[months - 2]} />
      </svg>
      <input
        className="ph-months"
        type="range"
        min={FEWEST}
        max={MOST}
        step="1"
        value={months}
        style={{ left: thumbAt(FEWEST) - 22, width: thumbAt(MOST) - thumbAt(FEWEST) + 44 }}
        aria-label="Number of months"
        aria-valuetext={`${months} months, ${short(BALANCE / months)} a month`}
        onChange={(event) => setMonths(+event.currentTarget.value)}
      />
      <Spot box={[150, 1575, 140, 50]} label="Cancel" onClick={() => go(2, 1)} />
    </Screen>
  )
}

// --- The dark screens ------------------------------------------------------

function Home({ parts, go }: { parts: Parts; go: Go }) {
  return (
    <Screen name="Home" height={parts.home.h} top={['home-top', 160]} night>
      <Page src="home" height={parts.home.h} alt="The home screen of the PGE app, in dark mode" />
      <Spot box={[0, 206, 440, 293]} label="Current bill" onClick={() => go(2, 1)} />
      <Spot box={[0, 520, 440, 320]} label="Energy use" onClick={() => go(0, 0)} />
    </Screen>
  )
}

function Bill({ parts, go }: { parts: Parts; go: Go }) {
  return (
    <Screen name="Current bill" height={parts.bill.h} top={['bill-top', 182]} night>
      <Page src="bill" height={parts.bill.h} alt="The current bill in the PGE app, in dark mode" />
      <Spot box={[0, 628, 440, 148]} label="Need more time to pay? Create a payment plan" onClick={() => go(2, 0)} />
    </Screen>
  )
}

// --- The three together ----------------------------------------------------

const TASKS = ['Explore your energy use', 'Restore the power', 'Build a payment plan']
/** Where a page rests while it shows what it can do, so the chart or the slider is in view. */
const REST = [420, 0, 640]

export const LivePhones = memo(function LivePhones({ still }: { still: boolean }) {
  const [awake, setAwake] = useState(false)
  const [held, setHeld] = useState(-1)
  const [dark, setDark] = useState(false)

  const [stage, setStage] = useState(0)
  const [period, setPeriod] = useState<Period>('day')
  const [picks, setPicks] = useState({ day: 0, month: 5 })
  const [months, setMonths] = useState(10)
  const [parts, setParts] = useState<Parts | null>(null)
  useEffect(() => void import('./pge-parts.json').then((all) => setParts((all.default ?? all) as Parts)), [])

  const layer = useRef<HTMLDivElement>(null)
  const power = useRef({ v: 0, stage: 0 })

  /** Shows how far the power has come. Only a new stage redraws the screen. */
  const paint = useCallback((aloud: boolean) => {
    const slot = phones.slots[1]
    const { v } = power.current
    const near = Math.floor(v + 0.03)
    slot?.style.setProperty('--v', v.toFixed(4))
    ;['--a', '--b', '--c'].forEach((name, i) => slot?.style.setProperty(name, Math.min(Math.max(v - i, 0), 1).toFixed(4)))
    slot?.querySelectorAll<HTMLInputElement>('.ph-line').forEach((input) => {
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
    (index: number, night?: 0 | 1) => {
      // Energy use and the payment plan are light screens; the outages come in both.
      const mode = night ?? (index === 1 && phones.night[1] > 0.5 ? 1 : 0)
      phones.chosen = mode
      setDark(mode === 1)
      if (phones.held === index) return play('open')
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
      if (beat === 1) {
        for (const i of [0, 2]) gsap.to(phones.slots[i]?.querySelector('.day .ph-scroll') ?? {}, { scrollTop: REST[i], duration: 1.4, ease: 'power2.inOut' })
        return
      }
      setPicks((now) => ({ ...now, day: (now.day + 1) % 7 }))
      setMonths(8 + Math.round(4 * Math.sin(beat * 0.8)))
      if (beat % 5 === 1) flow(3, 4.4, false)
      if (beat % 5 === 0) flow(0, 0.6, false)
    }
    const timer = setInterval(show, 1500)
    return () => clearInterval(timer)
  }, [awake, still, held, flow])
  useEffect(() => {
    if (held < 0) return
    if (held === 2) setMonths(10)
    // The page that does something is in view, unless the visitor has moved it.
    const page = phones.slots[held]?.querySelector('.day .ph-scroll')
    if (page && REST[held] && !page.scrollTop) gsap.to(page, { scrollTop: REST[held], duration: still ? 0 : 1.2, delay: still ? 0 : 0.5, ease: 'power2.inOut' })
  }, [held, still])

  const pull = (v: number) => {
    gsap.killTweensOf(power.current)
    power.current.v = v
    paint(true)
  }
  const pick = (i: number) => {
    if (i !== picks[period]) play('tick')
    setPicks((now) => ({ ...now, [period]: i }))
  }

  const outage = (night: boolean) => (
    <Outage
      parts={parts!}
      stage={stage}
      held={held === 1}
      night={night}
      onPull={pull}
      onLet={() => power.current.v < 2.97 && flow(Math.floor(power.current.v + 0.03), 0.5)}
      onStep={(by) => flow(gsap.utils.clamp(0, 3, power.current.stage + by), 0.7)}
      report={() => stage > 0 && flow(0, 0.7)}
      restore={() => stage < 3 && flow(3, 2)}
      go={take}
    />
  )
  const slide = (n: number) => {
    play('tick')
    setMonths(n)
  }
  const screens = parts && [
    [<Energy parts={parts} period={period} picked={picks[period]} setPeriod={setPeriod} pick={pick} go={take} />, <Home parts={parts} go={take} />],
    [outage(false), outage(true)],
    [<Plan parts={parts} months={months} setMonths={slide} go={take} />, <Bill parts={parts} go={take} />],
  ]

  /** What floats next to the phone in the hand: cards from the same screens. */
  const card = (name: string, n: number, alt: string) => <img key={name} className="ph-chip" src={file(name)} alt={alt} style={{ '--n': n } as CSSProperties} />
  const around = [
    ['Clothes Dryer', 'Cooling', 'Water Heater'].map((name, i) => card(`chip-energy-${i}`, i, name)),
    <>
      {['99.93% of customers with power', '24 customers affected', '14 active outages', '2 planned outages'].map((name, i) => card(`chip-outage-${i}`, i, name))}
      {stage === 3 && (
        <div className="ph-burst" aria-hidden="true">
          {Array.from({ length: 26 }, (_, i) => (
            <i key={i} style={{ '--turn': `${i * 137.5}deg`, '--far': `${230 + ((i * 53) % 190)}px`, animationDelay: `${(i % 6) * 0.03}s` } as CSSProperties} />
          ))}
        </div>
      )}
    </>,
    !dark &&
      MONTHS.slice(0, months).map((name, i) => (
        <div key={name} className="ph-coupon" style={{ '--n': i, '--row': Math.floor(i / 2), '--col': i % 2 } as CSSProperties}>
          {name}
          <strong>{short(BALANCE / months)}</strong>
        </div>
      )),
  ]

  return (
    <div ref={layer} className={awake ? 'phones' : warm ? 'phones warm' : 'phones asleep'}>
      {PHONES.map(({ id, name }, i) => {
        const mine = held === i
        return (
          <div key={id} ref={(slot) => void (phones.slots[i] = slot)} className={mine ? 'ph-slot held' : 'ph-slot'} data-stage={i === 1 ? stage : undefined} role="group" aria-label={`PGE app: ${name}`}>
            {mine && (
              <div className="ph-tools">
                <button type="button" className="ph-close" aria-label="Put the phone down" onClick={drop}>
                  <Icon name="close" />
                </button>
                <button
                  type="button"
                  aria-label={dark ? ['Energy use, in light mode', 'Light mode', 'Payment plan, in light mode'][i] : ['Home, in dark mode', 'Dark mode', 'Current bill, in dark mode'][i]}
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
                  {screens?.[i][theme === 'night' ? 1 : 0]}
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
