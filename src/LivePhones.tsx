import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as Point, type ReactNode, type UIEvent } from 'react'
import gsap from 'gsap'
import { PHONES, phones } from './phones'
import { play } from './sound'

// The PGE app on the three phones. Every screen is Alican's own design, exported from Figma:
// the pictures in public/pge are those exports, cut into the part that scrolls, the fixed
// header and the fixed menu. What a visitor can change is drawn on top from the same export
// (pge-parts.json): the chart, the outage line, the payment slider and their lettering.
// Every screen comes in light and dark. Dark is the same screen with the values from the
// colour guideline of the app; its pictures end in -n.

type Parts = typeof import('./pge-parts.json')

const file = (name: string, night = false) => `${import.meta.env.BASE_URL}pge/${name}${night ? '-n' : ''}.webp`

/** The drawn parts in dark mode, after the same guideline. */
const DARK: Record<string, string> = { '#00050A': 'white', '#804E99': '#9F5FBF', '#F26B1D': '#BF5517', '#737373': '#949494' }
const dim = (html: string) => html.replace(/#(00050A|804E99|F26B1D|737373)/g, (colour) => DARK[colour])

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

/** To a phone, and there to its own screen (0) or the one behind it (1): Home or Current bill. */
type Go = (phone: number, view: 0 | 1) => void

/** The app's own menu. "Programs" has no screen here, so it does nothing. */
function Menu({ image, here, night, go }: { image: string; here: string; night: boolean; go: Go }) {
  const items = [['Home', 0, 0, 1], ['Current bill', 88, 2, 1], ['Energy use', 176, 0, 0], ['Outages', 352, 1, 0]] as const
  return (
    <div className="ph-menu" role="group" aria-label="App menu">
      <img src={file(image, night)} alt="" />
      {items.map(([name, left, phone, view]) => name !== here && <Spot key={name} box={[left, 0, 88, 91]} label={name} onClick={() => go(phone, view)} />)}
    </div>
  )
}

/** One screen: a long page that scrolls under its header. */
function Screen({ name, height, top, children, menu, night }: { name: string; height: number; top: [string, number]; children: ReactNode; menu?: ReactNode; night: boolean }) {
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
  // The same screen in the other mode keeps the same place.
  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const page = event.currentTarget
    page.parentElement!.classList.toggle('ph-moved', page.scrollTop > 6)
    if (Math.abs(page.scrollTop - +(page.dataset.led ?? -9)) < 1.5) return
    delete page.dataset.led
    page.closest('.ph-slot')?.querySelectorAll<HTMLElement>('.ph-scroll').forEach((other) => {
      if (other === page) return
      other.dataset.led = String(page.scrollTop)
      other.scrollTop = page.scrollTop
    })
  }
  return (
    <div className={top[0] === 'outage-top' ? 'ph-app ph-lit' : 'ph-app'}>
      <div className="ph-scroll" tabIndex={-1} role="region" aria-label={name} onScroll={onScroll} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => (grip.current = null)}>
        <div className="ph-page" style={{ height }}>
          {children}
        </div>
      </div>
      <img className={top[0] === 'home-top' ? 'ph-top clear' : night ? 'ph-top blur' : 'ph-top'} src={file(top[0], night)} height={top[1]} alt="" />
      {menu}
    </div>
  )
}

/** How tall each slice of a long page is. Small slices reach the screen without a pause. */
const SLICE = 500

/** A section that opens: where it starts, where its page is cut, and the strip that comes in there. */
type Fold = { name: string; top: number; at: number; h: number; image: string; says: string }
type Folds = { list: Fold[]; open: boolean[]; toggle: (i: number) => void }

/** How far everything below the open sections has moved down. */
const moved = ({ list, open }: Folds, upTo = list.length) => list.slice(0, upTo).reduce((sum, fold, i) => sum + (open[i] ? fold.h : 0), 0)

