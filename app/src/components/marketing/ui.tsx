import Link from "next/link"
import { cn } from "@/lib/utils"

/**
 * Small building blocks for the public website, all on the .site tokens
 * (globals.css) so they work in light and dark. Buttons: one orange primary
 * per group, with dark text (white on this orange is too faint).
 */
type Variant = "primary" | "secondary"

const VARIANTS: Record<Variant, string> = {
    primary: "bg-s-orange text-s-on-orange font-semibold hover:brightness-95",
    secondary: "border border-s-border-strong text-s-ink font-semibold hover:bg-s-band",
}

export function SiteButton({
    href,
    variant = "primary",
    className,
    children,
    external,
}: {
    href: string
    variant?: Variant
    className?: string
    children: React.ReactNode
    external?: boolean
}) {
    const cls = cn(
        "inline-flex h-[52px] items-center justify-center gap-2 rounded-[10px] px-6 text-base transition-[color,background-color,border-color,filter] duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-s-orange focus-visible:ring-offset-2",
        VARIANTS[variant],
        className
    )
    return external ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
            {children}
        </a>
    ) : (
        <Link href={href} className={cls}>
            {children}
        </Link>
    )
}

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
    return <span className={cn("text-sm font-medium text-s-orange-text", className)}>{children}</span>
}

export function H1({ children, className }: { children: React.ReactNode; className?: string }) {
    return <h1 className={cn("text-balance font-display text-4xl font-semibold leading-[1.08] tracking-tight text-s-ink md:text-5xl xl:text-6xl", className)}>{children}</h1>
}

export function H2({ children, className }: { children: React.ReactNode; className?: string }) {
    return <h2 className={cn("text-balance font-display text-3xl font-semibold tracking-tight text-s-ink xl:text-4xl", className)}>{children}</h2>
}

export function Lead({ children, className }: { children: React.ReactNode; className?: string }) {
    return <p className={cn("text-lg leading-relaxed text-s-text xl:text-xl", className)}>{children}</p>
}

/** "How we work" steps: numbered in mono, separated by hairlines (home and services pages) */
export function ProcessSteps({ steps }: { steps: { title: string; text: string }[] }) {
    return (
        <ol className="grid grid-cols-2 gap-x-6 gap-y-6 md:gap-x-8 md:gap-y-8 lg:grid-cols-3 xl:grid-cols-6">
            {steps.map((p, i) => (
                <li key={p.title} className="flex flex-col gap-2 border-t border-s-border pt-4">
                    <span className="font-mono text-sm tabular-nums text-s-muted">{String(i + 1).padStart(2, "0")}</span>
                    <span className="font-display font-semibold text-s-ink">{p.title}</span>
                    <span className="text-sm leading-relaxed">{p.text}</span>
                </li>
            ))}
        </ol>
    )
}

/** Form field classes */
export const fieldClass =
    "h-[46px] w-full rounded-[10px] border border-s-border-strong bg-s-card px-3.5 text-[15px] text-s-ink placeholder:text-s-muted focus:border-s-orange focus:outline-none focus:ring-2 focus:ring-s-orange/30"
export const textareaClass =
    "w-full rounded-[10px] border border-s-border-strong bg-s-card px-3.5 py-3 text-[15px] text-s-ink placeholder:text-s-muted focus:border-s-orange focus:outline-none focus:ring-2 focus:ring-s-orange/30"
export const labelClass = "flex flex-col gap-1.5 text-sm font-semibold text-s-ink"
