/**
 * HR letters (Phase 5 Step 2). Pure rules shared by the server and the screens.
 *
 * Text format (rendered as React elements, never HTML):
 *   ## Heading          a heading line
 *   - item              a bullet
 *   **bold**            bold text
 *   blank line          new paragraph (a single line break stays a line break)
 *   {field}             filled when the letter is issued: the employee's details (LETTER_FIELDS; the address is always
 *                       typed in, since employees keep only city/state/country), or any other
 *                       name ({noticePeriod}…) that HR types in when issuing. A letter can't be issued with a field left empty.
 */

export const LETTER_KINDS = {
    OFFER: "Offer letter",
    APPOINTMENT: "Appointment letter",
    SALARY_REVISION: "Salary revision letter",
    RELIEVING: "Relieving letter",
    EXPERIENCE: "Experience letter",
    ADDRESS_PROOF: "Address proof letter",
    BONAFIDE: "Bonafide (employment) letter",
    OTHER: "Other letter",
} as const
export type LetterKind = keyof typeof LETTER_KINDS
export const isLetterKind = (v: unknown): v is LetterKind => typeof v === "string" && Object.hasOwn(LETTER_KINDS, v)

/** Letters an employee can ask HR for (My Space → Request a letter); experience letters come with the exit */
export const REQUESTABLE_KINDS = ["ADDRESS_PROOF", "BONAFIDE", "OTHER"] as const
export type RequestableKind = (typeof REQUESTABLE_KINDS)[number]
export const isRequestableKind = (v: unknown): v is RequestableKind => typeof v === "string" && (REQUESTABLE_KINDS as readonly string[]).includes(v)

/** Fields filled from saved details (empty when the detail isn't saved: HR types it in, never made up) */
export const LETTER_FIELDS = {
    employeeName: "Employee's full name",
    firstName: "First name",
    employeeNumber: "Employee number",
    designation: "Designation",
    department: "Department",
    managerName: "Reports to",
    joiningDate: "Joining date",
    exitDate: "Last working day",
    monthlySalary: "Monthly gross salary",
    employeeAddress: "Employee's address",
    companyName: "Business name",
    letterDate: "Letter date",
} as const
export type LetterField = keyof typeof LETTER_FIELDS

export const MAX_LETTER_LENGTH = 20_000
const TOKEN = /\{([A-Za-z][A-Za-z0-9]{0,39})\}/g

/** Every {field} in the text, in order, once each */
export function tokensIn(body: string): string[] {
    return [...new Set([...body.matchAll(TOKEN)].map((m) => m[1]))]
}

/** "noticePeriod" → "Notice period" (label for a field HR types in) */
/** A value only from the object's own keys, so a field named like {toString} is just an empty field */
const own = (o: Record<string, string>, k: string): string | undefined => (Object.hasOwn(o, k) && typeof o[k] === "string" ? o[k] : undefined)

export function fieldLabel(name: string): string {
    if (Object.hasOwn(LETTER_FIELDS, name)) return LETTER_FIELDS[name as LetterField]
    const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase()
    return words.charAt(0).toUpperCase() + words.slice(1)
}

/** The text with every field filled; `missing` lists fields with no value (the letter can't be issued then) */
export function fillLetter(body: string, values: Record<string, string>): { text: string; missing: string[] } {
    const missing = tokensIn(body).filter((t) => !own(values, t)?.trim())
    // One pass, so a value that itself contains {braces} is never filled again
    const text = body.replace(TOKEN, (whole, name: string) => own(values, name)?.trim() || whole)
    return { text, missing }
}

export type LetterInline = { bold: boolean; text: string }
export type LetterBlock = { t: "h"; text: string } | { t: "p"; lines: LetterInline[][] } | { t: "ul"; items: LetterInline[][] }

function inline(line: string): LetterInline[] {
    return line.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) => (/^\*\*[^*]+\*\*$/.test(part) ? { bold: true, text: part.slice(2, -2) } : { bold: false, text: part }))
}

