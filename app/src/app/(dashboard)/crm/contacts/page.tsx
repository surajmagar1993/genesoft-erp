import { prisma } from "@/lib/prisma"
import { getTenantId } from "@/lib/get-tenant-id"
import { getContacts } from "@/app/actions/crm/contacts"
import ContactsClient, { type CustomerCounts } from "./ContactsClient"

export const dynamic = "force-dynamic"

export default async function ContactsPage({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
    const params = await searchParams
    const search = params.search as string | undefined
    const page = params.page ? parseInt(params.page as string) : 1
    const limit = params.limit ? parseInt(params.limit as string) : 10
    const type = params.type === "COMPANY" || params.type === "INDIVIDUAL" ? params.type : undefined

    // Load first, render after: React can't catch rendering errors with try/catch
    let loaded: { contacts: Awaited<ReturnType<typeof getContacts>>["data"]; total: number; currencyCode: string; counts: CustomerCounts } | null = null
    try {
        const { data: contacts, total } = await getContacts(page, limit, search, type)
        const tenantId = await getTenantId(["crm", "sales", "finance", "purchase"])
        // Whole-list figures (not just this page): how many of each kind and what customers owe
        const [tenant, byType, owed] = await Promise.all([
            prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }),
            prisma.contact.groupBy({ by: ["type"], where: { tenantId }, _count: true }),
            prisma.contact.aggregate({ where: { tenantId, balance: { gt: 0 } }, _sum: { balance: true } }),
        ])
        const count = (t: string) => byType.find((r) => r.type === t)?._count ?? 0
        loaded = {
            contacts,
            total,
            currencyCode: tenant?.currencyCode || "INR",
            counts: { all: count("COMPANY") + count("INDIVIDUAL"), COMPANY: count("COMPANY"), INDIVIDUAL: count("INDIVIDUAL"), outstanding: Number(owed._sum.balance ?? 0) },
        }
    } catch (error) {
        console.error("contacts page failed to load:", error)
    }
    if (!loaded) {
        return (
            <div className="flex h-[400px] items-center justify-center font-bold">
                <p className="text-red-700 dark:text-red-400">Failed to load customers. Please try again.</p>
            </div>
        )
    }
    return <ContactsClient initialContacts={loaded.contacts} total={loaded.total} baseCurrency={loaded.currencyCode} counts={loaded.counts} type={type ?? "all"} />
}
