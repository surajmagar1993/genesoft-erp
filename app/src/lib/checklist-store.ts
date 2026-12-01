import type { Prisma } from "@prisma/client"
import { CHECKLIST_KINDS, addDays, cleanChecklistItems, type ChecklistKind } from "@/lib/checklists"

/**
 * Copies a checklist template for a person from a start day, inside the caller's transaction (onboarding from the
 * employee page, offboarding when an exit starts). One open checklist of each kind per person.
 */
export async function createEmployeeChecklist(
    tx: Prisma.TransactionClient,
    c: { tenantId: string; employeeId: string; template: { kind: string; name: string; items: unknown }; start: string; createdBy: string | null },
): Promise<{ id: string }> {
    const items = cleanChecklistItems(c.template.items)
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`checklist:${c.tenantId}:${c.employeeId}`}))`
    if (await tx.employeeChecklist.count({ where: { tenantId: c.tenantId, employeeId: c.employeeId, kind: c.template.kind, completedAt: null } })) {
        throw new Error(`${CHECKLIST_KINDS[c.template.kind as ChecklistKind] ?? "This checklist"} has already started for this person`)
    }
    const row = await tx.employeeChecklist.create({ data: { tenantId: c.tenantId, employeeId: c.employeeId, kind: c.template.kind, name: c.template.name, startDate: new Date(`${c.start}T00:00:00Z`), createdBy: c.createdBy }, select: { id: true } })
    await tx.employeeChecklistItem.createMany({ data: items.map((it, i) => ({ tenantId: c.tenantId, checklistId: row.id, title: it.title, owner: it.owner, dueDate: new Date(`${addDays(c.start, it.dueDays)}T00:00:00Z`), sort: i })) })
    return row
}
