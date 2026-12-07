"use client"

import { useCallback, useEffect, useState } from "react"
import { ChevronDown } from "lucide-react"
import { SidebarGroup, SidebarGroupContent, useSidebar } from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"

/**
 * Which menu section is open: one at a time (opening one closes the others, owner request 2026-12-07).
 * The section holding the current page opens by itself; on pages outside the menu the last one opened
 * is remembered in this browser (listed in the Cookie Policy).
 */
export function useSidebarSections(storageKey: string, activeSection?: string) {
    const [open, setOpen] = useState<Set<string>>(() => new Set(activeSection ? [activeSection] : []))

    useEffect(() => {
        let saved: unknown = null
        try { saved = JSON.parse(localStorage.getItem(storageKey) || "null") } catch { /* blocked or corrupt storage: start fresh */ }
        const last = Array.isArray(saved) ? saved.find((s): s is string => typeof s === "string") : undefined
        // eslint-disable-next-line react-hooks/set-state-in-effect -- browser storage is only readable after mount
        setOpen(new Set(activeSection ? [activeSection] : last ? [last] : []))
    }, [storageKey, activeSection])

    const setSection = useCallback((label: string, isOpen: boolean) => {
        setOpen((prev) => {
            if (prev.has(label) === isOpen) return prev
            const next = new Set(isOpen ? [label] : [...prev].filter((l) => l !== label))
            try { localStorage.setItem(storageKey, JSON.stringify([...next])) } catch { /* storage blocked: still works for this visit */ }
            return next
        })
    }, [storageKey])

    return { isOpen: (label: string) => open.has(label), setSection }
}

/** A menu section that opens and closes (native details/summary: keyboard and screen readers for free) */
export function SidebarSection({ label, open, onOpenChange, badge, children }: {
    label: string
    open: boolean
    onOpenChange: (open: boolean) => void
    badge?: React.ReactNode
    children: React.ReactNode
}) {
    // In the icon-only sidebar every section is open, so all icons show (headers are hidden there)
    const { state, isMobile } = useSidebar()
    const iconOnly = state === "collapsed" && !isMobile
    return (
        <SidebarGroup className="py-0">
            <details
                open={open || iconOnly}
                // Ignore the toggle caused by forcing sections open in the icon-only sidebar
                onToggle={(e) => { if (!iconOnly) onOpenChange(e.currentTarget.open) }}
                className="group/section"
            >
                <summary
                    className={cn(
                        "flex h-7 cursor-pointer list-none items-center gap-1.5 rounded-md px-2 text-xs font-medium text-sidebar-foreground/70 outline-hidden select-none",
                        "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                        "[&::-webkit-details-marker]:hidden group-data-[collapsible=icon]:hidden",
                    )}
                >
                    <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 -rotate-90 motion-safe:transition-transform group-open/section:rotate-0" />
                    <span className="flex-1 truncate">{label}</span>
                    {badge}
                </summary>
                <SidebarGroupContent>{children}</SidebarGroupContent>
            </details>
        </SidebarGroup>
    )
}
