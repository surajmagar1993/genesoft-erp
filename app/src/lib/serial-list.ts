/**
 * Serial numbers pasted or uploaded as a list (one a line, or separated by commas, semicolons or
 * tabs; a CSV's first column header "serial…" is skipped). Trimmed, blanks dropped; a serial given
 * twice (any case) is reported, not silently merged.
 */
export function parseSerialList(text: string): { serials: string[]; repeated: string[] } {
    const parts = text.split(/[\r\n,;\t]+/).map((s) => s.trim().replace(/^"(.*)"$/, "$1").trim()).filter(Boolean)
    if (parts.length && /^serial/i.test(parts[0])) parts.shift()
    const seen = new Set<string>()
    const serials: string[] = []
    const repeated: string[] = []
    for (const s of parts) {
        const k = s.toLowerCase()
        if (seen.has(k)) repeated.push(s)
        else { seen.add(k); serials.push(s) }
    }
    return { serials, repeated }
}
