import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import './classic.css'
import { CLIENT_LOGOS, LINKEDIN, pictureUrl, PROJECTS, QUOTES } from './content'
import { Quote } from './Quote'
import { play } from './sound'

// The Classic version: everything in plain sight, on one grid that starts below the logo and ends
// below the controls. No 3D, and nothing moves by itself: only what the mouse is on answers.

/** What each card shows: phones side by side, or screens of a desktop app, front one last. */
const SHOWS: Record<string, { kind: 'handsets' | 'screens'; files: string[] }> = {
  pge: { kind: 'handsets', files: ['pge-outage-light', 'pge-home-light', 'pge-bill-light'] },
  'shop-map': { kind: 'screens', files: ['shop-whiteboard', 'shop-main'] },
  spe: { kind: 'screens', files: ['spe-orders', 'spe-dashboard'] },
  chat: { kind: 'screens', files: ['chat-resort', 'chat-start'] },
  apollo: { kind: 'handsets', files: ['apollo-menu', 'apollo-guitar', 'apollo-list'] },
}

function Cards() {
  return (
    <section id="work" className="work">
      <h2>Case studies</h2>
      <div className="cards">
        {PROJECTS.map((item) => {
          const { kind, files } = SHOWS[item.id]
          return (
            <article key={item.id} id={item.id} className={`card for-${item.id}`}>
              <div className={`show ${kind}`} aria-hidden="true">
                {files.map((file) => (
                  <img key={file} src={pictureUrl('scene', file)} alt="" loading="lazy" decoding="async" />
                ))}
              </div>
              <div className="copy">
                <p className="client">{item.client}</p>
                <h3>
                  <a href={`#work/${item.id}`} aria-label={`${item.headline}. View case study: ${item.name}`}>
                    {item.headline}
                  </a>
                </h3>
                <p>{item.short}</p>
                <ul>
                  {item.facts.map((fact) => (
                    <li key={fact}>{fact}</li>
                  ))}
                </ul>
              </div>
              <svg className="go" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 17 17 7M9 7h8v8" />
              </svg>
            </article>
          )
        })}
      </div>
    </section>
  )
}

function Voices() {
  const track = useRef<HTMLUListElement>(null)
  const [at, setAt] = useState(0)
  const last = QUOTES.length - 1

  const place = (i: number) => {
    const [first, card] = [track.current!.children[0] as HTMLElement, track.current!.children[i] as HTMLElement]
    return card.offsetLeft - first.offsetLeft
  }
  const nearest = () => {
    const left = track.current!.scrollLeft
    return QUOTES.reduce((best, _, i) => (Math.abs(place(i) - left) < Math.abs(place(best) - left) ? i : best), 0)
  }
  const show = (i: number) => {
    const to = Math.max(0, Math.min(last, i))
    if (to !== at) play('step', to)
    track.current!.scrollTo({ left: place(to), behavior: 'instant' })
  }

  return (
    <section id="voices" aria-roledescription="carousel" aria-labelledby="voices-title">
      <div className="bar copy">
        <h2 id="voices-title">What people say</h2>
        <div className="arrows">
          <button type="button" className="arrow" aria-label="Previous quote" aria-disabled={at === 0} onClick={() => show(at - 1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 12H5m6-6-6 6 6 6" />
            </svg>
          </button>
          <button type="button" className="arrow" aria-label="Next quote" aria-disabled={at === last} onClick={() => show(at + 1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
      <ul
        ref={track}
        className="track"
        tabIndex={0}
        aria-label="Quotes"
        onScroll={() => setAt(nearest())}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
          event.preventDefault()
          show(at + (event.key === 'ArrowRight' ? 1 : -1))
        }}
      >
        {QUOTES.map((item, i) => (
          <li key={item.name} className={i === at ? 'on' : undefined}>
            <figure>
              <Quote text={item.text} marks={[item.key, ...item.marks]} />
              <figcaption>
                <strong>{item.name}</strong>
                {item.role}
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Every logo gets the same amount of ink, however wide or tall it is. */
const logoWidth = (ratio: number) => Math.sqrt(ratio * 21)

function Clients() {
  return (
    <section id="clients">
      <div className="copy">
        <h2>Clients</h2>
      </div>
      <ul className="wall">
        {CLIENT_LOGOS.map((client) => (
          <li key={client.name}>
            <a href={client.url} target="_blank" rel="noreferrer" aria-label={`${client.name} (opens in a new tab)`}>
              <img src={pictureUrl('clients', client.logo)} alt="" loading="lazy" style={{ '--w': `${logoWidth(client.ratio).toFixed(2)}rem` } as CSSProperties} />
              <svg className="go" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 17 17 7M9 7h8v8" />
              </svg>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Contact() {
  // The form has no address to send to yet. Until it has, it says so, and it keeps what was written.
  const [asked, setAsked] = useState(false)
  const note = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (asked) note.current?.focus()
  }, [asked])
  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    setAsked(true)
    note.current?.focus()
  }

  return (
    <section id="contact">
      <div className="copy">
        <h2>Let’s make something awesome together!</h2>
        <p>Tell me about your project, your team or the role you have in mind.</p>
        <p className="elsewhere">
          <a href="#intro">Back to the top</a>
        </p>
      </div>
      <form onSubmit={onSubmit} onInput={() => setAsked(false)}>
        <label>
          Your name
          <input name="name" autoComplete="name" required />
        </label>
        <label>
          Your email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label className="wide">
          Your message
          <textarea name="message" rows={5} required />
        </label>
        <button type="submit" className="button">
          Send message
        </button>
        <p ref={note} className="note" role="status" tabIndex={-1}>
          {asked && (
            <>
              Nothing was sent: this form isn’t connected yet. Please{' '}
              <a href={LINKEDIN} target="_blank" rel="noreferrer">
                message me on LinkedIn
              </a>{' '}
              instead.
            </>
          )}
        </p>
      </form>
    </section>
  )
}

export function Classic() {
  return (
    <>
      <Cards />
      <Voices />
      <Clients />
      <Contact />
    </>
  )
}
