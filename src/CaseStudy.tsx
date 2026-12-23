import { useEffect, useRef } from 'react'
import { pictureUrl, PROJECTS, type Picture, type Project } from './content'
import sizes from './picture-sizes.json'

export function Shot({ folder, picture, eager = false }: { folder: string; picture: Picture; eager?: boolean }) {
  const [width, height] = (sizes as Record<string, number[]>)[`${folder}/${picture.file}`] ?? [1600, 900]
  return (
    <figure style={{ maxWidth: width }}>
      <a href={pictureUrl(folder, picture.file, true)} target="_blank" rel="noreferrer" aria-label={`Open full size: ${picture.alt}`}>
        <img src={pictureUrl(folder, picture.file)} alt={picture.alt} width={width} height={height} loading={eager ? 'eager' : 'lazy'} decoding="async" />
      </a>
      {picture.note && <figcaption>{picture.note}</figcaption>}
    </figure>
  )
}

/** The full story of one project, in a window over the 3D world. */
export function CaseStudy({ project, onClose }: { project: Project | undefined; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const box = dialog.current
    if (!box) return
    if (project && !box.open) box.showModal()
    if (!project && box.open) box.close()
    if (project) box.scrollTop = 0
  }, [project])

  const next = project && PROJECTS[(PROJECTS.indexOf(project) + 1) % PROJECTS.length]

  return (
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
          <Shot folder={project.folder} picture={project.cover} eager />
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
                    <Shot key={picture.file} folder={project.folder} picture={picture} />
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
  )
}
