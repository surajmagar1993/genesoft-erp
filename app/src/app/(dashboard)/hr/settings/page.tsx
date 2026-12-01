import Link from "next/link"
import { CalendarClock, CalendarDays, CalendarRange, ChevronRight, Clock, FileSignature, ListChecks, MessageSquareText, Sun } from "lucide-react"

export const metadata = { title: "HR Settings | Genesoft ERP" }

/** HR Settings: one entry per area (holidays and shifts join in later Phase 2 steps) */
export default function HRSettingsPage() {
    const areas = [
        { href: "/hr/settings/leave-types", icon: CalendarRange, title: "Leave types", text: "The kinds of leave your people can ask for, with yearly allowances and carry forward." },
        { href: "/hr/settings/leave-year", icon: CalendarClock, title: "Leave year", text: "When allowances start again: the calendar year or your financial year." },
        { href: "/hr/settings/work-week", icon: Sun, title: "Work week and comp-off", text: "Your weekend days (not counted as leave) and the leave type comp-off is added to." },
        { href: "/hr/settings/holidays", icon: CalendarDays, title: "Holidays", text: "Public and company holidays for each year; leave doesn't count them." },
        { href: "/hr/settings/shifts", icon: Clock, title: "Shifts", text: "Working hours, grace time and breaks, and who works which shift: late and early marks come from them." },
        { href: "/hr/settings/letters", icon: FileSignature, title: "Letter templates", text: "Your wording for offer, appointment, salary revision, relieving, experience and other letters." },
        { href: "/hr/settings/checklists", icon: ListChecks, title: "Onboarding and offboarding checklists", text: "The tasks to do when someone joins or leaves, and who ticks each one: HR, their manager or the person." },
        { href: "/hr/settings/exit-interview", icon: MessageSquareText, title: "Exit interview questions", text: "What HR asks when someone leaves; only Full HR sees the answers." },
    ]
    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <h1 className="text-xl font-semibold">HR settings</h1>
            <ul className="divide-y rounded-lg border bg-card">
                {areas.map((a) => (
                    <li key={a.href}>
                        <Link href={a.href} className="flex items-center gap-3 p-4 hover:bg-muted/50 focus-visible:bg-muted/50">
                            <a.icon className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold">{a.title}</span>
                                <span className="block text-sm text-muted-foreground">{a.text}</span>
                            </span>
                            <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    )
}
