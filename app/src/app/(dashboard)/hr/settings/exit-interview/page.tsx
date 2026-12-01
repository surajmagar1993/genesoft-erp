import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { getExitQuestions } from "@/app/actions/hr/exits"
import { Button } from "@/components/ui/button"
import { canManageHR } from "../leave-types/can-manage"
import { ExitQuestionsForm } from "./questions-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Exit interview | Genesoft ERP" }

export default async function ExitInterviewPage() {
    const manager = await canManageHR()
    const res = manager ? await getExitQuestions() : null
    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back to HR settings"><Link href="/hr/settings"><ArrowLeft className="h-4 w-4" /></Link></Button>
                <h1 className="text-xl font-semibold">Exit interview questions</h1>
            </div>
            {!manager ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">Exit interviews are managed by people with Full HR access.</p>
            ) : !res?.success ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{res?.error ?? "The questions couldn't be loaded."}</p>
            ) : (
                <ExitQuestionsForm initial={res.data} />
            )}
        </div>
    )
}
