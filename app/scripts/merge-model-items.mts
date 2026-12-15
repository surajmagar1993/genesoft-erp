/**
 * Merges items that are units of one model (one item per serial number, the old way) into one item
 * with serial numbers (SERIAL_ITEMS_PLAN.md Step 7, src/lib/merge-model-items.ts). Run from app/:
 *   npx tsx --env-file=.env.local scripts/merge-model-items.mts                       (dry run, every business)
 *   npx tsx --env-file=.env.local scripts/merge-model-items.mts --tenant <id>         (dry run, one business)
 *   npx tsx --env-file=.env.local scripts/merge-model-items.mts --tenant <id> --write (merges, one transaction per model)
 * --write needs --tenant, so a business is never merged without being named.
 */
import { prisma } from "../src/lib/prisma"
import { mergedSerialStatus, mergeModelGroup, modelGroups } from "../src/lib/merge-model-items"

const write = process.argv.includes("--write")
const at = process.argv.indexOf("--tenant")
const only = at > 0 ? process.argv[at + 1] : null
if (write && !only) {
    console.error("--write needs --tenant <business id>")
    process.exit(1)
}

const tenants = await prisma.tenant.findMany({ where: only ? { id: only } : {}, select: { id: true, name: true }, orderBy: { name: "asc" } })
let merged = 0
for (const t of tenants) {
    for (const g of await modelGroups(prisma, t.id)) {
        console.log(`\n${t.name} (${t.id}) · model ${g.modelNo}: ${g.items.length} items → "${g.items[0].name}"`)
        for (const i of g.items) console.log(`   ${i.serialNo ?? "(no serial)"}  stock ${i.stockQty}  unit ${i.unitStatus ?? "-"}  → ${mergedSerialStatus(i).toLowerCase()}${i.name !== g.items[0].name ? `  (named "${i.name}")` : ""}`)
        if (g.problem) { console.log(`   skipped: ${g.problem}`); continue }
        if (!write) continue
        const r = await prisma.$transaction((tx) => mergeModelGroup(tx, t.id, g), { timeout: 120_000, maxWait: 15_000 })
        console.log(`   merged: item ${r.keptId}, ${r.stock} in stock`)
        merged++
    }
}
console.log(write ? `\nMerged ${merged} model(s).` : "\nDry run: nothing written. Add --tenant <id> --write to merge.")
await prisma.$disconnect()
