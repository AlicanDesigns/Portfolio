import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { pictureUrl, PROJECTS, type Picture, type Project } from './content'
import sizes from './picture-sizes.json'

type Opened = { folder: string; picture: Picture }
const sizeOf = ({ folder, picture }: Opened) => (sizes as Record<string, number[]>)[`${folder}/${picture.file}`] ?? [1600, 900]

function Shot({ folder, picture, eager = false, onOpen }: Opened & { eager?: boolean; onOpen: (shot: Opened) => void }) {
  const [width, height] = sizeOf({ folder, picture })
  return (
    <figure style={{ maxWidth: width }}>
      <button type="button" aria-haspopup="dialog" aria-label={`Enlarge: ${picture.alt}`} onClick={() => onOpen({ folder, picture })}>
        <img src={pictureUrl(folder, picture.file)} alt={picture.alt} width={width} height={height} loading={eager ? 'eager' : 'lazy'} decoding="async" />
      </button>
      {picture.note && <figcaption>{picture.note}</figcaption>}
    </figure>
  )
}

/** One picture, as large as the screen allows. A click on it shows it in full detail, and another one makes it fit again. */
function Viewer({ shot, onClose }: { shot: Opened | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const box = dialog.current
    if (!box) return
    setNear(false)
    if (shot && !box.open) box.showModal()
    if (!shot && box.open) box.close()
  }, [shot])
  const [width, height] = shot ? sizeOf(shot) : [1, 1]

  return (
    <dialog ref={dialog} className={near ? 'viewer near' : 'viewer'} aria-label={shot?.picture.alt} data-lenis-prevent onClose={onClose}>
      {shot && (
        <>
          <button type="button" className="shut" onClick={() => dialog.current?.close()}>
            Close
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
          <div
            ref={stage}
            className="stand"
            onClick={(event) => {
              const picture = event.target
              if (!(picture instanceof HTMLImageElement)) return dialog.current?.close()
              // What was clicked stays in view.
              const box = picture.getBoundingClientRect()
              const [x, y] = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height]
              flushSync(() => setNear(!near))
              const room = stage.current!
              room.scrollTo(x * room.scrollWidth - room.clientWidth / 2, y * room.scrollHeight - room.clientHeight / 2)
            }}
          >
            <img
              key={shot.picture.file}
              src={pictureUrl(shot.folder, shot.picture.file, true)}
              alt={shot.picture.alt}
              style={{ '--ratio': width / height, backgroundImage: `url("${pictureUrl(shot.folder, shot.picture.file)}")` } as CSSProperties}
            />
          </div>
          {shot.picture.note && <p>{shot.picture.note}</p>}
        </>
      )}
    </dialog>
  )
}

/** The full story of one project, in a window over the 3D world. */
export function CaseStudy({ project, onClose }: { project: Project | undefined; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [shot, setShot] = useState<Opened | null>(null)
  useEffect(() => {
    const box = dialog.current
    setShot(null)
    if (!box) return
    if (project && !box.open) box.showModal()
    if (!project && box.open) box.close()
    if (project) box.scrollTop = 0
  }, [project])

  const next = project && PROJECTS[(PROJECTS.indexOf(project) + 1) % PROJECTS.length]

  return (
    <>
      <dialog ref={dialog} className="case" aria-labelledby="case-title" data-lenis-prevent onClose={onClose}>
        {project && next && (
          <article key={project.id}>
            <div className="case-bar">
              <span>{project.name}</span>
              <button type="button" onClick={() => dialog.current?.close()}>
                Close
              </button>
            </div>
            <header>
              <p className="client">{project.client}</p>
              <h2 id="case-title">{project.headline}</h2>
              <p className="lead">{project.intro}</p>
              {project.links && (
                <p className="links">
                  {project.links.map((link) => (
                    <a key={link.href} href={link.href} target="_blank" rel="noreferrer">
                      {link.label}
                    </a>
                  ))}
                </p>
              )}
            </header>
            <Shot folder={project.folder} picture={project.cover} eager onOpen={setShot} />
            <dl>
              {project.meta.map(([term, value]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {project.blocks.map((block) => (
              <section key={block.title}>
                <div className="words">
                  <h3>{block.title}</h3>
                  {block.text && <p>{block.text}</p>}
                  {block.points && (
                    <ul>
                      {block.points.map((point) => (
                        <li key={point}>{point}</li>
                      ))}
                    </ul>
                  )}
                </div>
                {block.pictures && (
                  <div className={block.compare ? 'shots compare' : 'shots'}>
                    {block.pictures.map((picture) => (
                      <Shot key={picture.file} folder={project.folder} picture={picture} onOpen={setShot} />
                    ))}
                  </div>
                )}
              </section>
            ))}
            <a className="next" href={`#work/${next.id}`}>
              <span>Next project</span>
              {next.headline}
            </a>
          </article>
        )}
      </dialog>
      <Viewer shot={shot} onClose={() => setShot(null)} />
    </>
  )
}
