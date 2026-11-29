"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Papa from "papaparse"
import { Download, Loader2, Upload } from "lucide-react"
import { toast } from "sonner"
import { exportProducts, importProducts } from "@/app/actions/sales/products"
import { Button } from "@/components/ui/button"
import { RequireRole } from "@/components/auth/role-context"

/** Import items from a CSV, or export them all (the list's header buttons) */
export function ProductImportExport() {
    const router = useRouter()
    const fileRef = useRef<HTMLInputElement>(null)
    const [busy, setBusy] = useState<"import" | "export" | null>(null)

    const exportAll = async () => {
        setBusy("export")
        try {
            // escapeFormulae: a name like "=HYPERLINK(...)" stays text when the file is opened in a spreadsheet
            // Plain columns that import reads back (custom attributes aren't exported)
            const rows = (await exportProducts(10_000)).map((p) => ({
                name: p.name, type: p.type, sku: p.sku ?? "", hsn_sac_code: p.hsn_sac_code ?? "", category: p.category ?? "", brand: p.brand ?? "",
                model_no: p.model_no ?? "", description: p.description ?? "", unit: p.unit, unit_price: p.unit_price, currency: p.currency, stock_qty: p.stock_qty, is_active: p.is_active,
            }))
            const csv = Papa.unparse(rows, { escapeFormulae: true })
            const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
            const a = document.createElement("a")
            a.href = url
            a.download = `items-${new Date().toISOString().slice(0, 10)}.csv`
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
                try {
                    const { error, count } = await importProducts(results.data as Parameters<typeof importProducts>[0])
                    if (error) toast.error(`Import failed: ${error}`)
                    else {
                        toast.success(`Imported ${count} items.`)
                        router.refresh()
                    }
                } catch {
                    toast.error("The import was refused. You need edit access to Sales to add items.")
                } finally {
                    setBusy(null)
                    if (fileRef.current) fileRef.current.value = ""
                }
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
            <RequireRole min="USER">
                <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Import items from CSV" title="Import from CSV" disabled={busy !== null} onClick={() => fileRef.current?.click()}>
                    {busy === "import" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
                </Button>
            </RequireRole>
            <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Export all items to CSV" title="Export all to CSV" disabled={busy !== null} onClick={exportAll}>
                {busy === "export" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
            </Button>
        </>
    )
}
