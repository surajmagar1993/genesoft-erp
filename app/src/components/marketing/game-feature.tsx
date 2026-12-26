import { Gamepad2 } from "lucide-react"
import { SiteButton } from "@/components/marketing/ui"
import { text, type PublicItem } from "@/lib/site-cms"

/** "In development for Android and iOS" */
export function gameStage(d: PublicItem["data"]): string {
    return `${text(d.status)} ${text(d.status) === "Out now" ? "on" : "for"} ${text(d.platforms)}`
}

/** One of our games as a wide panel (Games page and Home). */
export function GameFeature({ item }: { item: PublicItem }) {
    const d = item.data
    const picture = text(d.cover) || text(d.icon)
    return (
        <article className="grid w-full overflow-hidden rounded-[28px] border border-s-border bg-s-card md:grid-cols-2">
            <div className="flex min-w-0 flex-col items-start justify-center gap-4 p-6 md:p-10">
                <h2 className="text-balance font-display text-3xl font-semibold leading-tight text-s-ink xl:text-4xl">{text(d.title)}</h2>
                <p className="text-lg leading-relaxed">{text(d.tagline)}</p>
                <p className="font-semibold text-s-ink">{gameStage(d)}</p>
                <SiteButton href={`/games/${item.slug}`} variant="secondary" className="mt-2">About {text(d.title)}</SiteButton>
            </div>
            <div className="order-first flex aspect-[16/9] items-center justify-center bg-s-band md:order-none md:aspect-auto md:min-h-[300px]">
                {picture ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={picture} alt="" className={text(d.cover) ? "h-full w-full object-cover" : "h-32 w-32 rounded-[28px]"} />
                ) : (
                    <Gamepad2 className="h-16 w-16 text-s-muted" strokeWidth={1.25} aria-hidden="true" />
                )}
            </div>
        </article>
    )
}