/** The letter text → blocks to draw */
export function parseLetter(src: string): LetterBlock[] {
    const out: LetterBlock[] = []
    let para: string[] = []
    let list: string[] | null = null
    const flush = () => {
        if (para.length) out.push({ t: "p", lines: para.map(inline) })
        if (list) out.push({ t: "ul", items: list.map(inline) })
        para = []
        list = null
    }
    for (const raw of src.replace(/\r\n/g, "\n").split("\n")) {
        const line = raw.trimEnd()
        if (!line.trim()) { flush(); continue }
        const h = /^##\s+(.+)$/.exec(line)
        if (h) { flush(); out.push({ t: "h", text: h[1].trim() }); continue }
        const b = /^\s*[-*]\s+(.*)$/.exec(line)
        if (b) {
            if (para.length) { out.push({ t: "p", lines: para.map(inline) }); para = [] }
            ;(list ??= []).push(b[1])
            continue
        }
        if (list) { out.push({ t: "ul", items: list.map(inline) }); list = null }
        para.push(line.trim())
    }
    flush()
    return out
}

/**
 * Starter wording a business can add and then edit (HR Settings → Letter templates). Plain and general: no
 * company facts; anything that differs per business or person is a field typed in when issuing.
 */
export const STARTER_TEMPLATES: { kind: LetterKind; title: string; body: string }[] = [
    {
        kind: "OFFER",
        title: "Offer letter",
        body: `{letterDate}

Dear {employeeName},

We are pleased to offer you the position of **{designation}** in our {department} team at {companyName}.

- Start date: {joiningDate}
- Monthly gross salary: {monthlySalary}
- Probation: {probationPeriod}

Please confirm your acceptance by {acceptBy}.

Sincerely,
{signatoryName}
{signatoryTitle}`,
    },
    {
        kind: "APPOINTMENT",
        title: "Appointment letter",
        body: `{letterDate}

Dear {employeeName},

Further to your acceptance of our offer, we confirm your appointment as **{designation}** at {companyName} from {joiningDate}. Your employee number is {employeeNumber}, and you will report to {managerName}.

Your monthly gross salary is {monthlySalary}. The notice period on either side is {noticePeriod}.

Sincerely,
{signatoryName}
{signatoryTitle}`,
    },
    {
        kind: "SALARY_REVISION",
        title: "Salary revision letter",
        body: `{letterDate}

Dear {employeeName},

We are pleased to inform you that your monthly gross salary has been revised from {previousSalary} to **{newSalary}**, effective {effectiveDate}.

All other terms of your employment remain unchanged.

Sincerely,
{signatoryName}
{signatoryTitle}`,
    },
    {
        kind: "RELIEVING",
        title: "Relieving letter",
        body: `{letterDate}

Dear {employeeName},

This is to confirm that you have been relieved of your duties as {designation} at {companyName}, with {exitDate} as your last working day.

We thank you for your contributions and wish you well.

Sincerely,
{signatoryName}
{signatoryTitle}`,
    },
    {
        kind: "EXPERIENCE",
        title: "Experience letter",
        body: `{letterDate}

## To whom it may concern

This is to certify that {employeeName} (employee number {employeeNumber}) worked with {companyName} as {designation} from {joiningDate} to {exitDate}.

Sincerely,
{signatoryName}
{signatoryTitle}`,
    },
    {
        kind: "ADDRESS_PROOF",
        title: "Address proof letter",
        body: `{letterDate}

## To whom it may concern

This is to certify that {employeeName} has been working with {companyName} as {designation} since {joiningDate}.

Their address as recorded with us is:
{employeeAddress}

This letter is issued at their request for {purpose}.

Sincerely,
{signatoryName}
{signatoryTitle}`,
    },
    {
        kind: "BONAFIDE",
        title: "Bonafide letter",
        body: `{letterDate}

## To whom it may concern

This is to certify that {employeeName} (employee number {employeeNumber}) is working with {companyName} as {designation} since {joiningDate}.

This letter is issued at their request for {purpose}.

Sincerely,
{signatoryName}
{signatoryTitle}`,
    },
]
