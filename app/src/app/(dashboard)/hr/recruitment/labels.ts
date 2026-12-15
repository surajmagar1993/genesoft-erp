/** Labels shared by the Recruitment screens (plain data, browser-safe) */
export const JOB_LABEL: Record<string, string> = { DRAFT: "Draft", PUBLISHED: "Open", ON_HOLD: "On hold", CLOSED: "Closed" }
export const STAGE_LABEL: Record<string, string> = { APPLIED: "Applied", SCREENING: "Screening", INTERVIEWING: "Interviewing", OFFERED: "Offered", HIRED: "Hired", REJECTED: "Not going ahead" }
export const STAGE_ORDER = ["APPLIED", "SCREENING", "INTERVIEWING", "OFFERED", "HIRED", "REJECTED"] as const
export const TYPE_LABEL: Record<string, string> = { FULL_TIME: "Full time", PART_TIME: "Part time", CONTRACT: "Contract", INTERN: "Internship", CASUAL: "Casual" }
export const INTERVIEW_LABEL: Record<string, string> = { SCHEDULED: "Scheduled", COMPLETED: "Done", CANCELLED: "Cancelled", NO_SHOW: "No-show" }
export const RECOMMENDATION_LABEL: Record<string, string> = { STRONG_HIRE: "Strong hire", HIRE: "Hire", NEUTRAL: "Neutral", NO_HIRE: "Don't hire" }
