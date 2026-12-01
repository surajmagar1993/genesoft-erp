import { prisma } from "@/lib/prisma"
import { isUuid } from "@/lib/utils"

/**
 * Throws unless `id` is a member of this business who may be credited with a sale: active, or
 * `savedId` (the one already on the document being edited, who may have left since). Empty = none.
 */
export async function assertSalesperson(tenantId: string, id: string | null | undefined, savedId?: string | null): Promise<void> {
    if (!id) return
    const member = isUuid(id) ? await prisma.user.findFirst({ where: { id, tenantId }, select: { isActive: true } }) : null
    if (!member) throw new Error("Team member not found")
    if (!member.isActive && id !== savedId) throw new Error("This team member is no longer active. Choose another salesperson.")
}