/** A long page, in slices. Sections that open cut it into parts, and push what is below them down. */
function Page({ src, height, night, alt = '', on = true, folds }: { src: string; height: number; night: boolean; alt?: string; on?: boolean; folds?: Folds }) {
  const list = folds?.list ?? []
  const onFold = (i: number, button: HTMLElement) => {
    folds!.toggle(i)
    const page = button.closest('.ph-scroll')
    if (folds!.open[i] || !page) return
    // What opens under the menu comes into view.
    const end = list[i].at + moved(folds!, i) + list[i].h + 120 - 956
    if (end > page.scrollTop) requestAnimationFrame(() => gsap.to(page, { scrollTop: end, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.45, ease: 'power2.out' }))
  }
  return (
    <div className={on ? 'ph-body' : 'ph-body off'} aria-hidden={!on}>
      {[...list, null].map((fold, i) => {
        const from = list[i - 1]?.at ?? 0
        const to = fold?.at ?? height
        const first = Math.floor(from / SLICE)
        const open = !!folds?.open[i]
        return (
          <Fragment key={i}>
            <div className="ph-part" style={{ height: to - from }}>
              <div role="img" aria-label={i ? undefined : alt} aria-hidden={i > 0} style={{ marginTop: first * SLICE - from }}>
                {Array.from({ length: Math.ceil(to / SLICE) - first }, (_, n) => (
                  <img key={n} src={file(`${src}${night ? '-n' : ''}.${first + n}`)} width="440" height={Math.min(SLICE, height - (first + n) * SLICE)} alt="" draggable={false} />
                ))}
              </div>
              {fold && (
                <button type="button" className="ph-spot ph-fold" style={{ top: fold.top - from, height: fold.at - fold.top }} aria-label={fold.name} aria-expanded={open} onClick={(event) => onFold(i, event.currentTarget)}>
                  <svg viewBox="-10 -10 20 20" width="20" height="20" fill="none" stroke={night ? 'white' : '#00050A'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M8 -4L0 4L-8 -4" />
                  </svg>
                </button>
              )}
            </div>
            {fold && (
              <div className="ph-more" style={{ height: open ? fold.h : 0 }} aria-hidden={!open}>
                <img src={file(fold.image, night)} width="440" height={fold.h} alt={fold.says} draggable={false} />
              </div>
            )}
          </Fragment>
        )
      })}
    </div>
  )
}

/** What lies over a page below its sections moves with it. */
const Below = ({ by, children }: { by: number; children: ReactNode }) => (
  <div className="ph-below" style={{ transform: `translateY(${by}px)` }}>
    {children}
  </div>
)

type Card = { image: string; label: string; onClick?: () => void }

/** Cards that slide sideways: with a finger, by dragging, or with the arrow keys. */
function Cards({ cards, top, night }: { cards: Card[]; top: number; night: boolean }) {
  const row = useRef<HTMLDivElement>(null)
  const grip = useRef<{ x: number; y: number; from: number; far: boolean } | null>(null)
  useEffect(() => void (row.current!.scrollLeft = 0), [cards.length])
  const onMove = (event: Point<HTMLDivElement>) => {
    const g = grip.current
    const el = event.currentTarget
    if (!g || !event.buttons) return
    const by = event.clientX - g.x
    if (!g.far) {
      if (Math.abs(by) < 6 || Math.abs(by) < Math.abs(event.clientY - g.y)) return
      g.far = true
      el.setPointerCapture(event.pointerId)
      el.classList.add('dragging')
    }
    // Sideways is for the cards, so the page stays where it is.
    event.stopPropagation()
    el.scrollLeft = g.from - (by * 440) / el.getBoundingClientRect().width
  }
  const onUp = (event: Point<HTMLDivElement>) => {
    const el = event.currentTarget
    if (grip.current?.far) {
      const to = Math.min(Math.round(el.scrollLeft / 175) * 175, el.scrollWidth - el.clientWidth)
      gsap.to(el, { scrollLeft: to, duration: 0.35, ease: 'power2.out', onComplete: () => el.classList.remove('dragging') })
    }
    grip.current = null
  }
  // The same cards in the other mode keep the same place.
  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const { scrollLeft } = event.currentTarget
    event.currentTarget.closest('.ph-slot')?.querySelectorAll<HTMLElement>('.ph-cards').forEach((other) => {
      if (other !== event.currentTarget && other.closest('[inert]')) other.scrollLeft = scrollLeft
    })
  }
  return (
    <div
      ref={row}
      className="ph-cards"
      style={{ top: top - 1 }}
      role="group"
      aria-label="More about outages"
      tabIndex={0}
      onPointerDown={(event) => event.pointerType === 'mouse' && !event.button && (grip.current = { x: event.clientX, y: event.clientY, from: event.currentTarget.scrollLeft, far: false })}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onKeyDown={(event) => {
        const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
        if (!by) return
        event.preventDefault()
        event.stopPropagation()
        event.currentTarget.scrollBy({ left: by * 175, behavior: 'smooth' })
      }}
      onScroll={onScroll}
    >
      {cards.map(({ image, label, onClick }) => {
        const picture = <img src={file(image, night)} width="169" height="227" alt={onClick ? '' : label} draggable={false} />
        return onClick ? (
          <button key={image} type="button" aria-label={label} onClick={onClick}>
            {picture}
          </button>
        ) : (
          <div key={image}>{picture}</div>
        )
      })}
    </div>
  )
}

