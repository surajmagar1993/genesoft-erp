"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { confirmAction } from "@/components/confirm-dialog"

const confirmLeave = () =>
    confirmAction({
        title: "Leave without saving?",
        description: "The changes you made on this page will be lost.",
        confirmLabel: "Leave",
        cancelLabel: "Stay",
        destructive: true,
    })

/**
 * Warns before leaving a form with unsaved changes: closing or reloading the
 * tab, and in-app links. The starting point is taken at the person's first
 * input, so values a form fills in by itself while loading don't count.
 * Spread `trackProps` on the form's outer element; use `leave(href)` for
 * Back/Cancel buttons. Saving then calling router.push isn't intercepted.
 * shortcut: the browser's own Back button isn't caught (App Router has no
 * navigation events); add it if Next.js ships a blocking API.
 */
export function useUnsavedChanges(value: unknown) {
    const router = useRouter()
    const json = JSON.stringify(value)
    const [baseline, setBaseline] = useState<string | null>(null)
    const dirty = baseline !== null && json !== baseline

    const lastInput = useRef(0)
    // Key/pointer/input capture runs before the form's own handlers, so `json` is still the value before the edit
    const onFirstInput = () => {
        lastInput.current = Date.now()
        setBaseline((b) => b ?? json)
    }

    // A value the form fills in by itself (next number, defaults loading late) while nothing is
    // changed yet moves the starting point, so it never counts as an edit
    const prevJson = useRef(json)
    useEffect(() => {
        const prev = prevJson.current
        prevJson.current = json
        if (baseline !== null && prev === baseline && json !== baseline && Date.now() - lastInput.current > 1000) {
            setBaseline(json)
        }
    }, [json, baseline])

    useEffect(() => {
        if (!dirty) return
        const warn = (e: BeforeUnloadEvent) => {
            e.preventDefault()
            e.returnValue = "" // older Chrome/Safari need it to show the prompt
        }
        const onClick = (e: MouseEvent) => {
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
            const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null
            if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download") || a.origin !== location.origin) return
            if (a.pathname === location.pathname && a.search === location.search) return
            // Capture phase on document: runs before React's handlers, so Next's <Link> never sees it
            e.preventDefault()
            e.stopPropagation()
            const href = a.pathname + a.search + a.hash
            confirmLeave().then((ok) => ok && router.push(href))
        }
        window.addEventListener("beforeunload", warn)
        document.addEventListener("click", onClick, true)
        return () => {
            window.removeEventListener("beforeunload", warn)
            document.removeEventListener("click", onClick, true)
        }
    }, [dirty, router])

    const leave = useCallback(
        async (href: string) => {
            if (!dirty || (await confirmLeave())) router.push(href)
        },
        [dirty, router]
    )

    const trackProps = { onInputCapture: onFirstInput, onPointerDownCapture: onFirstInput, onKeyDownCapture: onFirstInput }
    return { dirty, leave, trackProps }
}
