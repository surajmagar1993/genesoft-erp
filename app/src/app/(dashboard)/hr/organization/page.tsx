import { getOrganization } from "@/app/actions/hr/organization"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { formatDocDate } from "../../sales/invoices/invoice-status"
import { Directory } from "./directory"

export const dynamic = "force-dynamic"
export const metadata = { title: "Organization | Genesoft ERP" }

const dayMonth = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })

/** Everyone in the business: directory, departments, birthdays and new joiners, holidays */
export default async function OrganizationPage() {
    const o = await getOrganization()
    return (
        <div className="space-y-4">
            <h1 className="text-xl font-semibold">Organization</h1>
            <Tabs defaultValue="directory">
                <TabsList variant="line" aria-label="Organization sections">
                    <TabsTrigger value="directory">Directory ({o.people.length})</TabsTrigger>
                    <TabsTrigger value="departments">Departments</TabsTrigger>
                    <TabsTrigger value="people">Birthdays and new joiners</TabsTrigger>
                    <TabsTrigger value="holidays">Holidays</TabsTrigger>
                </TabsList>

                <TabsContent value="directory" className="pt-3">
                    <Directory people={o.people} />
                </TabsContent>

                <TabsContent value="departments" className="pt-3">
                    {o.departments.length === 0 ? (
                        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No departments yet.</p>
                    ) : (
                        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {o.departments.map((d) => (
                                <li key={d.id} className="rounded-lg border bg-card p-4">
                                    <h2 className="text-sm font-semibold">{d.name} <span className="font-normal text-muted-foreground">· {d.members.length}</span></h2>
                                    {d.head && <p className="text-xs text-muted-foreground">Head: {d.head}</p>}
                                    <ul className="mt-2 space-y-0.5 text-sm">{d.members.map((m) => <li key={m.id}>{m.name}</li>)}</ul>
                                </li>
                            ))}
                        </ul>
                    )}
                </TabsContent>

                <TabsContent value="people" className="grid gap-4 pt-3 md:grid-cols-2">
                    <section aria-labelledby="bd-h" className="rounded-lg border bg-card p-4">
                        <h2 id="bd-h" className="text-sm font-semibold">Birthdays in the next 30 days</h2>
                        {o.birthdays.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">None coming up.</p> : (
                            <ul className="mt-2 divide-y text-sm">
                                {o.birthdays.map((b) => <li key={b.id} className="flex justify-between py-2"><span>{b.name}</span><span className="text-muted-foreground">{b.inDays === 0 ? "Today" : dayMonth(b.date)}</span></li>)}
                            </ul>
                        )}
                    </section>
                    <section aria-labelledby="nj-h" className="rounded-lg border bg-card p-4">
                        <h2 id="nj-h" className="text-sm font-semibold">Joined in the last 30 days</h2>
                        {o.newJoiners.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Nobody new.</p> : (
                            <ul className="mt-2 divide-y text-sm">
                                {o.newJoiners.map((p) => <li key={p.id} className="flex justify-between gap-2 py-2"><span>{p.name}{p.designation ? <span className="text-muted-foreground"> · {p.designation}</span> : null}</span><span className="text-muted-foreground">{formatDocDate(p.joined)}</span></li>)}
                            </ul>
                        )}
                    </section>
                </TabsContent>

                <TabsContent value="holidays" className="pt-3">
                    {o.holidays.length === 0 ? (
                        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No holidays listed for {o.today.slice(0, 4)}.</p>
                    ) : (
                        <ul className="divide-y rounded-lg border bg-card text-sm">
                            {o.holidays.map((h) => (
                                <li key={h.date} className={`flex justify-between gap-2 px-4 py-2 ${h.date < o.today ? "text-muted-foreground" : ""}`}>
                                    <span>{h.name}{h.optional ? <span className="text-muted-foreground"> · optional</span> : null}</span>
                                    <span className="tabular-nums">{weekday(h.date)} {formatDocDate(h.date)}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </TabsContent>
            </Tabs>
        </div>
    )
}
