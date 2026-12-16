import Link from "next/link"
import { ArrowRight, Boxes, CalendarClock, ChevronDown, FileText, IndianRupee, PackageCheck, Repeat, Wallet } from "lucide-react"
import { SITE_CONTAINER } from "@/components/marketing/container"
import { Button } from "@/components/ui/button"
import { pageMeta } from "@/lib/seo"

const DESCRIPTION =
    "Genesoft ERP for rental businesses: rental invoices that list every serial number, monthly billing for long hires, returns with damage and late fees, and security deposits kept in your accounts."

export const metadata = pageMeta({
    title: "Rental management software with GST invoices | Genesoft ERP",
    description: DESCRIPTION,
    path: "/erp/rentals",
})

// Rentals come with the Professional plan (owner decision 2026-12-07; Admin → Pricing & Plans → Limits & modules)
const PLAN = "Professional"
const DEMO = `/contact?topic=${encodeURIComponent("Genesoft ERP for Rentals")}`

const FLOW = [
    { icon: Boxes, title: "Add what you rent", text: "Laptops, projectors, tools or machines, one unit per serial number. Paste or upload a list of serials, or make units from the items already in your stock." },
    { icon: FileText, title: "Rent it on an invoice", text: "Choose a model and a quantity: 20 laptops take 20 free units and print their serial numbers on the invoice. Scan a serial to pick a particular unit. A unit out on rent can't be booked twice." },
    { icon: Repeat, title: "Bill the next month", text: "While units are still out, one click makes the next month's invoice for the units the customer still has, with the same serials. Units that came back drop off it." },
    { icon: PackageCheck, title: "Take it back", text: "Scan the serials coming back and note each unit's condition. Late and damage fees go on one charges invoice, and damaged units go to maintenance." },
]

const DAILY = [
    { icon: CalendarClock, title: "What's out and due back", text: "Every unit on rent by customer and serial number, what is due back this week and what is overdue." },
    { icon: Wallet, title: "Deposits you hold", text: "Deposits sit in your accounts as money owed back, not as income. Keep part against unpaid charges and refund the rest." },
    { icon: IndianRupee, title: "Money owed", text: "Unpaid rental invoices, payments received and what each customer owes, in the same place as the rest of your sales." },
]

const FAQ = [
    { q: "Which plan includes rentals?", a: `Rentals come with the ${PLAN} plan. The 15-day free trial includes them too, and no card is needed to start.` },
    { q: "Can it bill a long rental every month?", a: "Yes. Each rental invoice covers a month, a week or the days you choose. When it ends, Bill next period makes the next invoice for the units still out, with the same serials and rates." },
    { q: "My CA uses Tally. Is that a problem?", a: "No. Finance → Export to Tally gives your CA two files for TallyPrime, ledgers and vouchers for any period, with each customer's open invoices, so their books match yours." },
    { q: "Do I enter my stock twice?", a: "No. Rental units can be made from the items in your stock list, one unit per piece in stock, and a unit out on rent leaves your stock until it comes back." },
    { q: "Does it work outside India?", a: "Yes. Invoices follow your country: CGST and SGST or IGST in India, one VAT line in the UAE, Saudi Arabia and the UK, GST in Australia, sales tax in the US." },
    { q: "What if I need help setting up?", a: "Book a demo and we'll walk you through adding your units, customers and first rental invoice." },
]

