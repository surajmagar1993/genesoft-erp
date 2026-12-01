/**
 * Employee files (Phase 5 Step 1): what is allowed. Pure rules, shared by the server actions and the screen.
 * Stored privately in site-private as tenant-hr/<tenantId>/<employeeId>-<uuid>.<ext>. File types and size as attachments.
 */

export const EMPLOYEE_FILE_CATEGORIES = { ID_PROOF: "ID proof", CERTIFICATE: "Certificate", CONTRACT: "Contract", LETTER: "Letter", OTHER: "Other" } as const
export type EmployeeFileCategory = keyof typeof EMPLOYEE_FILE_CATEGORIES

export const MAX_EMPLOYEE_FILES = 50

export function isEmployeeFileCategory(v: unknown): v is EmployeeFileCategory {
    return typeof v === "string" && Object.hasOwn(EMPLOYEE_FILE_CATEGORIES, v)
}

export const EMPLOYEE_FILE_BUCKET = "site-private"
export const employeeFilesFolder = (tenantId: string) => `tenant-hr/${tenantId}`

/** Who may see / delete a file: Full HR any; the employee only their own, never HR-only, and deletes only what they uploaded */
export function canSeeFile(f: { employeeId: string; hrOnly: boolean }, who: { manager: boolean; ownEmployeeId: string | null }): boolean {
    return who.manager || (f.employeeId === who.ownEmployeeId && !f.hrOnly)
}
export function canDeleteFile(f: { employeeId: string; hrOnly: boolean; uploadedBy: string | null }, who: { manager: boolean; ownEmployeeId: string | null; userId: string | null }): boolean {
    return who.manager || (canSeeFile(f, who) && !!who.userId && f.uploadedBy === who.userId)
}