// --- Outages: bring the power back to the house ----------------------------

const details = (customers: number) => `Customers affected: ${customers}. Outage identified: Thursday 13, 12:56 p.m. Cause of outage: downed power line. Our crews are actively working to restore your power.`
const HOUSE = { name: 'Outage at 0163530000 (Primary)', h: 179, image: 'open-0', says: details(10) }
/** The sections that open, at each stage. */
const OUTAGES: Fold[][] = [
  [
    { ...HOUSE, top: 552, at: 756 },
    { name: 'Transformer', top: 785, at: 930, h: 179, image: 'open-1', says: details(55) },
    { name: 'Distribution line', top: 959, at: 1104, h: 179, image: 'open-2', says: details(55) },
  ],
  [{ ...HOUSE, top: 379, at: 584 }],
  [{ ...HOUSE, top: 379, at: 584 }],
  [],
]
const CHARGES: Fold[] = [{ name: 'Current charges, $168.29', top: 680, at: 760, h: 156, image: 'open-plan', says: 'How is this calculated? Current charges are based on your last bill and will change based on how much energy you use.' }]

const STAGES = ['Transformer and distribution line out', 'Crew onsite', 'Has your power been restored?', 'Power restored']
/** Up to where the line is green, at each stage. */
const GREEN = [165, 270, 375, 440]

