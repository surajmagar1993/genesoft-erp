"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Papa from "papaparse"
import { Download, Loader2, Upload } from "lucide-react"
import { toast } from "sonner"
import { exportContacts, importContacts } from "@/app/actions/crm/contacts"
import { Button } from "@/components/ui/button"

/** Import customers from a CSV, or export them all (the list's header buttons) */
export function CustomerImportExport() {
    const router = useRouter()
    const fileRef = useRef<HTMLInputElement>(null)
    const [busy, setBusy] = useState<"import" | "export" | null>(null)

    const exportAll = async () => {
        setBusy("export")
        try {
            // escapeFormulae: a name like "=HYPERLINK(...)" stays text when the file is opened in a spreadsheet
            const csv = Papa.unparse(await exportContacts(), { escapeFormulae: true })
            const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
            const a = document.createElement("a")
            a.href = url
            a.download = `customers-${new Date().toISOString().slice(0, 10)}.csv`
            a.click()
            URL.revokeObjectURL(url)
        } catch {
            toast.error("The export didn't work; please try again.")
        } finally {
            setBusy(null)
        }
    }

    const importFile = (file: File) => {
        setBusy("import")
        Papa.parse(file, {
            header: true,
            skipEmptyLines: true,
            complete: async (results) => {
                const { error, count } = await importContacts(results.data as Record<string, unknown>[])
                setBusy(null)
                if (error) toast.error(`Import failed: ${error}`)
                else {
                    toast.success(`Imported ${count} customers.`)
                    router.refresh()
                }
                if (fileRef.current) fileRef.current.value = ""
            },
            error: () => {
                setBusy(null)
                toast.error("That file couldn't be read as a CSV.")
            },
        })
    }

    return (
        <>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
            <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Import customers from CSV" title="Import from CSV" disabled={busy !== null} onClick={() => fileRef.current?.click()}>
                {busy === "import" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
            </Button>
            <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Export all customers to CSV" title="Export all to CSV" disabled={busy !== null} onClick={exportAll}>
                {busy === "export" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
            </Button>
        </>
    )
}
