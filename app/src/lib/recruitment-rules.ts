/** Recruitment rules (pure): how a candidate moves through the pipeline */

export type Stage = "APPLIED" | "SCREENING" | "INTERVIEWING" | "OFFERED" | "HIRED" | "REJECTED"

const NEXT: Record<Stage, Stage[]> = {
    APPLIED: ["SCREENING", "INTERVIEWING", "REJECTED"],
    SCREENING: ["INTERVIEWING", "REJECTED"],
    INTERVIEWING: ["OFFERED", "REJECTED"],
    OFFERED: ["REJECTED"], // HIRED only through "Make employee"
    HIRED: [],
    REJECTED: ["SCREENING"], // reconsider
}

/** Stages a candidate can be moved to by hand from where they are */
export const nextStages = (s: Stage): Stage[] => NEXT[s]

/** Why a move isn't allowed, or null */
export function stageProblem(from: Stage, to: Stage): string | null {
    if (to === "HIRED") return "Use Make employee to hire a candidate"
    return NEXT[from].includes(to) ? null : `A candidate who is ${from.toLowerCase()} can't move to ${to.toLowerCase()}`
}