export default function RentalsLandingPage() {
    return (
        <>
            {/* Hero */}
            <section className="border-b border-s-border">
                <div className={`${SITE_CONTAINER} grid items-center gap-12 py-16 md:grid-cols-2 md:py-24 xl:gap-20`}>
                    <div className="space-y-6">
                        <p className="text-sm font-medium text-s-orange-text">Genesoft ERP for rental businesses</p>
                        <h1 className="text-balance text-4xl font-semibold leading-tight tracking-tight text-s-ink md:text-5xl">
                            Rental invoices with every serial number, deposits and returns, in one place
                        </h1>
                        <p className="max-w-xl text-lg leading-relaxed text-s-text">
                            Stop keeping rentals in a register. Know what is out, what is late and whose deposit you hold, and bill each rental without typing it again.
                        </p>
                        <div className="flex flex-col gap-3 sm:flex-row">
                            <Button asChild size="lg" className="bg-s-orange text-s-on-orange hover:brightness-95">
                                <Link href={DEMO}>
                                    Book a demo <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" />
                                </Link>
                            </Button>
                            <Button asChild size="lg" variant="outline" className="border-s-border-strong bg-s-card text-s-ink hover:bg-s-band">
                                <Link href="/register">Start 15-day free trial</Link>
                            </Button>
                        </div>
                        <p className="text-sm text-s-text">
                            Included in the {PLAN} plan. <Link href="/erp/pricing" className="font-medium text-s-orange-text underline-offset-4 hover:underline">See pricing</Link>
                        </p>
                    </div>

                    {/* Illustrative rental invoice: sample data, not customer data */}
                    <figure className="w-full md:justify-self-end lg:max-w-xl">
                        <div className="rounded-xl border border-s-border bg-s-card p-5 shadow-lg shadow-black/5" aria-hidden="true">
                            <div className="flex items-start justify-between border-b border-s-border pb-4">
                                <div>
                                    <p className="text-xs font-medium text-s-muted">Rental invoice</p>
                                    <p className="mt-1 font-mono text-sm text-s-ink">RNT-2026-27-0012</p>
                                </div>
                                <span className="rounded-full bg-s-band px-2.5 py-1 text-xs font-medium text-s-ink">On rent</span>
                            </div>
                            <dl className="grid grid-cols-2 gap-3 py-4 text-sm">
                                <div><dt className="text-s-muted">Period</dt><dd className="text-s-ink">1 Dec – 31 Dec 2026</dd></div>
                                <div><dt className="text-s-muted">Units out</dt><dd className="text-s-ink">12</dd></div>
                            </dl>
                            <div className="space-y-2 border-t border-s-border py-4 text-sm">
                                {[
                                    ["10 × Laptop i5, 16 GB", "₹3,000/month", "S/N: LT1001–LT1010 (10)"],
                                    ["2 × Projector 4K", "₹6,000/month", "S/N: PJ204, PJ207 (2)"],
                                ].map(([item, rate, serials]) => (
                                    <div key={item} className="text-s-text">
                                        <div className="flex justify-between">
                                            <span>{item}</span>
                                            <span className="tabular-nums text-s-ink">{rate}</span>
                                        </div>
                                        <p className="text-xs text-s-muted">{serials}</p>
                                    </div>
                                ))}
                            </div>
                            <div className="space-y-1.5 border-t border-s-border pt-4 text-sm">
                                <div className="flex justify-between text-s-text"><span>Rent for December</span><span className="tabular-nums text-s-ink">₹42,000.00</span></div>
                                <div className="flex justify-between text-s-text"><span>Security deposit held</span><span className="tabular-nums text-s-ink">₹25,000.00</span></div>
                            </div>
                        </div>
                        <figcaption className="mt-3 text-xs text-s-muted">Sample invoice with made-up figures.</figcaption>
                    </figure>
                </div>
            </section>

            {/* From booking to invoice */}
            <section aria-labelledby="flow-title" className="py-14 md:py-20">
                <div className={SITE_CONTAINER}>
                    <div className="max-w-2xl">
                        <h2 id="flow-title" className="text-3xl font-semibold tracking-tight text-s-ink">From booking to invoice</h2>
                        <p className="mt-3 text-s-text">Each rental moves through the same four steps, and every step updates the next one for you.</p>
                    </div>
                    <ol className="mt-8 grid md:mt-12 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {FLOW.map(({ icon: Icon, title, text }, i) => (
                            <li key={title} className="rounded-xl border border-s-border bg-s-card p-5">
                                <div className="flex items-center justify-between text-s-muted">
                                    <Icon className="h-5 w-5" aria-hidden="true" />
                                    <span className="text-sm tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                                </div>
                                <h3 className="mt-4 font-semibold text-s-ink">{title}</h3>
                                <p className="mt-1.5 text-sm leading-relaxed text-s-text">{text}</p>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>

            {/* Every day */}
            <section aria-labelledby="daily-title" className="border-y border-s-border bg-s-band py-14 md:py-20">
                <div className={SITE_CONTAINER}>
                    <h2 id="daily-title" className="max-w-2xl text-3xl font-semibold tracking-tight text-s-ink">What you see every morning</h2>
                    <div className="mt-8 grid md:mt-12 gap-8 md:grid-cols-3">
                        {DAILY.map(({ icon: Icon, title, text }) => (
                            <div key={title}>
                                <Icon className="h-5 w-5 text-s-muted" aria-hidden="true" />
                                <h3 className="mt-3 font-semibold text-s-ink">{title}</h3>
                                <p className="mt-1.5 text-sm leading-relaxed text-s-text">{text}</p>
                            </div>
                        ))}
                    </div>
                    <p className="mt-12 max-w-2xl text-s-text">
                        And the rest of the business sits next to it: quotes, invoices, payments, stock, purchases, expenses and your accounts, with a tax summary for any period.{" "}
                        <Link href="/erp" className="font-medium text-s-orange-text underline-offset-4 hover:underline">Everything in Genesoft ERP</Link>
                    </p>
                </div>
            </section>

            {/* FAQ */}
            <section aria-labelledby="faq-title" className="py-14 md:py-20">
                <div className={SITE_CONTAINER}>
                    <h2 id="faq-title" className="text-3xl font-semibold tracking-tight text-s-ink">Questions rental owners ask</h2>
                    <div className="mt-10 grid items-start gap-4 lg:grid-cols-2">
                        {FAQ.map((item) => (
                            <details key={item.q} className="group rounded-xl border border-s-border bg-s-card p-5">
                                <summary className="flex cursor-pointer list-none items-center gap-2 font-medium text-s-ink [&::-webkit-details-marker]:hidden">
                                    <ChevronDown className="h-4 w-4 shrink-0 -rotate-90 text-s-muted motion-safe:transition-transform group-open:rotate-0" aria-hidden="true" />
                                    {item.q}
                                </summary>
                                <p className="mt-3 pl-6 text-sm leading-relaxed text-s-text">{item.a}</p>
                            </details>
                        ))}
                    </div>
                </div>
            </section>

            {/* Closing */}
            <section className={`${SITE_CONTAINER} pb-14 md:pb-20`}>
                <div className="rounded-2xl border border-s-border bg-s-card px-6 py-14 text-center md:px-12">
                    <h2 className="text-3xl font-semibold tracking-tight text-s-ink">See your rentals in Genesoft ERP</h2>
                    <p className="mx-auto mt-3 max-w-xl text-s-text">A short call with your own units and customers on screen, so you can judge it on real work.</p>
                    <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                        <Button asChild size="lg" className="bg-s-orange text-s-on-orange hover:brightness-95">
                            <Link href={DEMO}>Book a demo</Link>
                        </Button>
                        <Button asChild size="lg" variant="outline" className="border-s-border-strong bg-transparent text-s-ink hover:bg-s-band">
                            <Link href="/register">Start free trial</Link>
                        </Button>
                    </div>
                </div>
            </section>
        </>
    )
}
