/** Android reads at most 4,000 letters at a time, so a long answer is read in parts, cut after a sentence (or at least between words) */
export function inParts(text: string, most = 3500): string[] {
  const parts: string[] = []
  let rest = text.trim()
  while (rest.length > most) {
    const piece = rest.slice(0, most)
    const sentence = Math.max(...['. ', '! ', '? ', '\n'].map((end) => piece.lastIndexOf(end)))
    const cut = sentence > 0 ? sentence + 1 : piece.lastIndexOf(' ') > 0 ? piece.lastIndexOf(' ') : most
    parts.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) parts.push(rest)
  return parts
}
