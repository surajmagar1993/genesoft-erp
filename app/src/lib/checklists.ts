/**
 * Onboarding and offboarding checklists (Phase 5 Steps 4–5). Pure rules shared by the server and the screens.
 * A business writes its task lists (HR Settings → Checklists); starting one copies the list for a person, with
 * due dates counted from the start day. Each task is ticked by its owner (HR, the person's manager, or the
 * person); HR can tick or waive any. A checklist is complete when every task is done or waived.
 */

export const CHECKLIST_KINDS = { ONBOARDING: "Onboarding", OFFBOARDING: "Offboarding" } as const
export type ChecklistKind = keyof typeof CHECKLIST_KINDS
export const isChecklistKind = (v: unknown): v is ChecklistKind => typeof v === "string" && Object.hasOwn(CHECKLIST_KINDS, v)

export const TASK_OWNERS = { HR: "HR", MANAGER: "Their manager", EMPLOYEE: "The employee" } as const
export type TaskOwner = keyof typeof TASK_OWNERS
export const isTaskOwner = (v: unknown): v is TaskOwner => typeof v === "string" && Object.hasOwn(TASK_OWNERS, v)

export interface ChecklistItemInput { title: string; owner: TaskOwner; dueDays: number }

export const MAX_CHECKLIST_ITEMS = 50

/** A list from the browser or the database, checked: real titles, known owners, whole due days 0–365 */
export function cleanChecklistItems(raw: unknown): ChecklistItemInput[] {
    if (!Array.isArray(raw)) throw new Error("Add at least one task")
    const items = raw.map((r) => {
        const o = (r ?? {}) as Record<string, unknown>
        const title = String(o.title ?? "").trim().slice(0, 200)
        const dueDays = Math.round(Number(o.dueDays ?? 0))
        if (!title) throw new Error("Give every task a name")
        if (!isTaskOwner(o.owner)) throw new Error(`Choose who does "${title}"`)
        if (!Number.isFinite(dueDays) || dueDays < 0 || dueDays > 365) throw new Error(`"${title}": due days must be between 0 and 365`)
        return { title, owner: o.owner, dueDays }
    })
    if (!items.length) throw new Error("Add at least one task")
    if (items.length > MAX_CHECKLIST_ITEMS) throw new Error(`A checklist can have up to ${MAX_CHECKLIST_ITEMS} tasks`)
    return items
}

/** The calendar day `days` after `start` (YYYY-MM-DD) */
export function addDays(start: string, days: number): string {
    return new Date(Date.parse(`${start}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

/** Who may tick a task: HR any; the manager their reports' manager tasks; the person their own tasks */
export function canTick(owner: string, who: { hr: boolean; ownEmployeeId: string | null }, person: { id: string; managerId: string | null }): boolean {
    if (who.hr) return true
    if (!who.ownEmployeeId) return false
    if (owner === "EMPLOYEE") return person.id === who.ownEmployeeId
    if (owner === "MANAGER") return person.managerId === who.ownEmployeeId
    return false
}

/** Plain, general starter lists (no company facts); each business edits them */
export const STARTER_CHECKLISTS: { kind: ChecklistKind; name: string; items: ChecklistItemInput[] }[] = [
    {
        kind: "ONBOARDING",
        name: "Onboarding",
        items: [
            { title: "Collect identity and address proof", owner: "EMPLOYEE", dueDays: 0 },
            { title: "Sign and return the appointment letter", owner: "EMPLOYEE", dueDays: 3 },
            { title: "Add bank details for salary", owner: "EMPLOYEE", dueDays: 7 },
            { title: "Set up work email and system access", owner: "HR", dueDays: 0 },
            { title: "Explain leave, attendance and pay rules", owner: "HR", dueDays: 7 },
            { title: "Hand over equipment", owner: "MANAGER", dueDays: 0 },
            { title: "Introduce the team and first tasks", owner: "MANAGER", dueDays: 1 },
        ],
    },
    {
        kind: "OFFBOARDING",
        name: "Offboarding",
        items: [
            { title: "Hand over work and documents", owner: "EMPLOYEE", dueDays: 0 },
            { title: "Return equipment and ID card", owner: "EMPLOYEE", dueDays: 0 },
            { title: "Confirm handover is complete", owner: "MANAGER", dueDays: 0 },
            { title: "Remove system and building access", owner: "HR", dueDays: 0 },
            { title: "Hold the exit interview", owner: "HR", dueDays: 0 },
            { title: "Settle final pay", owner: "HR", dueDays: 0 },
        ],
    },
]
