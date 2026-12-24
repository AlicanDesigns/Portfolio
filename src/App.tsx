import { Component, Fragment, lazy, memo, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import Lenis from 'lenis'
import logo from './assets/logo.svg'
import { carousel, ITEMS } from './carousel'
import { CaseStudy, Shot } from './CaseStudy'
import { ClientWall } from './ClientWall'
import { LivePhones } from './LivePhones'
import { LivingQuote } from './LivingQuote'
import { CLIENT_LOGOS, LINKEDIN, pictureUrl, PROJECTS, QUOTES } from './content'
import { APOLLO, CHAPTERS, CLIENTS, CONTACT, copyAt, copyParts, FLIGHT, introTime, INTRO, pageAt, PGE, scroll, STATIONS, VOICES } from './journey'
import { phones } from './phones'
import { isMuted, play, setMuted, setStrings, wakeSound } from './sound'

gsap.registerPlugin(ScrollTrigger, useGSAP)

const Scene = lazy(() => import('./scene/Scene'))

function canRun3D() {
  if (new URLSearchParams(location.search).has('simple')) return false
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'))
  } catch {
    return false
  }
}

/** If the 3D fails, the simple version takes over. */
class SceneGuard extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onFail()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

const openProject = () => PROJECTS.find((project) => location.hash === `#work/${project.id}`)
/** Page numbers. The flight after the intro has no page, so PGE is number 2. */
const number = (i: number) => String(Math.max(i, 1)).padStart(2, '0')

/** A quote with the words worth skimming to marked. */
function Quote({ text, marks }: { text: string; marks: string[] }) {
  // Cuts the text around the marked words and keeps them.
  let parts = [text]
  for (const mark of marks) parts = parts.flatMap((part) => (marks.includes(part) ? [part] : part.split(mark).flatMap((piece, i) => (i ? [mark, piece] : [piece]))))
  return <blockquote>{parts.map((part, i) => (marks.includes(part) ? <mark key={i}>{part}</mark> : part))}</blockquote>
}

/** A heading whose letters come into focus one after another. Screen readers get it whole. */
const Letters = memo(function Letters({ text }: { text: string }) {
  const words = text.split(' ')
  let n = 0
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((word, w) => (
          <Fragment key={w}>
            <span className="word">
              {[...word].map((letter, i) => (
                <span key={i} className="letter" style={{ '--at': n++ / text.length } as CSSProperties}>
                  {letter}
                </span>
              ))}
            </span>{' '}
          </Fragment>
        ))}
      </span>
    </>
  )
})

