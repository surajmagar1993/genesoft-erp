/** Performance rules (pure): ratings, cycle steps, goal weights */

export const RATING_MIN = 1
export const RATING_MAX = 5

/** A rating from 1 to 5 in half steps, or the reason it isn't */
export function ratingProblem(v: unknown, label = "Rating"): string | null {
    const n = Number(v)
    return Number.isFinite(n) && n >= RATING_MIN && n <= RATING_MAX && Math.round(n * 2) === n * 2 ? null : `${label} is from ${RATING_MIN} to ${RATING_MAX}, in half steps`
}

export type CycleStatus = "PLANNING" | "ACTIVE" | "EVALUATION" | "COMPLETED"
const NEXT: Record<CycleStatus, CycleStatus | null> = { PLANNING: "ACTIVE", ACTIVE: "EVALUATION", EVALUATION: "COMPLETED", COMPLETED: null }
/** Cycles only move forward one step at a time */
export const nextCycleStatus = (s: CycleStatus): CycleStatus | null => NEXT[s]

/** Goal weights for one person in one cycle add up to at most 100 */
export function weightProblem(otherWeights: number[], weight: number): string | null {
    if (!Number.isInteger(weight) || weight < 1 || weight > 100) return "Weight is a whole number from 1 to 100"
    const used = otherWeights.reduce((a, w) => a + w, 0)
    return used + weight > 100 ? `Weights would add up to ${used + weight}; at most 100 (${100 - used} left)` : null
}

/** Progress across goals, weighted (0–100, rounded); null when there are no goals */
export function weightedProgress(goals: { weightage: number; progress: number }[]): number | null {
    const total = goals.reduce((a, g) => a + g.weightage, 0)
    return total ? Math.round(goals.reduce((a, g) => a + g.weightage * g.progress, 0) / total) : null
}