function Outage({ parts, stage, held, night, open, toggle, onPull, onLet, onStep, report, restore, go }: { parts: Parts; stage: number; held: boolean; night: boolean; open: boolean[]; toggle: (i: number) => void; onPull: (v: number) => void; onLet: () => void; onStep: (by: number) => void; report: () => void; restore: () => void; go: Go }) {
  const { red, green, wires, h } = parts.outage
  const pages = ['outage-0', 'outage-1', 'outage-2', 'outage-3']
  const page = pages[stage]
  // Where the cards are on each screen. The last two start with "Report an outage".
  const cards = [1521, 1001, 1153, 989][stage]
  const list: Card[] = [
    { image: 'card-power', label: 'My power is on', onClick: restore },
    { image: 'card-outage', label: 'Report an outage', onClick: report },
    { image: 'card-issue', label: 'Report an issue. Is something wrong with our power lines?' },
    { image: 'card-notify', label: 'Notifications. Set your billing alerts and reminders.' },
  ].slice(stage >= 2 ? 1 : 0)
  const y = 317
  const shift = moved({ list: OUTAGES[stage], open, toggle })
  return (
    <Screen name="Outages" height={h[page as keyof typeof h] + shift} top={['outage-top', 120]} night={night} menu={<Menu image={stage === 3 ? 'outage-bar' : 'outage-bar-out'} here="Outages" night={night} go={go} />}>
      {pages.map((src, i) => (
        <Page key={src} src={src} night={night} height={h[src as keyof typeof h]} on={src === page} alt="The outage screen of the PGE app" folds={{ list: OUTAGES[i], open, toggle }} />
      ))}
      <svg className="ph-over" viewBox="0 0 440 400" width="440" height="400" aria-hidden="true">
        <g className="ph-current">
          {wires.map((d, i) => (
            <path key={i} pathLength="1" d={d} style={{ '--part': `var(--${'abc'[i]})`, '--way': i === 0 ? -1 : 1 } as CSSProperties} />
          ))}
        </g>
        <rect y={y} width="440" height="4" fill="#CC0000" />
        <rect className="ph-green" y={y} width="440" height="4" fill="#14785A" style={{ transform: `scaleX(${GREEN[stage] / 440})` }} />
        <Shapes html={green[0]} />
        {red.map((html, i) => (
          <Shapes key={i} html={i < stage ? green[i + 1] : html} />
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
      <Below by={shift}>
        <Cards cards={list} top={cards} night={night} />
      </Below>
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

/** What the energy phone shows: its tab, the bill or the year there, and the tips window. */
type View = { tab: 0 | 1; year: 0 | 1; tip: boolean }
const FIRST: View = { tab: 0, year: 0, tip: false }

/** The tips window comes up over the screen. The design has one, for electronics. */
function Tips({ year, open, night, close }: { year: 0 | 1; open: boolean; night: boolean; close: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const was = useRef(false)
  useEffect(() => {
    // Only the mode in use takes part: the other one is inert.
    if (was.current === open) return
    was.current = open
    const app = box.current!.closest('.ph-app')!
    if (app.closest('[inert]')) return
    const next = app.querySelector<HTMLElement>(open ? '.ph-sheet .ph-spot' : '.ph-tip')
    next?.focus({ preventScroll: true })
  }, [open])
  return (
    <div ref={box} className={open ? 'ph-sheet open' : 'ph-sheet'} role="dialog" aria-label="Energy savings tips: electronics" inert={!open}>
      <div className="ph-shade" onClick={close} />
      <div className="ph-panel">
        {[0, 1].map((i) => (
          <img key={i} className={i === year ? undefined : 'off'} src={file(`tips-${i}`, night)} width="440" height="896" draggable={false} alt={i === year ? 'Use power strips to easily turn off electronics. Save up to $65 per year.' : ''} />
        ))}
        <Spot box={[382, 6, 52, 52]} label="Close the tips" onClick={close} />
      </div>
    </div>
  )
}

function Energy({ parts, night, period, picked, setPeriod, pick, go, held, view, show }: { parts: Parts; night: boolean; period: Period; picked: number; setPeriod: (p: Period) => void; pick: (i: number) => void; go: Go; held: boolean; view: View; show: (v: Partial<View>) => void }) {
  const { h, svg, x } = parts.energy[period]
  const { tab, year, tip } = view
  const home = tab === 1
  const html = useMemo(() => (night ? dim(svg) : svg), [night, svg])
  const [left, right] = [x[0][0], x[x.length - 1][0] + x[x.length - 1][1]]
  return (
    <Screen
      name={home ? 'Home energy analysis' : 'Energy use'}
      height={home ? parts.hea[year ? 'annual' : 'bill'] : h}
      top={[home ? 'hea-top' : 'energy-top', 182]}
      night={night}
      menu={
        <>
          <Spot box={[20, 121, 200, 60]} label="My energy use" aria-pressed={!home} onClick={() => show({ tab: 0 })} />
          <Spot box={[220, 121, 200, 60]} label="Home Energy Analysis" aria-pressed={home} onClick={() => show({ tab: 1 })} />
          <Menu image="energy-bar" here="Energy use" night={night} go={go} />
          {held && <Tips year={year} open={tip} night={night} close={() => show({ tip: false })} />}
        </>
      }
    >
      <Page src="energy-day" night={night} height={parts.energy.day.h} on={!home && period === 'day'} alt="The energy use screen of the PGE app, by day" />
      <Page src="energy-month" night={night} height={parts.energy.month.h} on={!home && period === 'month'} alt="The energy use screen of the PGE app, by month" />
      {/* These come with the phone in the hand, so they are ready when the tab is chosen. */}
      {held && <Page src="hea-bill" night={night} height={parts.hea.bill} on={home && !year} alt="Home Energy Analysis for this bill: $107 of $221 went to cooling, electronics and water heating" />}
      {held && <Page src="hea-annual" night={night} height={parts.hea.annual} on={home && !!year} alt="Home Energy Analysis for the year: 45% went to electronics, lights and cooling" />}
      {home ? (
        <>
          <Spot box={[30, 395, 120, 45]} label="This bill" aria-pressed={!year} onClick={() => show({ year: 0 })} />
          <Spot box={[150, 395, 120, 45]} label="Annual" aria-pressed={!!year} onClick={() => show({ year: 1 })} />
          <button type="button" className="ph-spot ph-tip" style={{ top: year ? 621 : 740 }} aria-label="Electronics: see tips" aria-haspopup="dialog" onClick={() => show({ tip: true })} />
        </>
      ) : (
        <>
      <Chart html={html} picked={picked} height={h} />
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
        </>
      )}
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

function Plan({ parts, night, months, open, toggle, setMonths, go }: { parts: Parts; night: boolean; open: boolean[]; toggle: (i: number) => void; months: number; setMonths: (n: number) => void; go: Go }) {
  const { h, each, total } = parts.plan
  const x = thumbAt(months)
  const folds = { list: CHARGES, open, toggle }
  const shift = moved(folds)
  const shade = night ? dim : (html: string) => html
  return (
    <Screen name="Payment plan" height={h + shift} top={['plan-top', 121]} night={night} menu={<Spot box={[20, 60, 90, 42]} label="Back to the current bill" onClick={() => go(2, 1)} />}>
      <Page src="plan" night={night} height={h} alt="Create a payment plan, a screen of the PGE app" folds={folds} />
      <Below by={shift}>
      <svg className="ph-over" viewBox={`0 0 440 ${h}`} width="440" height={h} aria-hidden="true">
        <path d={`M45 1097H${x}V1107H45A5 5 0 0 1 45 1097`} fill="#217C96" />
        <circle cx={x} cy="1102" r="12" fill="#217C96" />
        <Shapes html={shade(each[months - 2])} />
        <Shapes html={shade(total[months - 2])} />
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
      </Below>
    </Screen>
  )
}

// --- The screens behind them -----------------------------------------------

function Home({ parts, night, go }: { parts: Parts; night: boolean; go: Go }) {
  return (
    <Screen name="Home" height={parts.home.h} top={['home-top', 160]} night={night}>
      <Page src="home" night={night} height={parts.home.h} alt="The home screen of the PGE app" />
      <Spot box={[0, 206, 440, 293]} label="Current bill" onClick={() => go(2, 1)} />
      <Spot box={[0, 520, 440, 320]} label="Energy use" onClick={() => go(0, 0)} />
    </Screen>
  )
}

function Bill({ parts, night, go }: { parts: Parts; night: boolean; go: Go }) {
  return (
    <Screen name="Current bill" height={parts.bill.h} top={['bill-top', 182]} night={night}>
      <Page src="bill" night={night} height={parts.bill.h} alt="The current bill in the PGE app" />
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
  /** The screen behind the phone's own one, in the hand only. */
  const [behind, setBehind] = useState(false)

  const [stage, setStage] = useState(0)
  const [period, setPeriod] = useState<Period>('day')
  const [picks, setPicks] = useState({ day: 0, month: 5 })
  const [months, setMonths] = useState(10)
  const [view, setView] = useState(FIRST)
  /** Where each tab of the energy phone was left. */
  const left = useRef([0, 0])
  const show = (next: Partial<View>) => {
    if (Object.entries(next).every(([key, value]) => view[key as keyof View] === value)) return
    play(next.tip ? 'open' : 'tick')
    const pages = phones.slots[0]?.querySelectorAll<HTMLElement>('.ph-scroll')
    if (next.tab !== undefined && pages) {
      gsap.killTweensOf([...pages])
      left.current[view.tab] = pages[dark ? 1 : 0].scrollTop
      const to = left.current[next.tab]
      requestAnimationFrame(() => pages.forEach((page) => (page.scrollTop = to)))
    }
    setView((now) => ({ ...now, ...next }))
  }
  /** The open sections: the three outages, and the current charges. */
  const [open, setOpen] = useState([false, false, false, false])
  const toggle = (i: number) => {
    play('tick')
    setOpen((now) => now.map((is, n) => (n === i ? !is : is)))
  }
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
    setBehind(false)
    setOpen([false, false, false, false])
    setView(FIRST)
    left.current = [0, 0]
    delete document.documentElement.dataset.phone
    if (focused) requestAnimationFrame(() => slot?.querySelector<HTMLElement>('.ph-pick')?.focus({ preventScroll: true }))
  }, [])

  const take = useCallback(
    (index: number, view: 0 | 1 = 0) => {
      // It opens in the mode that it is in, and stays in it from screen to screen.
      const mode = phones.held >= 0 && phones.chosen !== null ? phones.chosen : phones.night[index] > 0.5 ? 1 : 0
      phones.chosen = mode
      setDark(mode === 1)
      setBehind(view === 1)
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
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // The tips window goes first.
      if (view.tip) setView((now) => ({ ...now, tip: false }))
      else drop()
    }
    const onDown = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('.ph-slot, .top')) drop()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [held, drop, view.tip])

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
    if (held < 0 || behind) return
    // The page that does something is in view, unless the visitor has moved it.
    const page = phones.slots[held]?.querySelector('.day .ph-scroll')
    if (page && REST[held] && !page.scrollTop) gsap.to(page, { scrollTop: REST[held], duration: still ? 0 : 1.2, delay: still ? 0 : 0.5, ease: 'power2.inOut' })
  }, [held, behind, still])
  useEffect(() => {
    if (held === 2) setMonths(10)
  }, [held])

  const pull = (v: number) => {
    gsap.killTweensOf(power.current)
    power.current.v = v
    paint(true)
  }
  const pick = (i: number) => {
    if (i !== picks[period]) play('tick')
    setPicks((now) => ({ ...now, [period]: i }))
  }

  /** Up to the line, so the visitor sees what happens there. */
  const lineInView = () => {
    const page = phones.slots[1]?.querySelector(dark ? '.night .ph-scroll' : '.day .ph-scroll')
    if (page) gsap.to(page, { scrollTop: 0, duration: still ? 0 : 0.6, ease: 'power2.inOut' })
  }
  const outage = (night: boolean) => (
    <Outage
      parts={parts!}
      stage={stage}
      held={held === 1}
      night={night}
      open={open}
      toggle={toggle}
      onPull={pull}
      onLet={() => power.current.v < 2.97 && flow(Math.floor(power.current.v + 0.03), 0.5)}
      onStep={(by) => flow(gsap.utils.clamp(0, 3, power.current.stage + by), 0.7)}
      report={() => {
        lineInView()
        if (stage > 0) flow(0, 0.7)
      }}
      restore={() => {
        lineInView()
        if (stage < 3) flow(3, 2)
      }}
      go={take}
    />
  )
  const slide = (n: number) => {
    play('tick')
    setMonths(n)
  }
  const screen = (i: number, night: boolean) => {
    if (!parts) return null
    const back = behind && held === i
    if (i === 0) return back ? <Home parts={parts} night={night} go={take} /> : <Energy parts={parts} night={night} period={period} picked={picks[period]} setPeriod={setPeriod} pick={pick} go={take} held={held === 0} view={view} show={show} />
    if (i === 1) return outage(night)
    return back ? <Bill parts={parts} night={night} go={take} /> : <Plan parts={parts} night={night} months={months} open={open.slice(3)} toggle={() => toggle(3)} setMonths={slide} go={take} />
  }

  /** What floats next to the phone in the hand: cards from the same screens. */
  const card = (name: string, n: number, alt: string) => <img key={name} className="ph-chip" src={file(name)} alt={alt} style={{ '--n': n } as CSSProperties} />
  const around = [
    // Not next to the analysis: these are from the running bill, with other percentages.
    !view.tab && ['Clothes Dryer', 'Cooling', 'Water Heater'].map((name, i) => card(`chip-energy-${i}`, i, name)),
    <>
      {['99.93% of customers with power', '640 customers affected', '14 active outages', '2 planned outages'].map((name, i) => card(`chip-outage-${i}`, i, name))}
      {stage === 3 && (
        <div className="ph-burst" aria-hidden="true">
          {Array.from({ length: 26 }, (_, i) => (
            <i key={i} style={{ '--turn': `${i * 137.5}deg`, '--far': `${230 + ((i * 53) % 190)}px`, animationDelay: `${(i % 6) * 0.03}s` } as CSSProperties} />
          ))}
        </div>
      )}
    </>,
    !behind &&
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
                  {screen(i, theme === 'night')}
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
