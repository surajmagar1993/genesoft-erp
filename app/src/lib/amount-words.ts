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

/** Words for 0–999 */
function hundreds(n: number): string {
    const parts: string[] = []
    if (n >= 100) parts.push(ONES[Math.floor(n / 100)], "Hundred")
    const rest = n % 100
    if (rest >= 20) parts.push(TENS[Math.floor(rest / 10)], ONES[rest % 10])
    else parts.push(ONES[rest])
    return parts.filter(Boolean).join(" ")
}

function wholeToWords(n: number, indian: boolean): string {
    if (n === 0) return "Zero"
    const scales: [number, string][] = indian
        ? [[10_000_000, "Crore"], [100_000, "Lakh"], [1_000, "Thousand"]]
        : [[1_000_000_000, "Billion"], [1_000_000, "Million"], [1_000, "Thousand"]]
    const parts: string[] = []
    for (const [size, name] of scales) {
        if (n >= size) {
            // Above the largest scale the count itself can exceed 999 (e.g. 150 crore): spell it the same way
            parts.push(wholeToWords(Math.floor(n / size), indian), name)
            n %= size
        }
    }
    if (n) parts.push(hundreds(n))
    return parts.join(" ")
}

/** `currencyFirst`: "Rupees Five Thousand Only" (the Standard layout), else "Five Thousand Rupees Only" */
export function amountInWords(amount: number, currencyCode = "INR", currencyFirst = false): string {
    const code = (currencyCode || "").toUpperCase()
    const cents = Math.round(Math.abs(amount) * 100)
    const whole = Math.floor(cents / 100)
    const fraction = cents % 100
    const [major, minor] = CURRENCY_WORDS[code] ?? [code, "Cents"]
    const indian = code === "INR"
    let words = currencyFirst ? `${major} ${wholeToWords(whole, indian)}` : `${wholeToWords(whole, indian)} ${major}`
    if (fraction) words += ` and ${wholeToWords(fraction, indian)} ${minor}`
    return `${words} Only`
}
