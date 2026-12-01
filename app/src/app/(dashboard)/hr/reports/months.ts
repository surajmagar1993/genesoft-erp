/** The last 12 months (YYYY-MM) up to `today`, newest first, for a month picker */
export function recentMonths(today: string, count = 12): { value: string; label: string }[] {
    const [y, m] = today.split("-").map(Number)
    return Array.from({ length: count }, (_, i) => {
        const d = new Date(Date.UTC(y, m - 1 - i, 1))
        return { value: d.toISOString().slice(0, 7), label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) }
    })
}
