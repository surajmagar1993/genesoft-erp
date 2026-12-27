"use client"

import { useEffect, useSyncExternalStore } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { GA_ID } from "@/lib/features"

const KEY = "site-analytics"
const CHANGED = "site-analytics-changed"
type Choice = "yes" | "no" | null

type GtagWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void } & Record<string, unknown>
const win = () => window as unknown as GtagWindow

function readChoice(): Choice {
    try {
        const v = localStorage.getItem(KEY)
        return v === "yes" || v === "no" ? v : null
    } catch {
        return "no" // storage blocked: the answer couldn't be kept, so don't ask or measure
    }
}
function saveChoice(v: Choice) {
    try {
        if (v) localStorage.setItem(KEY, v)
        else localStorage.removeItem(KEY)
    } catch { /* storage blocked: readChoice says no */ }
    window.dispatchEvent(new Event(CHANGED))
}
function subscribe(onChange: () => void) {
    window.addEventListener(CHANGED, onChange)
    window.addEventListener("storage", onChange)
    return () => {
        window.removeEventListener(CHANGED, onChange)
        window.removeEventListener("storage", onChange)
    }
}

function loadGoogle() {
    const w = win()
    if (w.gtag) return
    w.dataLayer = []
    // Google's snippet: it reads the raw `arguments` object, not an array
    w.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        w.dataLayer!.push(arguments)
    }
    w.gtag("consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" })
    w.gtag("js", new Date())
    w.gtag("config", GA_ID, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false })
    const s = document.createElement("script")
    s.async = true
    s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`
    document.head.append(s)
}

function deleteGoogleCookies() {
    const domains = ["", ...location.hostname.split(".").map((_, i, parts) => `; domain=.${parts.slice(i).join(".")}`)]
    for (const name of document.cookie.split("; ").map((c) => c.split("=")[0]).filter((n) => n.startsWith("_ga"))) {
        for (const domain of domains) document.cookie = `${name}=; max-age=0; path=/${domain}`
    }
}

/**
 * Google Analytics for the public website, only after "Allow". Never in the app or the customer portal
 * (this sits in the website's layout) and never on the games pages, which children visit.
 */
export function Analytics() {
    const pathname = usePathname()
    const choice = useSyncExternalStore<Choice | "server">(subscribe, readChoice, () => "server")
    const childrensPage = pathname.startsWith("/games")

    useEffect(() => {
        const off = `ga-disable-${GA_ID}`
        if (choice === "no") deleteGoogleCookies()
        if (choice !== "yes" || childrensPage) return
        loadGoogle()
        win()[off] = false
        // The path only: addresses can carry what someone typed or a message
        // ("set", so the events Google's script sends by itself, such as time on page, get the same address)
        win().gtag!("set", { page_location: location.origin + pathname, page_title: document.title })
        win().gtag!("event", "page_view")
        // The script stays loaded when the visitor moves on to the app or a games page: silence it there
        return () => {
            win()[off] = true
        }
    }, [choice, childrensPage, pathname])

    if (choice !== null || childrensPage) return null
    const button = "min-h-11 flex-1 rounded-[10px] border border-s-border-strong px-4 text-sm font-semibold text-s-ink hover:bg-s-band"
    return (
        <section
            aria-label="Cookie choice"
            className="fixed inset-x-4 bottom-[88px] z-40 rounded-[14px] border border-s-border bg-s-card p-4 shadow-lg shadow-black/15 md:right-auto md:bottom-6 md:left-6 md:w-96"
        >
            <p className="text-sm leading-relaxed">
                May we use Google Analytics cookies to count visits and see which pages help? The website works the same either way.{" "}
                <Link href="/cookie-policy" className="text-s-orange-text underline">Cookie Policy</Link>
            </p>
            <div className="mt-3 flex gap-2.5">
                <button type="button" className={button} onClick={() => saveChoice("no")}>No thanks</button>
                <button type="button" className={button} onClick={() => saveChoice("yes")}>Allow</button>
            </div>
        </section>
    )
}

/** Footer link that asks again, so a choice can be changed as easily as it was made */
export function CookieSettingsButton() {
    return <button type="button" onClick={() => saveChoice(null)} className="hover:text-white">Cookie settings</button>
}
