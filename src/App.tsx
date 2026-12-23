import { Component, lazy, Suspense, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import Lenis from 'lenis'
import logo from './assets/logo.png'
import { scroll } from './journey'

gsap.registerPlugin(ScrollTrigger, useGSAP)

const Scene = lazy(() => import('./scene/Scene'))

function canRun3D() {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'))
  } catch {
    return false
  }
}

/** If the 3D fails, the text and plain background remain. */
class SceneGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

const SECTIONS = [
  { id: 'intro', label: 'Intro' },
  { id: 'about', label: 'About' },
]

export default function App() {
  const root = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const [setup] = useState(() => ({
    has3D: canRun3D(),
    still: matchMedia('(prefers-reduced-motion: reduce)').matches,
    light: matchMedia('(max-width: 768px)').matches,
  }))

  useGSAP(
    () => {
      // The page is drawn after loading, so jump to a linked section by hand.
      if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()

      ScrollTrigger.create({
        trigger: root.current,
        start: 'top top',
        end: 'bottom bottom',
        onUpdate: (self) => {
          scroll.progress = self.progress
          setActive(self.progress > 0.6 ? 1 : 0)
        },
        onRefresh: (self) => {
          scroll.progress = self.progress
          setActive(self.progress > 0.6 ? 1 : 0)
        },
      })
      gsap.fromTo(
        '.progress-fill',
        { scaleY: 0 },
        { scaleY: 1, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom bottom', scrub: true } },
      )
      if (setup.still) return

      gsap.to('#intro .copy', {
        opacity: 0,
        filter: 'blur(14px)',
        ease: 'none',
        scrollTrigger: { trigger: '#intro', start: 'top top', end: '55% top', scrub: true },
      })
      gsap.from('#about .copy > *', {
        opacity: 0,
        y: 28,
        filter: 'blur(14px)',
        stagger: 0.15,
        ease: 'power2.out',
        scrollTrigger: { trigger: '#about', start: 'top 35%', end: 'bottom bottom', scrub: true },
      })

      const lenis = new Lenis({ lerp: 0.08, anchors: { duration: 5 } })
      const tick = (time: number) => lenis.raf(time * 1000)
      lenis.on('scroll', ScrollTrigger.update)
      gsap.ticker.add(tick)
      gsap.ticker.lagSmoothing(0)
      return () => {
        gsap.ticker.remove(tick)
        lenis.destroy()
      }
    },
    { scope: root },
  )

  return (
    <div ref={root} className={setup.has3D ? 'page' : 'page flat'}>
      {setup.has3D && (
        <div className="stage" aria-hidden="true">
          <SceneGuard>
            <Suspense fallback={null}>
              <Scene still={setup.still} light={setup.light} />
            </Suspense>
          </SceneGuard>
        </div>
      )}

      <header className="top">
        <a className="brand" href="#intro">
          <img src={logo} alt="" width="32" height="32" />
          <span>Alican Tasdemir</span>
        </a>
        <p className="counter" aria-hidden="true">
          0{active + 1} <span>/ 0{SECTIONS.length}</span>
        </p>
      </header>

      <nav className="rail" aria-label="Sections">
        <div className="progress" aria-hidden="true">
          <div className="progress-fill" />
        </div>
        {SECTIONS.map((section, i) => (
          <a key={section.id} href={`#${section.id}`} aria-current={active === i ? 'true' : undefined}>
            <span>0{i + 1}</span>
            {section.label}
          </a>
        ))}
      </nav>

      <main>
        <section id="intro">
          <div className="copy">
            <p className="label">
              <span>01</span> Intro
            </p>
            <h1>
              Alican Tasdemir
              <br />
              Senior UX/UI Designer
            </h1>
            {setup.has3D && <p className="hint">Scroll to follow the line</p>}
          </div>
        </section>
        <div className="travel" aria-hidden="true" />
        <section id="about">
          <div className="copy">
            <p className="label">
              <span>02</span> About
            </p>
            <h2>Intuitive digital experiences</h2>
            <p>
              I help transform business and user needs into intuitive digital experiences through
              creative &amp; empathetic UX design.
            </p>
            <p>
              Currently at <a href="https://www.hcltech.com/">HCLTech</a>
            </p>
          </div>
        </section>
      </main>
    </div>
  )
}
