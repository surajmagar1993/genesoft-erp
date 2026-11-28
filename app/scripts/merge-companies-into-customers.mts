/**
 * Copies every row of the old `companies` list into `contacts` as a business customer, so it can be
 * invoiced (Contacts and Companies became one "Customers" list on 2026-11-29). A company whose name
 * already matches a customer of the same business (ignoring case) is skipped, so running it twice
 * adds nothing. The companies rows are kept. Run from app/:
 *   npx tsx --env-file=.env.local scripts/merge-companies-into-customers.mts           (dry run: lists what it would add)
 *   npx tsx --env-file=.env.local scripts/merge-companies-into-customers.mts --write   (adds them, one transaction)
 */
import { prisma } from "../src/lib/prisma"
import { companyToCustomer } from "../src/lib/company-to-customer"

const write = process.argv.includes("--write")

const companies = await prisma.company.findMany({
    where: { tenantId: { not: null } },
    include: { tenant: { select: { name: true, countryCode: true, currencyCode: true } } },
    orderBy: [{ tenantId: "asc" }, { name: "asc" }],
})

const plan: { tenantId: string; business: string; data: ReturnType<typeof companyToCustomer> }[] = []
for (const co of companies) {
    if (!co.tenantId || !co.tenant || !co.name.trim()) continue
    const exists = await prisma.contact.findFirst({
        where: { tenantId: co.tenantId, displayName: { equals: co.name.trim(), mode: "insensitive" } },
        select: { id: true },
    })
    const data = companyToCustomer(co, { countryCode: co.tenant.countryCode, currencyCode: co.tenant.currencyCode || "USD" })
    console.log(`${exists ? "skip (already a customer)" : "add"}  ${co.tenant.name} → ${data.displayName}  [${data.countryCode ?? "-"}, ${data.currencyCode}${data.gstin ? `, GSTIN ${data.gstin}` : ""}${data.crNumber ? `, CR ${data.crNumber}` : ""}${data.taxNumber ? `, tax no. ${data.taxNumber}` : ""}]`)
    if (!exists) plan.push({ tenantId: co.tenantId, business: co.tenant.name, data })
}

console.log(`\n${plan.length} to add, ${companies.length - plan.length} skipped.`)
if (write && plan.length) {
    await prisma.$transaction(plan.map((p) => prisma.contact.create({ data: { tenantId: p.tenantId, ...p.data } })))
    console.log("Added.")
} else if (!write) {
    console.log("Dry run: nothing written. Add --write to add them.")
}
await prisma.$disconnect()
