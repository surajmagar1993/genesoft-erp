"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"

/** "Showing 21–40 of 75" with Previous / Next, kept in the URL's ?page= so lists stay shareable. */
export function ListPager({ total, page, pageSize, label }: { total: number; page: number; pageSize: number; label: string }) {
    const router = useRouter()
    const pathname = usePathname()
    const searchParams = useSearchParams()
    if (total <= pageSize && page <= 1) return null
    const go = (p: number) => {
        const params = new URLSearchParams(searchParams.toString())
        params.set("page", String(p))
        router.push(`${pathname}?${params.toString()}`)
    }
    return (
        <nav aria-label={`${label} pages`} className="flex flex-wrap items-center justify-between gap-3 pt-2 text-sm">
            <p className="text-muted-foreground">
                Showing {Math.min((page - 1) * pageSize + 1, total)}–{Math.min(page * pageSize, total)} of {total}
            </p>
            <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => go(page - 1)}>Previous</Button>
                <Button variant="outline" size="sm" disabled={page * pageSize >= total} onClick={() => go(page + 1)}>Next</Button>
            </div>
        </nav>
    )
}
