"use client"

import { useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { toast } from "sonner"
import { addCandidate } from "@/app/actions/recruitment"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

/** Add a candidate with their CV (PDF or Word, up to 4 MB; kept private) */
export function CandidateForm({ jobId, jobTitle, currency }: { jobId: string; jobTitle: string; currency: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const field = (id: string, label: string, props: React.ComponentProps<typeof Input>) => (
        <div className="space-y-1"><Label htmlFor={id}>{label}</Label><Input id={id} {...props} /></div>
    )
    return (
        <form className="mx-auto max-w-2xl space-y-4" onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            form.set("jobId", jobId)
            start(async () => {
                try {
                    const { id } = unwrap(await addCandidate(form))
                    toast.success("Candidate added")
                    router.push(`/hr/recruitment/candidates/${id}`)
                } catch (err) {
                    toast.error(errorMessage(err))
                }
            })
        }}>
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back to the job"><Link href={`/hr/recruitment/jobs/${jobId}`}><ArrowLeft className="h-4 w-4" /></Link></Button>
                <div>
                    <h1 className="text-xl font-semibold">Add candidate</h1>
                    <p className="text-xs text-muted-foreground">for {jobTitle}</p>
                </div>
            </div>
            <fieldset disabled={pending} className="space-y-4 rounded-lg border bg-card p-4">
                <div className="grid gap-4 sm:grid-cols-2">
                    {field("cd-name", "Full name", { name: "fullName", required: true, maxLength: 120, placeholder: "Candidate's full name" })}
                    {field("cd-email", "Email", { name: "email", type: "email", required: true, maxLength: 200, placeholder: "Candidate's email" })}
                    {field("cd-phone", "Phone", { name: "phone", type: "tel", maxLength: 40, placeholder: "Optional" })}
                    {field("cd-link", "Portfolio or LinkedIn", { name: "portfolioUrl", type: "url", maxLength: 300, placeholder: "https:// link (optional)" })}
                    {field("cd-company", "Current company", { name: "currentCompany", maxLength: 120, placeholder: "Optional" })}
                    {field("cd-role", "Current role", { name: "currentRole", maxLength: 120, placeholder: "Optional" })}
                </div>
                <div className="grid gap-4 sm:grid-cols-4">
                    {field("cd-exp", "Experience (years)", { name: "experienceYears", type: "number", min: 0, max: 70, step: 0.5 })}
                    {field("cd-notice", "Notice (days)", { name: "noticePeriodDays", type: "number", min: 0, max: 365, step: 1 })}
                    {field("cd-cur", `Current salary (${currency})`, { name: "currentSalary", type: "number", min: 0 })}
                    {field("cd-exp-sal", `Expected (${currency})`, { name: "expectedSalary", type: "number", min: 0 })}
                </div>
                <div className="space-y-1">
                    <Label htmlFor="cd-cv">CV</Label>
                    <Input id="cd-cv" name="cv" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" aria-describedby="cd-cv-hint" />
                    <p id="cd-cv-hint" className="text-xs text-muted-foreground">PDF or Word, up to 4 MB. Kept private: only HR can download it.</p>
                </div>
                <div className="space-y-1"><Label htmlFor="cd-notes">Notes</Label><Textarea id="cd-notes" name="notes" rows={3} maxLength={3000} placeholder="Where they came from, first impressions (optional)" /></div>
            </fieldset>
            <div className="flex justify-end"><Button type="submit" disabled={pending}>Add candidate</Button></div>
        </form>
    )
}