export default function App() {
  const root = useRef<HTMLDivElement>(null)
  const lenis = useRef<Lenis | null>(null)
  const quotes = useRef<HTMLDivElement>(null)
  const stopShot = useRef(() => {})
  const [active, setActive] = useState(0)
  const [quote, setQuote] = useState(0)
  const [front, setFront] = useState(0)
  const [spun, setSpun] = useState(false)
  const [quiet, setQuiet] = useState(isMuted)
  const [has3D, setHas3D] = useState(canRun3D)
  const [playing, setPlaying] = useState(false)
  const [covered, setCovered] = useState(false)
  const [project, setProject] = useState(openProject)
  const [setup] = useState(() => ({
    still: matchMedia('(prefers-reduced-motion: reduce)').matches,
    light: matchMedia('(max-width: 768px)').matches,
  }))

  /** Travels to the best view of a chapter, not just to where it begins. */
  const goTo = useCallback(
    (index: number, jump = false) => {
      const section = document.getElementById(CHAPTERS[index].id)
      if (!section) return
      const room = index === CONTACT ? section.offsetHeight - innerHeight : section.offsetHeight
      const top = section.offsetTop + (has3D ? CHAPTERS[index].rest * room : 0)
      stopShot.current()
      if (lenis.current && !jump) {
        const far = Math.abs(top - scrollY) / innerHeight
        lenis.current.scrollTo(top, { duration: gsap.utils.clamp(1.6, 7, far * 0.75) })
      } else window.scrollTo(0, top)
    },
    [has3D],
  )

  useEffect(() => {
    const onHash = () => setProject(openProject())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const wasOpen = useRef(Boolean(project))
  useEffect(() => {
    if (project) stopShot.current()
    if (project) lenis.current?.stop()
    else lenis.current?.start()
    document.title = project ? `${project.name}, Alican Tasdemir` : 'Alican Tasdemir, Sr. Designer of Experiences+Interfaces'
    if (project) play('open')
    else if (wasOpen.current) play('close')
    wasOpen.current = Boolean(project)
  }, [project])

  // Small sounds for everything clickable. Case studies and the quotes have their own.
  useEffect(() => {
    let last: Element | null = null
    const onOver = (event: PointerEvent) => {
      const item = event.target instanceof Element ? event.target.closest('a, button') : null
      if (item && item !== last && event.pointerType === 'mouse') play('tick')
      last = item
    }
    const onClick = (event: Event) => {
      const item = event.target instanceof Element ? event.target.closest('a, button') : null
      if (item && !item.closest('.case-bar, .turn') && !item.getAttribute('href')?.startsWith('#work/')) play('pop')
    }
    window.addEventListener('pointerdown', wakeSound, true)
    window.addEventListener('keydown', wakeSound, true)
    document.addEventListener('pointerover', onOver)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('pointerdown', wakeSound, true)
      window.removeEventListener('keydown', wakeSound, true)
      document.removeEventListener('pointerover', onOver)
      document.removeEventListener('click', onClick, true)
    }
  }, [])

  // The carousel of the hero also turns with the arrow keys.
  useEffect(() => {
    carousel.onFront = (index) => {
      setFront(index)
      if (carousel.touched) setSpun(true)
    }
    const onKey = (event: KeyboardEvent) => {
      if (!has3D || scroll.u > 0.05 || openProject() || event.altKey || event.ctrlKey || event.metaKey) return
      if (event.key === 'ArrowRight') carousel.step(1)
      if (event.key === 'ArrowLeft') carousel.step(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [has3D])

  const showQuote = useCallback((index: number) => {
    const next = gsap.utils.clamp(0, QUOTES.length - 1, index)
    if (next === scroll.quote) return
    scroll.quote = next
    setQuote(next)
    play('step', next)
  }, [])

  // The quotes also turn with the arrow keys, a sideways swipe, or a click on a name.
  useEffect(() => {
    if (!has3D) return
    const here = () => Math.floor(scroll.u) === VOICES && !openProject()
    const onKey = (event: KeyboardEvent) => {
      if (!here() || event.altKey || event.ctrlKey || event.metaKey) return
      if (event.key === 'ArrowRight') showQuote(scroll.quote + 1)
      if (event.key === 'ArrowLeft') showQuote(scroll.quote - 1)
    }
    let from: [number, number] | null = null
    const begin = (x: number, y: number) => (from = here() ? [x, y] : null)
    const end = (x: number, y: number) => {
      if (from && Math.abs(x - from[0]) > 50 && Math.abs(x - from[0]) > Math.abs(y - from[1]) * 1.5) showQuote(scroll.quote + (x < from[0] ? 1 : -1))
      from = null
    }
    const onTouch = (event: TouchEvent) => void begin(event.touches[0].clientX, event.touches[0].clientY)
    const onLift = (event: TouchEvent) => end(event.changedTouches[0].clientX, event.changedTouches[0].clientY)
    window.addEventListener('keydown', onKey)
    window.addEventListener('touchstart', onTouch, { passive: true })
    window.addEventListener('touchend', onLift)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('touchstart', onTouch)
      window.removeEventListener('touchend', onLift)
    }
  }, [has3D, showQuote])

  const closeProject = useCallback(() => {
    if (openProject()) history.replaceState(null, '', location.pathname + location.search)
    setProject(undefined)
  }, [])

  const onLink = (event: MouseEvent) => {
    const href = (event.target as HTMLElement).closest('a')?.getAttribute('href')
    const index = CHAPTERS.findIndex((chapter) => href === `#${chapter.id}`)
    if (index < 0 || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    history.replaceState(null, '', href)
    goTo(index)
  }

  useGSAP(
    () => {
      const pages = CHAPTERS.flatMap(({ id }, i) => {
        const section = document.getElementById(id)
        return section ? [{ i, section, copy: section.querySelector<HTMLElement>('.copy')! }] : []
      })

      const update = () => {
        // Which chapter we are in, and how far through it.
        let page = pages.length - 1
        while (page > 0 && scrollY < pages[page].section.offsetTop) page--
        const { i: index, section } = pages[page]
        const room = index === CONTACT ? section.offsetHeight - innerHeight : section.offsetHeight
        const through = gsap.utils.clamp(0, 1, (scrollY - section.offsetTop) / Math.max(room, 1))
        const u = index === 0 ? introTime(through) : index + through
        scroll.u = u
        setActive(pageAt(u + 0.06))
        if (!has3D) return
        // The dark corner behind the text comes and goes with the text.
        const texts = pages.filter(({ i }) => i !== VOICES && i !== CLIENTS)
        root.current!.style.setProperty('--shade', String(setup.still ? 1 : Math.max(...texts.map(({ i }) => copyAt(i, u)))))
        pages.forEach(({ i, copy }) => {
          const shown = setup.still ? Number(pageAt(u + 0.001) === i) : copyAt(i, u)
          const [come, left] = setup.still ? [shown, 1] : copyParts(i, u)
          copy.style.visibility = shown > 0 ? 'visible' : 'hidden'
          copy.style.setProperty('--shown', String(shown))
          copy.style.setProperty('--come', String(come))
          copy.style.setProperty('--left', String(left))
          copy.classList.toggle('settled', shown > 0.99 || setup.still)
          copy.style.pointerEvents = shown > 0.5 ? 'auto' : 'none'
        })
      }

      // The page is drawn after loading, so jump to a linked chapter by hand.
      const linked = CHAPTERS.findIndex((chapter) => location.hash === `#${chapter.id}`)
      const fromProject = PROJECTS.findIndex((p) => location.hash === `#work/${p.id}`)
      if (linked > 0) goTo(linked, true)
      else if (fromProject >= 0) goTo(PGE + fromProject, true)

      ScrollTrigger.create({ trigger: root.current, start: 'top top', end: 'bottom bottom', onUpdate: update, onRefresh: update })
      gsap.fromTo(
        '.progress-fill',
        { scaleY: 0 },
        { scaleY: 1, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom bottom', scrub: true } },
      )
      update()
      if (setup.still || !has3D) return

      // The whole ride is made of shots, as in a film. One scroll plays the next shot, or the
      // one before, and it always ends where there is something to look at.
      const place = (u: number) => {
        const page = pages.findLast(({ i }) => i <= u && !(i === INTRO && u >= PGE)) ?? pages[0]
        const room = page.i === CONTACT ? page.section.offsetHeight - innerHeight : page.section.offsetHeight
        return page.section.offsetTop + (page.i === INTRO ? u / PGE : u - page.i) * room
      }
      let shot: { tween: gsap.core.Tween; down: boolean; to: number } | null = null
      let queued = false
      let heard = 0
      let ended = 0
      const shoot = (to: number) => {
        const at = { u: scroll.u }
        const [end, seconds] = STATIONS[to]
        const down = end > at.u
        phones.drop()
        // Going back takes the time of the shot that is played backwards, but a little quicker.
        const [from, full] = down ? [STATIONS[to - 1][0], seconds] : [STATIONS[to + 1][0], STATIONS[to + 1][1] * 0.72]
        const share = Math.min(1, Math.abs(end - at.u) / Math.abs(end - from))
        shot?.tween.kill()
        smooth.stop()
        smooth.start()
        const tween = gsap.to(at, {
          u: end,
          duration: Math.max(0.6, full * Math.sqrt(share)),
          ease: 'sine.inOut',
          onUpdate: () => smooth.scrollTo(place(at.u), { immediate: true, force: true }),
          onComplete: () => {
            shot = null
            ended = performance.now()
            if (queued) go(down)
          },
        })
        shot = { tween, down, to }
        queued = false
      }
      const go = (down: boolean) => {
        const next = down ? STATIONS.findIndex(([u]) => u > scroll.u + 0.012) : STATIONS.findLastIndex(([u]) => u < scroll.u - 0.012)
        if (next >= 0) shoot(next)
      }
      /** A turn of the wheel, a swipe or a key. */
      const ask = (down: boolean, fresh: boolean) => {
        if (shot) {
          if (shot.down !== down) {
            if (fresh) shoot(shot.to + (down ? 1 : -1))
          } else if (fresh && shot.tween.progress() > 0.45) queued = true
        } else if (fresh || performance.now() - ended > 700) go(down)
      }
      /** When a page on a phone last scrolled. */
      let paged = 0
      const smooth: Lenis = new Lenis({
        lerp: 0.08,
        virtualScroll: ({ deltaX, deltaY, event }) => {
          if (openProject() || event.ctrlKey) return true
          // Sideways, the carousel of the hero turns. A finger first has to show where it is going.
          if (carousel.held || carousel.undecided) {
            if (carousel.held && event.cancelable) event.preventDefault()
            return false
          }
          if (scroll.u < 0.05 && !event.type.startsWith('touch') && Math.abs(deltaX) > Math.abs(deltaY)) {
            if (event.cancelable) event.preventDefault()
            carousel.push(deltaX)
            return false
          }
          // A finger on a slider moves the slider.
          if (event.type.startsWith('touch') && event.target instanceof HTMLInputElement) return false
          // Over the phone in the hand, its page scrolls first. Only a new turn, after a
          // short rest at the end of that page, moves the site on.
          if (event.target instanceof Element && event.target.closest('.held .ph-glass')) {
            if (event.type.startsWith('touch')) return false
            const page = phones.page()
            const now = performance.now()
            if (page && phones.room(page, deltaY)) {
              if (!(event.target.closest('.ph-scroll'))) page.scrollTop += deltaY
              paged = now
              heard = now
              return false
            }
            if (now - paged < 700) {
              paged = now
              heard = now
              if (event.cancelable) event.preventDefault()
              return false
            }
          }
          // Not when a finger only touches or lets go: that would swallow every tap.
          if (event.cancelable && event.type !== 'touchstart' && event.type !== 'touchend') event.preventDefault()
          // Trackpads keep sending events after a swipe. Only a new movement counts.
          const now = performance.now()
          const fresh = now - heard > 140
          heard = now
          if (Math.abs(deltaY) > 0.5) ask(deltaY > 0, fresh)
          return false
        },
      })
      const onKey = (event: KeyboardEvent) => {
        const down = ['ArrowDown', 'PageDown', ' '].includes(event.key) && !(event.key === ' ' && event.shiftKey)
        const up = ['ArrowUp', 'PageUp'].includes(event.key) || (event.key === ' ' && event.shiftKey)
        if ((!down && !up) || event.altKey || event.ctrlKey || event.metaKey || openProject()) return
        // Space presses a button when one is selected.
        if (event.key === ' ' && (event.target as Element).closest('a, button')) return
        if (event.target instanceof HTMLInputElement) return
        event.preventDefault()
        const page = phones.page()
        if (page && phones.room(page, down ? 1 : -1)) {
          page.scrollBy({ top: (event.key.startsWith('Arrow') ? 140 : 560) * (down ? 1 : -1), behavior: event.repeat || setup.still ? 'auto' : 'smooth' })
          return
        }
        ask(down, !event.repeat)
      }
      // A click on a chapter, or a pull at the scrollbar, ends the shot.
      stopShot.current = () => {
        shot?.tween.kill()
        shot = null
        queued = false
      }
      window.addEventListener('keydown', onKey)
      lenis.current = smooth
      if (openProject()) smooth.stop()
      const tick = (time: number) => smooth.raf(time * 1000)
      smooth.on('scroll', ScrollTrigger.update)
      gsap.ticker.add(tick)
      gsap.ticker.lagSmoothing(0)
      return () => {
        gsap.ticker.remove(tick)
        window.removeEventListener('keydown', onKey)
        stopShot.current()
        smooth.destroy()
        lenis.current = null
      }
    },
    { scope: root, dependencies: [has3D], revertOnUpdate: true },
  )

  // Keyboard users tab from link to link: bring that link's chapter into view.
  const onFocus = (event: React.FocusEvent) => {
    if (!has3D || !(event.target as HTMLElement).matches(':focus-visible')) return
    const index = CHAPTERS.findIndex((chapter) => chapter.id === (event.target as HTMLElement).closest('section')?.id)
    if (index >= 0 && copyAt(index, scroll.u) < 0.9) goTo(index, true)
  }

  const label = (i: number) => (
    <p className="label">
      <span>{number(i)}</span> {i >= PGE && i < VOICES ? PROJECTS[i - PGE].client : CHAPTERS[i].label}
    </p>
  )
  const size = (i: number) => (has3D ? { height: `${CHAPTERS[i].height}vh` } : undefined)

  return (
    <div ref={root} className={has3D ? 'page' : 'page flat'} onClick={onLink}>
      {has3D && (
        <div className="stage" aria-hidden="true">
          <SceneGuard onFail={() => setHas3D(false)}>
            <Suspense fallback={null}>
              <Scene still={setup.still} light={setup.light} paused={Boolean(project) || covered} />
            </Suspense>
          </SceneGuard>
        </div>
      )}

      <header className="top">
        <a className="brand" href="#intro">
          <img src={logo} alt="Alican Tasdemir, back to the start" width="30" height="30" />
        </a>
        <p className="views">
          {has3D ? <a href="?simple">Simple version</a> : <a href={location.pathname}>3D version</a>}
          <button
            type="button"
            aria-pressed={!quiet}
            onClick={() => {
              setMuted(!quiet)
              setQuiet(!quiet)
              if (quiet) play('pop')
            }}
          >
            {quiet ? 'Sound off' : 'Sound on'}
          </button>
          <span className="counter" aria-hidden="true">
            {number(active)} <span>/ {number(CHAPTERS.length - 1)}</span>
          </span>
        </p>
      </header>

      <nav className="rail" aria-label="Chapters">
        <div className="progress" aria-hidden="true">
          <div className="progress-fill" />
        </div>
        {CHAPTERS.map(
          (chapter, i) =>
            i !== FLIGHT && (
              <a key={chapter.id} href={`#${chapter.id}`} aria-current={active === i ? 'true' : undefined}>
                <span>{number(i)}</span>
                {chapter.label}
              </a>
            ),
        )}
      </nav>

      <main onFocus={onFocus}>
        <section id="intro" style={size(0)}>
          <div className="copy">
            <h1>
              <span className="name">Alican Tasdemir</span> <span className="role">Sr. Designer of</span>{' '}
              <span className="display" aria-label="Experiences+Interfaces">
                {[...'Experiences+Interfaces'].map((letter, i) => (
                  <Fragment key={i}>
                    <span className={i < 11 ? 'thin' : i > 11 ? 'bold' : 'plus'} style={{ '--n': i } as CSSProperties} aria-hidden="true">
                      {letter}
                    </span>
                    {i === 11 && <wbr />}
                  </Fragment>
                ))}
              </span>
            </h1>
            {has3D && (
              <div className="spin" role="group" aria-roledescription="carousel" aria-label="Projects">
                <button type="button" className="arrow" aria-label="Previous project" onClick={() => carousel.step(-1)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M19 12H5m6-6-6 6 6 6" />
                  </svg>
                </button>
                <a href={`#work/${ITEMS[front].project}`} aria-live={spun ? 'polite' : 'off'}>
                  <span key={front}>
                    <strong>{ITEMS[front].name}</strong>
                    {ITEMS[front].client}
                  </span>
                </a>
                <button type="button" className="arrow" aria-label="Next project" onClick={() => carousel.step(1)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 12h14m-6-6 6 6-6 6" />
                  </svg>
                </button>
                <p className={spun ? 'grab done' : 'grab'}>{setup.light ? 'Swipe to spin, tap to open' : 'Drag to spin, click to open'}</p>
              </div>
            )}
            <div className="about">
              <p>I help transform business and user needs into intuitive digital experiences through creative &amp; empathetic UX design.</p>
              <p className="now">
                Currently at{' '}
                <a href="https://www.hcltech.com/" target="_blank" rel="noreferrer">
                  HCLTech
                </a>
              </p>
            </div>
            {has3D && <p className="hint">{setup.still ? 'Scroll to see my work' : 'Scroll to fall in'}</p>}
          </div>
        </section>

        {PROJECTS.map((item, i) => (
          <section key={item.id} id={CHAPTERS[PGE + i].id} className="project" style={size(PGE + i)}>
            <div className="copy">
              {label(PGE + i)}
              <h2>{has3D ? <Letters text={item.headline} /> : item.headline}</h2>
              <p>{item.short}</p>
              <ul className="facts">
                {item.facts.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
              {has3D && PGE + i === PGE && <p className="try">These phones work. Pick one up and try it.</p>}
              <p className="actions">
                <a className="button" href={`#work/${item.id}`} aria-label={`View case study: ${item.name}`}>
                  View case study
                </a>
                {has3D && !setup.still && PGE + i === APOLLO && (
                  <button
                    type="button"
                    className="button quiet"
                    aria-pressed={playing}
                    onClick={() => {
                      setStrings(!playing)
                      setPlaying(!playing)
                      if (!playing) {
                        setMuted(false)
                        setQuiet(false)
                      }
                    }}
                  >
                    {playing ? 'Sound on: brush the strings' : 'Play the strings'}
                  </button>
                )}
              </p>
            </div>
            {has3D && PGE + i === PGE && <LivePhones still={setup.still} />}
            {!has3D && <Shot folder={item.folder} picture={item.cover} />}
          </section>
        ))}

        <section id="voices" style={size(VOICES)}>
          <div className="copy">
            <h2 className={has3D ? 'sr-only' : 'small'}>What people say</h2>
            <div ref={quotes} className="quotes" aria-live={has3D ? 'polite' : undefined}>
              {QUOTES.map((item, i) => (
                <figure key={item.name} className={!has3D || quote === i ? 'on' : ''} aria-hidden={has3D && quote !== i}>
                  <Quote text={item.text} marks={[item.key, ...item.marks]} />
                  <figcaption>
                    <strong>{item.name}</strong>
                    {item.role}
                  </figcaption>
                </figure>
              ))}
            </div>
            {has3D && !setup.still && <p className="play">Sweep through the words, or press and hold to gather them</p>}
            {has3D && (
              <div className="turn" role="group" aria-label="Choose a quote">
                <button type="button" className="arrow" aria-label="Previous quote" aria-disabled={quote === 0} onClick={() => showQuote(quote - 1)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M19 12H5m6-6-6 6 6 6" />
                  </svg>
                </button>
                {QUOTES.map((item, i) => (
                  <button key={item.name} type="button" className="who" aria-current={quote === i ? 'true' : undefined} onClick={() => showQuote(i)}>
                    <span>{item.name}</span>
                  </button>
                ))}
                <button type="button" className="arrow" aria-label="Next quote" aria-disabled={quote === QUOTES.length - 1} onClick={() => showQuote(quote + 1)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 12h14m-6-6 6 6-6 6" />
                  </svg>
                </button>
              </div>
            )}
          </div>
          {has3D && <LivingQuote quotes={quotes} still={setup.still} />}
        </section>

        <section id="clients" style={size(CLIENTS)}>
          <div className="copy">
            <h2 className="sr-only">Clients</h2>
            {has3D ? <ClientWall still={setup.still} onCovered={setCovered} /> : <ul className="clients">
              {CLIENT_LOGOS.map((client) => (
                <li key={client.name}>
                  <a href={client.url} target="_blank" rel="noreferrer" aria-label={`${client.name} (opens in a new tab)`}>
                    <img src={pictureUrl('clients', client.logo)} alt="" />
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M7 17 17 7M9 7h8v8" />
                    </svg>
                  </a>
                </li>
              ))}
            </ul>}
          </div>
        </section>

        <section id="contact" style={size(CONTACT)}>
          <div className="copy">
            {label(CONTACT)}
            <h2>{has3D ? <Letters text="Let’s make something awesome together!" /> : 'Let’s make something awesome together!'}</h2>
            <p className="actions">
              <a className="button" href={LINKEDIN} target="_blank" rel="noreferrer">
                Connect on LinkedIn
              </a>
              <a className="button quiet" href="#intro">
                Begin again
              </a>
            </p>
          </div>
        </section>
      </main>

      <CaseStudy project={project} onClose={closeProject} />
    </div>
  )
}
