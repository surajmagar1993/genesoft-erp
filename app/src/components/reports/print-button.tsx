"use client"

import { Printer } from "lucide-react"
import { Button } from "@/components/ui/button"

/** Opens the browser's print dialog (which also saves as PDF) */
export function PrintButton({ label = "Print" }: { label?: string }) {
    return <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="mr-1.5 h-4 w-4" aria-hidden="true" /> {label}</Button>
}
