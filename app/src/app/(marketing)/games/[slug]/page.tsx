import Link from "next/link"
import { notFound } from "next/navigation"
import { Check } from "lucide-react"
import { SITE_CONTAINER } from "@/components/marketing/container"
import { gameStage } from "@/components/marketing/game-feature"
import { JsonLd } from "@/components/marketing/json-ld"
import { H1, H2, SiteButton } from "@/components/marketing/ui"
import { appUrl } from "@/lib/app-url"
import { PLATFORM, telHref } from "@/lib/constants/platform"
import { GAME_SCREENSHOTS, gamePrivacyReady } from "@/lib/games"
import { getPublishedItem, getSiteSettings, list, text } from "@/lib/site-cms"
import { pageMeta } from "@/lib/seo"
import { gameLd } from "@/lib/structured-data"

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props) {
    const { slug } = await params
    const game = await getPublishedItem("game", slug)
    return game ? pageMeta({ title: `${text(game.data.title)} | Genesoft Infotech`, description: text(game.data.tagline), path: `/games/${slug}`, image: text(game.data.cover) || null }) : {}
}

/** One game: what it is, where to get it, and the support details the App Store's Support URL must show. */
export default async function GamePage({ params }: Props) {
    const { slug } = await params
    const [game, site] = await Promise.all([getPublishedItem("game", slug), getSiteSettings()])
    if (!game) notFound()
    const d = game.data
    const title = text(d.title)
    const play = text(d.playUrl), apple = text(d.appStoreUrl)
    const shots = GAME_SCREENSHOTS.map((n) => text(d[n])).filter(Boolean)
    const features = list(d.features)
    const support = text(d.supportEmail) || site.email
    const facts = [
        ["Made for", text(d.platforms)],
        ["Type of game", text(d.genre)],
        ["Age rating", text(d.ageRating)],
        ["Price", text(d.price)],
        ["Developer", PLATFORM.legalName],
    ].filter(([, v]) => v)

    return (
        <article className={`${SITE_CONTAINER} flex flex-col gap-12 py-14 md:gap-16 md:py-20`}>
            <JsonLd data={gameLd(appUrl(), { slug, title, tagline: text(d.tagline), platforms: text(d.platforms), genre: text(d.genre), image: text(d.cover) || text(d.icon), storeUrls: [play, apple].filter(Boolean) })} />
            <header className="flex flex-col gap-6">
                <nav aria-label="Breadcrumb" className="text-sm text-s-muted">
                    <Link href="/games" className="hover:text-s-ink">Games</Link> / <span className="font-semibold text-s-ink">{title}</span>
                </nav>
                <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
                    {text(d.icon) && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={text(d.icon)} alt="" width={128} height={128} className="h-24 w-24 shrink-0 rounded-[22px] object-cover md:h-32 md:w-32 md:rounded-[28px]" />
                    )}
                    <div className="flex flex-col gap-3">
                        <H1>{title}</H1>
                        <p className="max-w-3xl text-xl leading-relaxed">{text(d.tagline)}</p>
                        <p className="font-semibold text-s-ink">{gameStage(d)}</p>
                    </div>
                </div>
                {(play || apple || text(d.trailer)) && (
                    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                        {play && <SiteButton href={play} external>Get it on Google Play</SiteButton>}
                        {apple && <SiteButton href={apple} external variant={play ? "secondary" : "primary"}>Download on the App Store</SiteButton>}
                        {text(d.trailer) && <SiteButton href={text(d.trailer)} external variant="secondary">Watch the trailer</SiteButton>}
                    </div>
                )}
            </header>

            {text(d.cover) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={text(d.cover)} alt="" fetchPriority="high" className="aspect-[16/9] w-full rounded-[24px] border border-s-border object-cover" />
            )}

            <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:gap-16">
                <div className="flex max-w-3xl flex-col gap-8">
                    {text(d.about) && (
                        <section className="flex flex-col gap-3">
                            <H2>About the game</H2>
                            <p className="whitespace-pre-line text-lg leading-relaxed">{text(d.about)}</p>
                        </section>
                    )}
                    {features.length > 0 && (
                        <section className="flex flex-col gap-3">
                            <H2>What&apos;s in it</H2>
                            <ul className="flex flex-col gap-2.5 text-lg">
                                {features.map((f, i) => (
                                    <li key={i} className="flex items-start gap-3"><Check className="mt-1.5 h-4 w-4 shrink-0 text-s-orange-text" aria-hidden="true" /> {f}</li>
                                ))}
                            </ul>
                        </section>
                    )}
                    <section id="support" className="flex scroll-mt-28 flex-col gap-3">
                        <H2>Player support</H2>
                        <p className="text-lg leading-relaxed">
                            For help with {title} or to report a problem, email{" "}
                            <a href={`mailto:${support}?subject=${encodeURIComponent(title)}`} className="font-semibold text-s-orange-text hover:underline">{support}</a> or call{" "}
                            <a href={telHref(site.phone)} className="font-semibold text-s-orange-text hover:underline">{site.phone}</a>.
                        </p>
                        <p>{PLATFORM.legalName}, {site.addressLine1}, {site.addressLine2}</p>
                        {gamePrivacyReady(d) && (
                            <p className="flex flex-wrap gap-x-6 gap-y-2 font-semibold">
                                <Link href={`/games/${slug}/privacy`} className="text-s-orange-text hover:underline">Privacy policy</Link>
                                <Link href={`/games/${slug}/privacy#delete-data`} className="text-s-orange-text hover:underline">Delete your data</Link>
                            </p>
                        )}
                    </section>
                </div>
                <dl className="self-start divide-y divide-s-border border-y border-s-border">
                    {facts.map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-6 py-3.5">
                            <dt className="text-s-muted">{k}</dt>
                            <dd className="text-right font-semibold text-s-ink">{v}</dd>
                        </div>
                    ))}
                </dl>
            </div>

            {shots.length > 0 && (
                <section aria-labelledby="screens" className="flex flex-col gap-5">
                    <H2><span id="screens">Screenshots</span></H2>
                    <ul tabIndex={0} aria-label={`${title} screenshots, scroll sideways for more`} className="flex snap-x items-start gap-4 overflow-x-auto pb-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-s-orange">
                        {shots.map((src, i) => (
                            <li key={i} className="shrink-0 snap-start">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={src} alt={`${title} screenshot ${i + 1} of ${shots.length}`} loading="lazy" className="h-auto max-h-[420px] w-auto max-w-[80vw] rounded-2xl border border-s-border md:max-h-[520px] lg:max-w-[720px]" />
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </article>
    )
}
