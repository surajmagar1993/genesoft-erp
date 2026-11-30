import { unstable_rethrow } from "next/navigation"
import { getTenantManagerId } from "@/lib/get-tenant-id"

/** Same check as the leave type actions (manager with Full HR access); sign-out redirects still happen */
export async function canManageHR(): Promise<boolean> {
    try {
        await getTenantManagerId("hr")
        return true
    } catch (error) {
        unstable_rethrow(error)
        return false
    }
}
