import Link from "next/link"
import { notFound } from "next/navigation"
import { SITE_CONTAINER } from "@/components/marketing/container"
import { BlockView } from "@/components/marketing/legal-page"
import { H1 } from "@/components/marketing/ui"
import { gamePrivacyReady } from "@/lib/games"
import { parseLegal } from "@/lib/legal-markdown"
import { getPublishedItem, text } from "@/lib/site-cms"
import { pageMeta } from "@/lib/seo"

type Props = { params: Promise<{ slug: string }> }

async function readyGame(slug: string) {
    const game = await getPublishedItem("game", slug)
    return game && gamePrivacyReady(game.data) ? game.data : null
}

export async function generateMetadata({ params }: Props) {
    const { slug } = await params
    const d = await readyGame(slug)
    return d ? pageMeta({ title: `${text(d.title)} privacy policy | Genesoft Infotech`, description: `What ${text(d.title)} does with your information, and how to have it deleted.`, path: `/games/${slug}/privacy` }) : {}
}

/** The privacy policy address given to Google Play and the App Store. Doesn't exist until the policy is finished. */
export default async function GamePrivacyPage({ params }: Props) {
    const { slug } = await params
    const d = await readyGame(slug)
    if (!d) notFound()
    return (
        <article className={`${SITE_CONTAINER} flex flex-col gap-10 py-14 md:py-20`}>
            <header className="flex max-w-4xl flex-col gap-3">
                <nav aria-label="Breadcrumb" className="text-sm text-s-muted">
                    <Link href="/games" className="hover:text-s-ink">Games</Link> / <Link href={`/games/${slug}`} className="hover:text-s-ink">{text(d.title)}</Link> / <span className="font-semibold text-s-ink">Privacy policy</span>
                </nav>
                <H1 className="md:text-4xl xl:text-5xl">{text(d.title)} privacy policy</H1>
                <p className="text-sm text-s-muted">Last updated: {text(d.privacyDate)}</p>
            </header>
            <div className="max-w-3xl space-y-10">
                {parseLegal(text(d.privacy)).map((s) => (
                    <section key={s.id} id={s.id} className="scroll-mt-28">
                        <h2 className="text-xl font-semibold text-s-ink">{s.title}</h2>
                        <div className="mt-3 space-y-3 leading-relaxed [&_a]:text-s-orange-text [&_a]:underline [&_a]:underline-offset-2 [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-s-ink [&_ul]:space-y-1.5">
                            {s.blocks.map((b, i) => (
                                <BlockView key={i} b={b} />
                            ))}
                        </div>
                    </section>
                ))}
            </div>
        </article>
    )
}
