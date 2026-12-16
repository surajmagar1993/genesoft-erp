/** "Amount in words" for invoices: Indian grouping (lakh, crore) for INR, international (million, billion) otherwise. */

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"]
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]

const CURRENCY_WORDS: Record<string, [string, string]> = {
    INR: ["Rupees", "Paise"],
    USD: ["Dollars", "Cents"],
    AUD: ["Dollars", "Cents"],
    CAD: ["Dollars", "Cents"],
    NZD: ["Dollars", "Cents"],
    SGD: ["Dollars", "Cents"],
    GBP: ["Pounds", "Pence"],
    EUR: ["Euros", "Cents"],
    AED: ["Dirhams", "Fils"],
    SAR: ["Riyals", "Halalas"],
}

/** Words for 0–999. `british`: "Five Hundred And Eighty-Seven" (the Saudi sample) */
function hundreds(n: number, british = false): string {
    const parts: string[] = []
    if (n >= 100) parts.push(ONES[Math.floor(n / 100)], "Hundred")
    const rest = n % 100
    if (british && n >= 100 && rest) parts.push("And")
    if (rest >= 20) {
        const tens = TENS[Math.floor(rest / 10)], ones = ONES[rest % 10]
        if (british && ones) parts.push(`${tens}-${ones}`)
        else parts.push(tens, ones)
    } else parts.push(ONES[rest])
    return parts.filter(Boolean).join(" ")
}

function wholeToWords(n: number, indian: boolean, british = false): string {
    if (n === 0) return "Zero"
    const scales: [number, string][] = indian
        ? [[10_000_000, "Crore"], [100_000, "Lakh"], [1_000, "Thousand"]]
        : [[1_000_000_000, "Billion"], [1_000_000, "Million"], [1_000, "Thousand"]]
    const groups: string[] = []
    for (const [size, name] of scales) {
        if (n >= size) {
            // Above the largest scale the count itself can exceed 999 (e.g. 150 crore): spell it the same way
            groups.push(`${wholeToWords(Math.floor(n / size), indian, british)} ${name}`)
            n %= size
        }
    }
    if (!british) {
        if (n) groups.push(hundreds(n))
        return groups.join(" ")
    }
    // "One Thousand, Five Hundred And Eighty-Seven"; "One Thousand And Five"
    if (n && n < 100 && groups.length) return `${groups.join(", ")} And ${hundreds(n, true)}`
    if (n) groups.push(hundreds(n, true))
    return groups.join(", ")
}

/**
 * `currencyFirst`: "Rupees Five Thousand Only" (the Standard layout), else "Five Thousand Rupees Only".
 * `saudiSample`: the Saudi Standard layout's style, "One Thousand, Five Hundred And Eighty-Seven Riyal Only".
 */
export function amountInWords(amount: number, currencyCode = "INR", currencyFirst = false, saudiSample = false): string {
    const code = (currencyCode || "").toUpperCase()
    const cents = Math.round(Math.abs(amount) * 100)
    const whole = Math.floor(cents / 100)
    const fraction = cents % 100
    const [plural, minorPlural] = CURRENCY_WORDS[code] ?? [code, "Cents"]
    // The Saudi sample names the currency in the singular ("Riyal", "Halala")
    const [major, minor] = saudiSample && code === "SAR" ? ["Riyal", "Halala"] : [plural, minorPlural]
    const indian = code === "INR"
    const spell = (n: number) => wholeToWords(n, indian, saudiSample)
    let words = currencyFirst ? `${major} ${spell(whole)}` : `${spell(whole)} ${major}`
    if (fraction) words += ` and ${spell(fraction)} ${minor}`
    return `${words} Only`
}
