/**
 * Australian payroll and leave rules (pure, browser-safe). Used only for businesses in Australia:
 * every caller checks the country first, so nothing here touches another country's payroll.
 *
 * Super guarantee: the employer pays a share of each employee's qualifying earnings into their super
 * fund, on top of pay (not deducted). Payday super (from 1 July 2026): the fund must receive it within
 * 7 business days of payday.
 * Leave (National Employment Standards): annual leave 4 weeks and paid personal/carer's leave 10 days a
 * year for full-time staff, pro rata by ordinary hours for part-time staff, none for casuals.
 */

/** Full-time ordinary hours a week under the NES */
export const AU_FULL_TIME_HOURS = 38
/** Business days after payday by which the fund must receive the super (payday super, from 1 July 2026) */
export const PAYDAY_SUPER_BUSINESS_DAYS = 7

/** The super guarantee rate (%) for a pay period ending on `day` (yyyy-mm-dd): 12% from 1 July 2025 */
export function superGuaranteeRate(day: string): number {
    if (day >= "2025-07-01") return 12
    if (day >= "2024-07-01") return 11.5
    if (day >= "2023-07-01") return 11
    return 10.5
}

/** Super on one payslip, in cents: the rate on the earnings actually paid (gross less unpaid leave) */
export function superFor(qualifyingEarnings: number, rate: number): number {
    return Math.round(Math.max(0, qualifyingEarnings) * rate) / 100
}

/**
 * Maximum super contribution base: super isn't due on an employee's earnings above it. From 1 July 2026 (payday
 * super) it is a yearly amount per financial year (1 July to 30 June); before then it was per quarter.
 * The months it covers are given as [year, month] from the first month to the pay month.
 */
export function superCapFor(periodYear: number, periodMonth: number): { base: number; months: [number, number][] } {
    const fyStart = periodMonth >= 7 ? periodYear : periodYear - 1
    // shortcut: years after 2026-27 use the 2026-27 base until the ATO publishes the indexed figure; add each year's here
    const yearly: Record<number, number> = { 2026: 270830 }
    const quarterly: Record<number, number> = { 2025: 62500, 2024: 65070, 2023: 62270, 2022: 60220 }
    const first = fyStart >= 2026 ? [fyStart, 7] : [periodYear, periodMonth - ((periodMonth - 1) % 3)]
    const base = fyStart >= 2026 ? yearly[fyStart] ?? yearly[2026] : quarterly[fyStart] ?? quarterly[2022]
    const months: [number, number][] = []
    let [y, m] = first
    while (y < periodYear || (y === periodYear && m <= periodMonth)) {
        months.push([y, m])
        if (m === 12) [y, m] = [y + 1, 1]
        else m++
    }
    return { base, months }
}

/** Earnings super is paid on this month: up to what's left of the base after earlier months in the same cap period */
export function cappedEarnings(qualifyingEarnings: number, earlierInPeriod: number, base: number): number {
    return Math.max(0, Math.min(qualifyingEarnings, base - Math.max(0, earlierInPeriod)))
}

/**
 * The day the fund must have the super by: payday plus 7 business days (Monday to Friday, not the
 * business's holidays). Days are yyyy-mm-dd.
 */
export function paydaySuperDue(payDay: string, holidays: Set<string> = new Set()): string {
    const d = new Date(`${payDay}T00:00:00Z`)
    for (let n = 0; n < PAYDAY_SUPER_BUSINESS_DAYS; ) {
        d.setUTCDate(d.getUTCDate() + 1)
        const key = d.toISOString().slice(0, 10)
        if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !holidays.has(key)) n++
    }
    return d.toISOString().slice(0, 10)
}

export type SuperStatus = "NONE" | "DUE" | "OVERDUE" | "ON_TIME" | "LATE"

/** Where a pay run's super stands: received on time or late, or still due / overdue as of `today` */
export function superStatus(total: number, dueOn: string, receivedOn: string | null, today: string): SuperStatus {
    if (!(total > 0)) return "NONE"
    if (receivedOn) return receivedOn <= dueOn ? "ON_TIME" : "LATE"
    return today > dueOn ? "OVERDUE" : "DUE"
}

/**
 * Share of a full-time leave allowance someone accrues: 1 full time, ordinary hours / 38 part time
 * (capped at 1), 0 for casuals (paid leave is in their casual loading). Other kinds accrue as full time.
 */
export function auLeaveShare(employmentType: string, hoursPerWeek: number | null | undefined): number {
    if (employmentType === "CASUAL") return 0
    if (employmentType === "PART_TIME") return hoursPerWeek && hoursPerWeek > 0 ? Math.min(1, hoursPerWeek / AU_FULL_TIME_HOURS) : 1
    return 1
}

/**
 * Family and domestic violence leave (NES): 10 paid days each year for every employee, casuals and part-timers
 * included, all available from the start (not built up, not reduced for a part year) and not carried over.
 * Recognised by its leave type code.
 */
export const AU_FDV_LEAVE_CODE = "FDV"
export const isAuFdvLeave = (code: string) => code.trim().toUpperCase() === AU_FDV_LEAVE_CODE

/** A problem with the ordinary hours a week, or null. Part-time staff need them (more than 0, under 38). */
export function hoursPerWeekProblem(employmentType: string, hours: number | null | undefined): string | null {
    if (hours === null || hours === undefined) return employmentType === "PART_TIME" ? "Enter the ordinary hours a week for a part-time employee" : null
    if (!Number.isFinite(hours) || hours <= 0 || hours > 80) return "Ordinary hours a week must be more than 0 and at most 80"
    if (employmentType === "PART_TIME" && hours >= AU_FULL_TIME_HOURS) return `Part-time hours are under ${AU_FULL_TIME_HOURS} a week (that's full time)`
    return null
}
