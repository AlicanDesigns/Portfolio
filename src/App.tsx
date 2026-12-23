import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import Lenis from 'lenis'
import logo from './assets/logo.svg'
import { CaseStudy, Shot } from './CaseStudy'
import { LINKEDIN, PROJECTS, QUOTES } from './content'
import { ABOUT, APOLLO, CHAPTERS, CONTACT, copyAt, PGE, quoteAt, scroll, VOICES } from './journey'
import { setSound } from './sound'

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
const number = (i: number) => String(i + 1).padStart(2, '0')

export default function App() {
  const root = useRef<HTMLDivElement>(null)
  const lenis = useRef<Lenis | null>(null)
  const [active, setActive] = useState(0)
  const [quote, setQuote] = useState(0)
  const [has3D, setHas3D] = useState(canRun3D)
  const [playing, setPlaying] = useState(false)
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

  useEffect(() => {
    if (project) lenis.current?.stop()
    else lenis.current?.start()
    document.title = project ? `${project.name}, Alican Tasdemir` : 'Alican Tasdemir, Senior UX/UI Designer'
  }, [project])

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
      const sections = CHAPTERS.map((chapter) => document.getElementById(chapter.id)!)
      const copies = sections.map((section) => section.querySelector<HTMLElement>('.copy')!)

      const update = () => {
        // Which chapter we are in, and how far through it.
        let index = sections.length - 1
        while (index > 0 && scrollY < sections[index].offsetTop) index--
        const section = sections[index]
        const room = index === CONTACT ? section.offsetHeight - innerHeight : section.offsetHeight
        const u = index + gsap.utils.clamp(0, 1, (scrollY - section.offsetTop) / Math.max(room, 1))
        scroll.u = u
        setActive(Math.min(Math.floor(u + 0.06), CONTACT))
        setQuote(quoteAt(u))
        if (!has3D) return
        copies.forEach((copy, i) => {
          const shown = setup.still ? Number(Math.floor(u + 0.001) === i || (i === CONTACT && u >= CONTACT)) : copyAt(i, u)
          copy.style.opacity = String(shown)
          copy.style.filter = shown > 0.99 || setup.still ? 'none' : `blur(${(1 - shown) * 14}px)`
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

      const smooth = new Lenis({ lerp: 0.08 })
      lenis.current = smooth
      if (openProject()) smooth.stop()
      const tick = (time: number) => smooth.raf(time * 1000)
      smooth.on('scroll', ScrollTrigger.update)
      gsap.ticker.add(tick)
      gsap.ticker.lagSmoothing(0)
      return () => {
        gsap.ticker.remove(tick)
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
              <Scene still={setup.still} light={setup.light} paused={Boolean(project)} />
            </Suspense>
          </SceneGuard>
        </div>
      )}

      <header className="top">
        <a className="brand" href="#intro">
          <img src={logo} alt="" width="30" height="30" />
          <span>Alican Tasdemir</span>
        </a>
        <p className="views">
          {has3D ? <a href="?simple">Simple version</a> : <a href={location.pathname}>3D version</a>}
          <span className="counter" aria-hidden="true">
            {number(active)} <span>/ {number(CHAPTERS.length - 1)}</span>
          </span>
        </p>
      </header>

      <nav className="rail" aria-label="Chapters">
        <div className="progress" aria-hidden="true">
          <div className="progress-fill" />
        </div>
        {CHAPTERS.map((chapter, i) => (
          <a key={chapter.id} href={`#${chapter.id}`} aria-current={active === i ? 'true' : undefined}>
            <span>{number(i)}</span>
            {chapter.label}
          </a>
        ))}
      </nav>

      <main onFocus={onFocus}>
        <section id="intro" style={size(0)}>
          <div className="copy">
            {label(0)}
            <h1>
              Alican Tasdemir
              <br />
              Senior UX/UI Designer
            </h1>
            {has3D && <p className="hint">Scroll to follow the line</p>}
          </div>
        </section>

        <section id="about" style={size(ABOUT)}>
          <div className="copy">
            {label(ABOUT)}
            <h2>Intuitive digital experiences</h2>
            <p>
              I help transform business and user needs into intuitive digital experiences through creative &amp; empathetic UX design.
            </p>
            <p>
              Currently at <a href="https://www.hcltech.com/">HCLTech</a>
            </p>
          </div>
        </section>

        {PROJECTS.map((item, i) => (
          <section key={item.id} id={CHAPTERS[PGE + i].id} className="project" style={size(PGE + i)}>
            <div className="copy">
              {label(PGE + i)}
              <h2>{item.headline}</h2>
              <p>{item.short}</p>
              <ul className="facts">
                {item.facts.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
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
                      setSound(!playing)
                      setPlaying(!playing)
                    }}
                  >
                    {playing ? 'Sound on: brush the strings' : 'Play the strings'}
                  </button>
                )}
              </p>
            </div>
            {!has3D && <Shot folder={item.folder} picture={item.cover} />}
          </section>
        ))}

        <section id="voices" style={size(VOICES)}>
          <div className="copy">
            {label(VOICES)}
            <h2 className="small">What people say</h2>
            <div className="quotes">
              {QUOTES.map((item, i) => (
                <figure key={item.name} className={!has3D || quote === i ? 'on' : undefined}>
                  <blockquote>{item.text}</blockquote>
                  <figcaption>
                    <strong>{item.name}</strong>
                    {item.role}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        <section id="contact" style={size(CONTACT)}>
          <div className="copy">
            {label(CONTACT)}
            <h2>Let’s make something awesome together!</h2>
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
