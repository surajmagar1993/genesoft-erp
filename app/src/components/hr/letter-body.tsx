import { Fragment } from "react"
import { parseLetter, type LetterInline } from "@/lib/letters"

const Inline = ({ parts }: { parts: LetterInline[] }) => <>{parts.map((p, i) => (p.bold ? <strong key={i}>{p.text}</strong> : <Fragment key={i}>{p.text}</Fragment>))}</>

/** A letter's text drawn from the letter format (src/lib/letters.ts); never HTML */
export function LetterBody({ text }: { text: string }) {
    return (
        <div className="space-y-3 text-sm leading-relaxed">
            {parseLetter(text).map((b, i) =>
                b.t === "h" ? <h2 key={i} className="pt-2 text-base font-semibold">{b.text}</h2>
                : b.t === "ul" ? <ul key={i} className="list-disc space-y-1 pl-5">{b.items.map((it, j) => <li key={j}><Inline parts={it} /></li>)}</ul>
                : <p key={i}>{b.lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}<Inline parts={l} /></Fragment>)}</p>,
            )}
        </div>
    )
}
