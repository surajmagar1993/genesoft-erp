"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { Clock, X } from "lucide-react"

export type PlanBannerData =
    | { kind: "trial-ending"; days: number }
    | { kind: "trial-ended" }
    | { kind: "renew"; by: string }

const KEY = "plan-banner-dismissed"
const today = () => new Date().toISOString().slice(0, 10)

/** Trial ending / ended, or a paid plan waiting for renewal; closed for the rest of the day */
export function PlanBanner({ banner }: { banner: PlanBannerData }) {
    const stamp = `${banner.kind}:${today()}`
    const [hidden, setHidden] = useState(true)
    useEffect(() => {
        let closed = false
        try {
            closed = window.localStorage.getItem(KEY) === stamp
        } catch {
            // storage blocked: it shows again next time
        }
        // eslint-disable-next-line react-hooks/set-state-in-effect -- read from the browser after hydration
        setHidden(closed)
    }, [stamp])
    if (hidden) return null

    const text =
        banner.kind === "trial-ending"
            ? `Your free trial ends in ${banner.days} ${banner.days === 1 ? "day" : "days"}. Choose a plan to keep the modules you use.`
            : banner.kind === "trial-ended"
            ? "Your free trial has ended and you're on the Free plan. Your data is kept; choose a plan to get the other modules back."
            : `Your plan's renewal is due. Renew by ${new Date(banner.by).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })} to keep it; after that the business moves to the Free plan.`

    return (
        <div role="status" className="mb-4 p-3 rounded-lg bg-warning-tint border border-warning/20 text-warning text-sm font-medium flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                <span className="flex items-start gap-2">
                    <Clock className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{text}</span>
                </span>
                <Link href={banner.kind === "renew" ? "/settings?tab=billing" : "/settings/plans"} className="underline underline-offset-2">
                    {banner.kind === "renew" ? "Renew now" : "Choose a plan"}
                </Link>
            </div>
            <button
                type="button"
                onClick={() => {
                    setHidden(true)
                    try {
                        window.localStorage.setItem(KEY, stamp)
                    } catch {
                        // storage blocked
                    }
                }}
                className="shrink-0 rounded p-1.5 text-current opacity-70 hover:opacity-100"
                aria-label="Close this reminder for today"
                title="Close for today"
            >
                <X className="h-4 w-4" aria-hidden="true" />
            </button>
        </div>
    )
}
