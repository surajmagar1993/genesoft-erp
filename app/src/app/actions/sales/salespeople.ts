"use server"

import { getTenantId } from "@/lib/get-tenant-id"
import { prisma } from "@/lib/prisma"
import { isUuid } from "@/lib/utils"

const MODULE = "sales" as const

export interface Salesperson {
    id: string
    name: string
    active: boolean
}

/**
 * The business's team members who can be credited with a sale: everyone active,
 * plus `keepId` (the one already on a document) even if they've left since.
 */
export async function getSalespeople(keepId?: string | null): Promise<Salesperson[]> {
    const tenantId = await getTenantId(MODULE)
    const keep = keepId && isUuid(keepId) ? keepId : null
    const rows = await prisma.user.findMany({
        where: { tenantId, OR: [{ isActive: true }, ...(keep ? [{ id: keep }] : [])] },
        select: { id: true, fullName: true, email: true, isActive: true },
        orderBy: [{ fullName: "asc" }, { email: "asc" }],
        take: 500,
    })
    return rows.map((u) => ({ id: u.id, name: u.fullName?.trim() || u.email, active: u.isActive }))
}
