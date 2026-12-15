"use client"

import { useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Sparkles, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { addStarterLetterTemplates, deleteLetterTemplate, saveLetterTemplate } from "@/app/actions/hr/letters"
import { LETTER_FIELDS, LETTER_KINDS, MAX_LETTER_LENGTH, fieldLabel, tokensIn, type LetterKind } from "@/lib/letters"
import { unwrap } from "@/lib/action-result"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { confirmAction } from "@/components/confirm-dialog"
import { LetterBody } from "@/components/hr/letter-body"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function AddStartersButton() {
    const router = useRouter()
    const [pending, start] = useTransition()
    return (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => {
            try {
                const { added } = unwrap(await addStarterLetterTemplates())
                toast.success(added ? `${added} starter template${added === 1 ? "" : "s"} added` : "You already have every starter template")
                router.refresh()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "The templates couldn't be added")
            }
        })}>
            {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="mr-1.5 h-4 w-4" aria-hidden="true" />} Add starter templates
        </Button>
    )
}

/** Template editor: wording with {fields}, preview beside it (fields shown as [Label]) */
export function TemplateForm({ template }: { template: { id: string; kind: LetterKind; title: string; body: string } | null }) {
    const router = useRouter()
    const [kind, setKind] = useState<LetterKind>(template?.kind ?? "OFFER")
    const [title, setTitle] = useState(template?.title ?? "")
    const [body, setBody] = useState(template?.body ?? "")
    const [pending, start] = useTransition()
    const area = useRef<HTMLTextAreaElement>(null)
    const { trackProps } = useUnsavedChanges({ kind, title, body })
    const fields = tokensIn(body)
    const preview = body.replace(/\{([A-Za-z][A-Za-z0-9]{0,39})\}/g, (_, n: string) => `[${fieldLabel(n)}]`)

    const insert = (name: string) => {
        const el = area.current
        const at = el?.selectionStart ?? body.length
        const next = `${body.slice(0, at)}{${name}}${body.slice(el?.selectionEnd ?? at)}`
        setBody(next)
        requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + name.length + 2, at + name.length + 2) })
    }

    const save = () => start(async () => {
        try {
            unwrap(await saveLetterTemplate(template?.id ?? null, { kind, title, body }))
            toast.success("Template saved")
            router.push("/hr/settings/letters")
            router.refresh()
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "The template couldn't be saved")
        }
    })

    const remove = async () => {
        if (!template || !(await confirmAction({ title: "Delete this template?", description: "Letters already issued from it are kept as they are.", confirmLabel: "Delete" }))) return
        start(async () => {
            try {
                unwrap(await deleteLetterTemplate(template.id))
                toast.success("Template deleted")
                router.push("/hr/settings/letters")
                router.refresh()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "The template couldn't be deleted")
            }
        })
    }

    return (
        <div {...trackProps} className="grid gap-4 lg:grid-cols-2">
            <form className="space-y-4 rounded-lg border bg-card p-4" onSubmit={(e) => { e.preventDefault(); save() }}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="grid gap-1.5">
                        <Label htmlFor="tpl-kind">Kind of letter</Label>
                        <select id="tpl-kind" className="h-9 rounded-md border bg-background px-2 text-sm" value={kind} onChange={(e) => setKind(e.target.value as LetterKind)}>
                            {Object.entries(LETTER_KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                        </select>
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="tpl-title">Template name</Label>
                        <Input id="tpl-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Name shown when issuing" required />
                    </div>
                </div>
                <div className="grid gap-1.5">
                    <Label htmlFor="tpl-body">Letter text</Label>
                    <textarea
                        id="tpl-body"
                        ref={area}
                        value={body}
                        maxLength={MAX_LETTER_LENGTH}
                        onChange={(e) => setBody(e.target.value)}
                        rows={18}
                        required
                        aria-describedby="tpl-help"
                        className="w-full rounded-md border bg-background p-3 font-mono text-sm leading-relaxed"
                    />
                    <p id="tpl-help" className="text-xs text-muted-foreground">
                        A blank line starts a new paragraph. <code>## </code> starts a heading, <code>- </code> a bullet, <code>**text**</code> is bold. Words in {"{braces}"} are filled when the letter is issued: the employee&apos;s details below, or any other name (for example {"{noticePeriod}"}) that you type in when issuing.
                    </p>
                </div>
                <div className="space-y-1.5">
                    <p className="text-xs font-medium">Insert a field</p>
                    <div className="flex flex-wrap gap-1.5">
                        {Object.entries(LETTER_FIELDS).map(([name, label]) => (
                            <button key={name} type="button" onClick={() => insert(name)} className="rounded-md border px-2 py-1 text-xs hover:bg-muted">{label}</button>
                        ))}
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                    {template ? <Button type="button" variant="ghost" size="sm" className="text-destructive" disabled={pending} onClick={remove}><Trash2 className="mr-1.5 h-4 w-4" aria-hidden="true" /> Delete</Button> : <span />}
                    <Button type="submit" disabled={pending}>{pending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />} Save template</Button>
                </div>
            </form>
            <section aria-labelledby="tpl-preview" className="space-y-2 rounded-lg border bg-card p-4">
                <h2 id="tpl-preview" className="text-sm font-semibold">Preview</h2>
                <p className="text-xs text-muted-foreground">{fields.length ? `Filled when issuing: ${fields.map(fieldLabel).join(", ")}` : "No fields to fill."}</p>
                <div className="rounded-md border bg-card p-6 text-foreground">
                    {body.trim() ? <LetterBody text={preview} /> : <p className="text-sm text-muted-foreground">The letter appears here as you write.</p>}
                </div>
            </section>
        </div>
    )
}
