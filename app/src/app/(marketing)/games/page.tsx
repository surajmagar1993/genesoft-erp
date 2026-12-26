import { SITE_CONTAINER } from "@/components/marketing/container"
import { GameFeature } from "@/components/marketing/game-feature"
import { H1, Lead, SiteButton } from "@/components/marketing/ui"
import { getPageContent, getPublishedItems, text } from "@/lib/site-cms"
import { pageMeta } from "@/lib/seo"

export const metadata = pageMeta({
    title: "Games | Genesoft Infotech",
    description: "Mobile games made by Genesoft Infotech: what we're working on, player support and privacy policies.",
    path: "/games",
})

/** Our own games, from Super Admin → Website → Games (published and confirmed only). */
export default async function GamesPage() {
    const [page, games] = await Promise.all([getPageContent("page:games"), getPublishedItems("game")])
    return (
        <>
            <section className={`${SITE_CONTAINER} flex flex-col gap-5 py-16 md:py-20`}>
                <H1>{text(page.heading)}</H1>
                <Lead className="max-w-3xl">{text(page.lead)}</Lead>
            </section>
            {games.length > 0 && (
                <section className={`${SITE_CONTAINER} flex flex-col gap-6 pb-14 md:pb-20`}>
                    {games.map((g) => (
                        <GameFeature key={g.id} item={g} />
                    ))}
                </section>
            )}
            <section className={`${SITE_CONTAINER} flex flex-col items-start gap-4 pb-14 md:pb-24`}>
                <h2 className="font-display text-2xl font-semibold text-s-ink">Questions about our games?</h2>
                <p className="max-w-2xl text-lg">Players, press and partners can write to us. We reply within one working day.</p>
                <SiteButton href="/contact?topic=Games">Contact us</SiteButton>
            </section>
        </>
    )
}
