"use client"

import { useEffect, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { issueLetter, letterDraft, type LetterDraftField, type LetterTo } from "@/app/actions/hr/letters"
import { fillLetter } from "@/lib/letters"
import { unwrap } from "@/lib/action-result"
import { LetterBody } from "@/components/hr/letter-body"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

const longDate = (ymd: string) => (/^\d{4}-\d{2}-\d{2}$/.test(ymd) ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`)) : "")

/** Pick a template, check the filled fields, issue (then open the letter to print). For an employee or a candidate. */
export function IssueLetterForm({ to, templates, initialTemplate, requestId = null }: { to: LetterTo; requestId?: string | null; templates: { id: string; title: string; kindLabel: string; body: string }[]; initialTemplate: string }) {
    const router = useRouter()
    const [templateId, setTemplateId] = useState(initialTemplate)
    const [fields, setFields] = useState<LetterDraftField[] | null>(null)
    const [values, setValues] = useState<Record<string, string>>({})
    const [letterDate, setLetterDate] = useState("")
    const [loadError, setLoadError] = useState<string | null>(null)
    const [pending, start] = useTransition()
    const template = templates.find((t) => t.id === templateId)!

    useEffect(() => {
        let live = true
        letterDraft(to, templateId, requestId)
            .then((res) => {
                if (!live) return
                const d = unwrap(res)
                setFields(d.fields)
                setValues(Object.fromEntries(d.fields.map((f) => [f.name, f.value])))
                setLetterDate((v) => v || d.today)
            })
            .catch((err) => { if (live) setLoadError(err instanceof Error ? err.message : "The fields couldn't be loaded") })
        return () => { live = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `to` comes from the page and doesn't change
    }, [to.id, templateId])

    const shown = { ...values, letterDate: longDate(letterDate) }
    const { text, missing } = fillLetter(template.body, shown)
    const editable = (fields ?? []).filter((f) => f.name !== "letterDate")

    const issue = () => start(async () => {
        try {
            const { id } = unwrap(await issueLetter({ to, templateId, letterDate, values, requestId }))
            toast.success("Letter issued")
            router.push(`/hr/portal/letters/${id}`)
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "The letter couldn't be issued")
        }
    })

    return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <form className="space-y-4 rounded-lg border bg-card p-4" onSubmit={(e) => { e.preventDefault(); issue() }}>
                <div className="grid gap-1.5">
                    <Label htmlFor="letter-template">Template</Label>
                    <select id="letter-template" className="h-9 rounded-md border bg-background px-2 text-sm" value={templateId} onChange={(e) => { setFields(null); setLoadError(null); setTemplateId(e.target.value) }}>
                        {templates.map((t) => <option key={t.id} value={t.id}>{t.title}{t.kindLabel.toLowerCase().startsWith(t.title.toLowerCase()) ? "" : ` (${t.kindLabel})`}</option>)}
                    </select>
                </div>
                <div className="grid gap-1.5">
                    <Label htmlFor="letter-date">Letter date</Label>
                    <Input id="letter-date" type="date" value={letterDate} onChange={(e) => setLetterDate(e.target.value)} required />
                </div>
                {loadError ? (
                    <p role="alert" className="text-sm text-destructive">{loadError}</p>
                ) : !fields ? (
                    <p className="text-sm text-muted-foreground">Loading…</p>
                ) : (
                    editable.map((f) => (
                        <div key={f.name} className="grid gap-1.5">
                            <Label htmlFor={`field-${f.name}`}>{f.label}</Label>
                            {f.name === "employeeAddress" ? (
                                <textarea id={`field-${f.name}`} rows={3} className="w-full rounded-md border bg-background p-2 text-sm" value={values[f.name] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} placeholder={`Enter ${f.label.toLowerCase()}`} />
                            ) : (
                                <Input id={`field-${f.name}`} value={values[f.name] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} placeholder={`Enter ${f.label.toLowerCase()}`} aria-invalid={!values[f.name]?.trim()} />
                            )}
                        </div>
                    ))
                )}
                <div className="space-y-2 border-t pt-4">
                    {missing.length > 0 && fields && <p className="text-sm text-muted-foreground">Still to fill in: {missing.map((m) => (fields.find((f) => f.name === m)?.label ?? m)).join(", ")}</p>}
                    <Button type="submit" disabled={pending || !fields || missing.length > 0}>{pending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />} Issue letter</Button>
                </div>
            </form>
            <section aria-labelledby="letter-preview" className="space-y-2 rounded-lg border bg-card p-4">
                <h2 id="letter-preview" className="text-sm font-semibold">Preview</h2>
                <div className="rounded-md border bg-card p-6 text-foreground"><LetterBody text={text} /></div>
            </section>
        </div>
    )
}
