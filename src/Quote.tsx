/** A quote with the words worth skimming to marked. */
export function Quote({ text, marks }: { text: string; marks: string[] }) {
  // Cuts the text around the marked words and keeps them.
  let parts = [text]
  for (const mark of marks) parts = parts.flatMap((part) => (marks.includes(part) ? [part] : part.split(mark).flatMap((piece, i) => (i ? [mark, piece] : [piece]))))
  return <blockquote>{parts.map((part, i) => (marks.includes(part) ? <mark key={i}>{part}</mark> : part))}</blockquote>
}
