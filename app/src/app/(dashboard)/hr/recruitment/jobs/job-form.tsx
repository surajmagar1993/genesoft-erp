"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { toast } from "sonner"
import { saveJob, type JobInput } from "@/app/actions/recruitment"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"
import { JOB_LABEL, TYPE_LABEL } from "../labels"

type Lookups = { departments: { id: string; name: string }[]; designations: { id: string; title: string }[]; currencyCode: string }
type Job = { id: string; title: string; departmentId: string | null; designationId: string | null; employmentType: string; location: string; positions: number; description: string | null; requirements: string | null; salaryMin: number | null; salaryMax: number | null; targetDate: string | null; status: string; currencyCode: string }
const NONE = "none"

export function JobForm({ job, lookups }: { job: Job | null; lookups: Lookups }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [f, setF] = useState({
        title: job?.title ?? "", departmentId: job?.departmentId ?? NONE, designationId: job?.designationId ?? NONE, employmentType: job?.employmentType ?? "FULL_TIME",
        location: job?.location ?? "", positions: String(job?.positions ?? 1), description: job?.description ?? "", requirements: job?.requirements ?? "",
        salaryMin: job?.salaryMin?.toString() ?? "", salaryMax: job?.salaryMax?.toString() ?? "", targetDate: job?.targetDate ?? "", status: job?.status ?? "PUBLISHED",
    })
    const back = job ? `/hr/recruitment/jobs/${job.id}` : "/hr/recruitment"
    const select = (id: string, label: string, value: string, options: [string, string][], key: keyof typeof f) => (
        <div className="space-y-1">
            <Label htmlFor={id}>{label}</Label>
            <Select value={value} onValueChange={(v) => setF({ ...f, [key]: v })}>
                <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{options.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
        </div>
    )
    return (
        <form className="mx-auto max-w-2xl space-y-4" onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
                try {
                    const { id } = unwrap(await saveJob({
                        id: job?.id, title: f.title, location: f.location, positions: Number(f.positions), employmentType: f.employmentType as JobInput["employmentType"], status: f.status as JobInput["status"],
                        departmentId: f.departmentId === NONE ? null : f.departmentId, designationId: f.designationId === NONE ? null : f.designationId,
                        description: f.description, requirements: f.requirements, salaryMin: f.salaryMin === "" ? null : Number(f.salaryMin), salaryMax: f.salaryMax === "" ? null : Number(f.salaryMax), targetDate: f.targetDate || undefined,
                    }))
                    toast.success(job ? "Job saved" : "Job added. Add candidates next.")
                    router.push(`/hr/recruitment/jobs/${id}`)
                } catch (err) {
                    toast.error(errorMessage(err))
                }
            })
        }}>
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back"><Link href={back}><ArrowLeft className="h-4 w-4" /></Link></Button>
                <h1 className="text-xl font-semibold">{job ? `Edit ${job.title}` : "New job opening"}</h1>
            </div>
            <fieldset disabled={pending} className="space-y-4 rounded-lg border bg-card p-4">
                <div className="space-y-1"><Label htmlFor="jb-title">Job title</Label><Input id="jb-title" required maxLength={150} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Title of the role" /></div>
                <div className="grid gap-4 sm:grid-cols-2">
                    {select("jb-dept", "Department", f.departmentId, [[NONE, "None"], ...lookups.departments.map((d) => [d.id, d.name] as [string, string])], "departmentId")}
                    {select("jb-desig", "Designation", f.designationId, [[NONE, "None"], ...lookups.designations.map((d) => [d.id, d.title] as [string, string])], "designationId")}
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                    {select("jb-type", "Kind", f.employmentType, Object.entries(TYPE_LABEL), "employmentType")}
                    <div className="space-y-1"><Label htmlFor="jb-loc">Location</Label><Input id="jb-loc" required maxLength={100} value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="City, or remote" /></div>
                    <div className="space-y-1"><Label htmlFor="jb-pos">Openings</Label><Input id="jb-pos" type="number" required min={1} step={1} value={f.positions} onChange={(e) => setF({ ...f, positions: e.target.value })} /></div>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1"><Label htmlFor="jb-min">Salary from ({job?.currencyCode ?? lookups.currencyCode})</Label><Input id="jb-min" type="number" min={0} value={f.salaryMin} onChange={(e) => setF({ ...f, salaryMin: e.target.value })} /></div>
                    <div className="space-y-1"><Label htmlFor="jb-max">Salary to</Label><Input id="jb-max" type="number" min={0} value={f.salaryMax} onChange={(e) => setF({ ...f, salaryMax: e.target.value })} /></div>
                    <div className="space-y-1"><Label htmlFor="jb-target">Hire by</Label><Input id="jb-target" type="date" value={f.targetDate} onChange={(e) => setF({ ...f, targetDate: e.target.value })} /></div>
                </div>
                <div className="space-y-1"><Label htmlFor="jb-desc">About the role</Label><Textarea id="jb-desc" rows={4} maxLength={5000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What the person will do" /></div>
                <div className="space-y-1"><Label htmlFor="jb-req">Requirements</Label><Textarea id="jb-req" rows={3} maxLength={5000} value={f.requirements} onChange={(e) => setF({ ...f, requirements: e.target.value })} placeholder="Skills and experience needed" /></div>
                {select("jb-status", "Status", f.status, Object.entries(JOB_LABEL), "status")}
            </fieldset>
            <div className="flex justify-end"><Button type="submit" disabled={pending}>{job ? "Save" : "Add job opening"}</Button></div>
        </form>
    )
}
