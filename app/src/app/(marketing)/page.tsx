import Link from "next/link"
import { ArrowRight, Check } from "lucide-react"
import { SITE_CONTAINER } from "@/components/marketing/container"
import { ServiceIcon } from "@/components/marketing/service-icon"
import { Eyebrow, H1, H2, Lead, ProcessSteps, SiteButton } from "@/components/marketing/ui"
import { whatsappHref } from "@/lib/constants/platform"
import { getPageContent, getPublishedItems, getServiceShorts, getSiteSettings, list, text } from "@/lib/site-cms"
import { GameFeature } from "@/components/marketing/game-feature"
import { PortfolioCard } from "@/components/marketing/portfolio-card"
import { PROCESS, SERVICES, WHY_US } from "@/lib/site-content"
import { pageMeta } from "@/lib/seo"
import { JsonLd } from "@/components/marketing/json-ld"
import { appUrl } from "@/lib/app-url"
import { organizationLd } from "@/lib/structured-data"

export async function generateMetadata() {
    const site = await getSiteSettings()
    return pageMeta({ title: site.seoTitle, description: site.seoDescription, path: "/" })
}

export default async function HomePage() {
    const [site, home, clients, stats, testimonials, work, games] = await Promise.all([
        getSiteSettings(),
        getPageContent("page:home"),
        getPublishedItems("client"),
        getPublishedItems("stat"),
        getPublishedItems("testimonial"),
        getPublishedItems("portfolio"),
        getPublishedItems("game"),
    ])
    const shorts = await getServiceShorts(SERVICES.map((s) => s.slug))
    const quote = testimonials[0]
    return (
        <>
            <JsonLd data={organizationLd(appUrl(), site)} />
            {/* Hero */}
            <section className={`${SITE_CONTAINER} grid items-center gap-12 py-16 md:py-24 lg:grid-cols-2 xl:gap-20 2xl:py-28`}>
                <div className="s-reveal flex flex-col gap-6">
                    {text(home.eyebrow) && <Eyebrow>{text(home.eyebrow)}</Eyebrow>}
                    <H1 className="xl:text-[64px]">{text(home.heading)}</H1>
                    <Lead className="max-w-[600px]">{text(home.lead)}</Lead>
                    <div className="flex flex-col gap-3 sm:flex-row">
                        <SiteButton href="/contact">Get a quote</SiteButton>
                        <SiteButton href="/erp" variant="secondary">Explore Genesoft ERP</SiteButton>
                    </div>
                    <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-s-muted">
                        {list(home.points).slice(0, 3).map((t) => (
                            <li key={t} className="flex items-center gap-1.5">
                                <Check className="h-4 w-4 text-s-orange-text" aria-hidden="true" /> {t}
                            </li>
                        ))}
                    </ul>
                </div>

                {/* The moment: an invoice for Genesoft's own support work, as Genesoft ERP prints it (sample data) */}
                <div className="rounded-2xl border border-black/5 bg-[#FBFAF8] p-5 md:p-8 text-[#3D3B38] tabular-nums shadow-xl shadow-black/10" aria-hidden="true">
                    <div className="flex items-start justify-between border-b border-[#E7E2DA] pb-4">
                        <div>
                            <p className="text-sm font-medium text-[#AC5009]">Tax invoice</p>
                            <p className="mt-1 font-mono text-sm text-[#1F1E1D]">INV-2026-0042</p>
                        </div>
                        <span className="rounded-full bg-[#E3F2EA] px-2.5 py-1 text-xs font-semibold text-[#1E7A4B]">Paid</span>
                    </div>
                    <div className="space-y-3 py-4 text-sm">
                        <div className="flex justify-between"><span>Annual maintenance contract</span><span className="font-semibold text-[#1F1E1D]">₹48,000.00</span></div>
                        <div className="flex justify-between"><span>On-site support visits (4)</span><span className="font-semibold text-[#1F1E1D]">₹12,000.00</span></div>
                    </div>
                    <div className="space-y-1.5 border-t border-[#E7E2DA] pt-4 text-sm">
                        <div className="flex justify-between text-[#6B6762]"><span>CGST 9%</span><span>₹5,400.00</span></div>
                        <div className="flex justify-between text-[#6B6762]"><span>SGST 9%</span><span>₹5,400.00</span></div>
                        <div className="flex justify-between pt-2 text-base font-semibold text-[#1F1E1D]"><span>Total</span><span>₹70,800.00</span></div>
                    </div>
                    <p className="mt-4 text-xs text-[#6B6762]">Sample invoice made in Genesoft ERP. Outside India it shows one VAT or GST line.</p>
                </div>
            </section>

            {/* Services */}
            <section className="bg-s-band py-14 md:py-24">
                <div className={`${SITE_CONTAINER} flex flex-col gap-10`}>
                    <div className="flex flex-wrap items-end justify-between gap-4">
                        <div className="flex max-w-2xl flex-col gap-2.5">
                            <Eyebrow>What we do</Eyebrow>
                            <H2>Four services, one team</H2>
                        </div>
                        <Link href="/services" className="font-medium text-s-orange-text hover:underline">All services →</Link>
                    </div>
                    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
                        {SERVICES.map((s) => (
                            <Link
                                key={s.slug}
                                href={`/services/${s.slug}`}
                                className="group flex flex-col gap-3.5 rounded-2xl border border-s-border bg-s-card p-5 transition-colors hover:border-s-border-strong"
                            >
                                <ServiceIcon name={s.icon} className="h-5 w-5 text-s-muted" />
                                <span className="font-display text-xl font-semibold text-s-ink">{s.name}</span>
                                <span className="leading-relaxed text-s-text">{shorts[s.slug] || s.short}</span>
                                <span className="mt-auto font-medium text-s-orange-text">{s.slug === "it-rentals" ? "Get a quote" : "Explore"} →</span>
                            </Link>
                        ))}
                    </div>
                </div>
            </section>

            {/* Genesoft ERP */}
            <section className="py-14 md:py-24">
                <div className={SITE_CONTAINER}>
                    <div className="grid items-center gap-10 rounded-[28px] bg-s-charcoal p-6 text-[#D9D4CC] md:p-10 lg:grid-cols-2">
                        <div className="flex flex-col gap-5">
                            <span className="text-sm font-medium text-[#F6A55C]">Our product</span>
                            <h2 className="text-balance font-display text-3xl font-semibold leading-tight text-[#F6F3EE] xl:text-[44px]">Genesoft ERP: sales, stock and accounts in one place</h2>
                            <p className="text-lg leading-relaxed">
                                CRM, invoicing, inventory, accounting, HR and payroll, with GST, VAT or sales tax for your country. Try it free for 15 days, no card needed.
                            </p>
                            <div className="mt-1 flex flex-col gap-3 sm:flex-row">
                                <Link href="/register" className="inline-flex h-[52px] items-center justify-center rounded-[10px] bg-[#F28C33] px-6 font-semibold text-s-on-orange transition-[filter] hover:brightness-95">
                                    Start free trial
                                </Link>
                                <Link href="/erp" className="inline-flex h-[52px] items-center justify-center gap-2 rounded-[10px] border border-[#55514B] px-6 font-semibold text-[#F6F3EE] transition-colors hover:bg-white/5">
                                    Learn more<span className="sr-only"> about Genesoft ERP</span> <ArrowRight className="h-4 w-4" aria-hidden="true" />
                                </Link>
                            </div>
                        </div>
                        <ul className="flex flex-col">
                            {["Quotes, orders and invoices", "Stock across warehouses", "GST, VAT or sales tax for your country", "Accounts and bank reconciliation", "HR, leave and payroll", "Team roles per module"].map((t) => (
                                <li key={t} className="flex items-center gap-3 border-b border-[#ffffff1a] py-3.5 last:border-b-0">
                                    <Check className="h-4 w-4 shrink-0 text-[#F6A55C]" aria-hidden="true" /> {t}
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            </section>

            {/* The first game in Super Admin → Website → Games, once one is published */}
            {games[0] && (
                <section className="pb-14 md:pb-24">
                    <div className={`${SITE_CONTAINER} flex flex-col items-start gap-6`}>
                        <GameFeature item={games[0]} />
                        {games.length > 1 && <SiteButton href="/games" variant="secondary">See all our games</SiteButton>}
                    </div>
                </section>
            )}

            {/* Why us */}
            <section className="pb-14 md:pb-24">
                <div className={`${SITE_CONTAINER} grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] xl:gap-16`}>
                    <div className="flex flex-col gap-3">
                        <Eyebrow>Why Genesoft</Eyebrow>
                        <H2 className="leading-tight">A partner for the whole job, not just one part</H2>
                    </div>
                    <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
                        {WHY_US.map((w) => (
                            <div key={w.title} className="flex flex-col gap-2">
                                <h3 className="font-display text-xl font-semibold text-s-ink">{w.title}</h3>
                                <p className="leading-relaxed">{w.text}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Process */}
            <section className="bg-s-band py-14 md:py-20">
                <div className={`${SITE_CONTAINER} flex flex-col gap-9`}>
                    <H2>How we work</H2>
                    <ProcessSteps steps={PROCESS} />
                </div>
            </section>

            {/* Recent work: only published, client-approved case studies */}
            {work.length > 0 && (
                <section className="py-14 md:py-20">
                    <div className={`${SITE_CONTAINER} flex flex-col gap-9`}>
                        <div className="flex flex-wrap items-end justify-between gap-4">
                            <H2>Recent work</H2>
                            <Link href="/portfolio" className="font-medium text-s-orange-text hover:underline">View portfolio →</Link>
                        </div>
                        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                            {work.slice(0, 3).map((w) => (
                                <PortfolioCard key={w.id} item={w} />
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* Proof: only confirmed clients, numbers and testimonials */}
            {(clients.length > 0 || stats.length > 0 || quote) && (
                <section className="bg-s-band py-14 md:py-20">
                    <div className={`${SITE_CONTAINER} flex flex-col gap-10`}>
                        <H2 className="text-center">Trusted by businesses like yours</H2>
                        {clients.length > 0 && (
                            <ul className="flex flex-wrap items-center justify-center gap-x-10 gap-y-6">
                                {clients.map((c) => (
                                    <li key={c.id}>
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={text(c.data.logo)} alt={text(c.data.name)} className="h-12 max-w-[160px] object-contain opacity-80 transition-opacity hover:opacity-100 dark:rounded-md dark:bg-white dark:p-1.5" />
                                    </li>
                                ))}
                            </ul>
                        )}
                        {stats.length > 0 && (
                            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                                {stats.slice(0, 4).map((st) => (
                                    <div key={st.id} className="flex flex-col-reverse items-center gap-1 rounded-2xl bg-s-card p-5 text-center">
                                        <dt className="text-s-muted">{text(st.data.label)}</dt>
                                        <dd className="font-display text-4xl font-semibold tabular-nums text-s-ink">{text(st.data.value)}</dd>
                                    </div>
                                ))}
                            </dl>
                        )}
                        {quote && (
                            <figure className="mx-auto flex max-w-3xl flex-col gap-4 rounded-[20px] border border-s-border bg-s-card p-6">
                                <blockquote className="text-xl leading-relaxed text-s-ink">&ldquo;{text(quote.data.quote)}&rdquo;</blockquote>
                                <figcaption className="text-sm text-s-muted">
                                    {[text(quote.data.name), text(quote.data.role), text(quote.data.company)].filter(Boolean).join(", ")}
                                </figcaption>
                            </figure>
                        )}
                    </div>
                </section>
            )}

            {/* IT rentals band */}
            <section className="py-14 md:py-20">
                <div className={`${SITE_CONTAINER} grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_auto]`}>
                    <div className="flex flex-col gap-2">
                        <h2 className="font-display text-2xl font-semibold text-s-ink md:text-3xl">Need laptops or servers for a project?</h2>
                        <p className="text-lg">Rent them for a week, a month or a year, delivered and set up for you.</p>
                    </div>
                    <SiteButton href="/services/it-rentals" variant="secondary">See IT Rentals</SiteButton>
                </div>
            </section>

            {/* Closing call to action */}
            <section className="pb-14 md:pb-24">
                <div className={SITE_CONTAINER}>
                    <div className="flex flex-col items-start justify-between gap-8 rounded-[28px] border border-s-border bg-s-card p-6 md:p-10 lg:flex-row lg:items-center">
                        <div className="flex max-w-2xl flex-col gap-2.5">
                            <h2 className="font-display text-3xl font-semibold leading-tight text-s-ink xl:text-4xl">Tell us what you need</h2>
                            <p className="text-lg leading-relaxed">Software, marketing, equipment or support: send a short note and we&apos;ll reply within one working day.</p>
                        </div>
                        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
                            <SiteButton href="/contact">Get a quote</SiteButton>
                            <SiteButton href={whatsappHref(site.whatsapp, "Hello Genesoft Infotech, I'd like a quote.")} external variant="secondary">WhatsApp us</SiteButton>
                        </div>
                    </div>
                </div>
            </section>
        </>
    )
}
