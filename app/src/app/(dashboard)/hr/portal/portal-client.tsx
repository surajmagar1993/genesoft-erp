"use client"

import { useTaxRegime } from "@/hooks/use-tax-regime"
import React, { useState, useEffect, useTransition } from "react"
import Link from "next/link"
import {
    EmployeePortalData,
    clockInEmployee,
    clockOutEmployee,
    toggleBreak,
    applyEmployeeLeave,
    updatePortalTaskStatus,
    getEmployeePortalData
} from "@/app/actions/hr/portal"
import { ProjectTaskStatus } from "@prisma/client"
import { format } from "date-fns"
import { countLeaveDays, parseLeaveDate } from "@/lib/leave-days"
import { CompOffCard } from "./comp-off-card"
import { formatDocDate } from "../../sales/invoices/invoice-status"
import { MyAttendanceWeek } from "./my-attendance-week"

/** ON_LEAVE → "On leave" */
const words = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ")
import {
    Clock,
    CalendarDays,
    FileText,
    CheckSquare,
    FolderOpen,
    Banknote,
    LogOut,
    LogIn,
    Building2,
    Briefcase,
    Mail,
    Phone,
    Printer,
    Plus,
    Loader2
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Progress } from "@/components/ui/progress"
import { EmployeeFilesCard } from "@/components/hr/employee-files-card"
import { EmployeeLettersCard } from "@/components/hr/employee-letters-card"
import { MyTasksCard } from "@/components/hr/my-tasks-card"
import { LetterRequestCard } from "@/components/hr/letter-request-card"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from "@/components/ui/dialog"
import { toast } from "sonner"

interface PortalClientProps {
    initialData: EmployeePortalData
    /** Files tab (plan includes HR lifecycle): Full HR sees the shown employee's files, others only their own record's */
    files?: { manager: boolean; ownId: string | null; today: string } | null
}

export function PortalClient({ initialData, files = null }: PortalClientProps) {
    const { formatMoney, regime: moneyRegime } = useTaxRegime()
    // Indian payroll parts show in India, or anywhere a payslip actually has an amount in them
    const india = moneyRegime?.mode === "IN_GST"
    const appLocale = moneyRegime?.locale
    const [data, setData] = useState<EmployeePortalData>(initialData)
    const showFiles = !!files && (files.manager || data.employee.id === files.ownId)
    const [activeTab, setActiveTab] = useState("attendance")
    const [isPending, startTransition] = useTransition()

    // Live Digital Clock
    const [currentTime, setCurrentTime] = useState<string>("")
    const [currentDateString, setCurrentDateString] = useState<string>("")

    useEffect(() => {
        const updateClock = () => {
            const now = new Date()
            setCurrentTime(now.toLocaleTimeString(appLocale, { hour: "2-digit", minute: "2-digit", second: "2-digit" }))
            setCurrentDateString(now.toLocaleDateString(appLocale, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))
        }
        updateClock()
        const interval = setInterval(updateClock, 1000)
        return () => clearInterval(interval)
    }, [appLocale])

    // Switch Employee (for managers/admins)
    const handleSwitchEmployee = (empId: string) => {
        startTransition(async () => {
            const newData = await getEmployeePortalData(empId)
            if (newData) {
                setData(newData)
                toast.success(`Viewing portal for ${newData.employee.displayName}`)
            }
        })
    }

    // Clock In / Clock Out Handlers
    const [clockNotes, ] = useState("")
    // Bumped after clocking in/out or a break, so the week view reloads
    const [weekRefresh, setWeekRefresh] = useState(0)
    const refreshAll = async () => {
        const updated = await getEmployeePortalData(data.employee.id)
        if (updated) setData(updated)
        setWeekRefresh((n) => n + 1)
    }
    const handleBreak = () => {
        startTransition(async () => {
            const res = await toggleBreak(data.employee.id)
            if (res.success) {
                toast.success(res.onBreak ? "Break started" : "Break ended")
                await refreshAll()
            } else toast.error(res.error || "That didn't work")
        })
    }

    const handleClockIn = () => {
        startTransition(async () => {
            const res = await clockInEmployee(data.employee.id, clockNotes || undefined)
            if (res.success) {
                toast.success("Clocked in")
                await refreshAll()
            } else {
                toast.error(res.error || "Clock In failed")
            }
        })
    }

    const handleClockOut = () => {
        startTransition(async () => {
            const res = await clockOutEmployee(data.employee.id, clockNotes || undefined)
            if (res.success) {
                toast.success("Clocked out")
                await refreshAll()
            } else {
                toast.error(res.error || "Clock Out failed")
            }
        })
    }

    // Apply Leave Modal State
    const [openLeaveModal, setOpenLeaveModal] = useState(false)
    const emptyLeaveForm = () => ({
        leaveTypeId: "",
        halfDay: false,
        startDate: format(new Date(), "yyyy-MM-dd"),
        endDate: format(new Date(), "yyyy-MM-dd"),
        reason: ""
    })
    const [leaveForm, setLeaveForm] = useState(emptyLeaveForm)
    const leaveStart = parseLeaveDate(leaveForm.startDate)
    const leaveEnd = parseLeaveDate(leaveForm.halfDay ? leaveForm.startDate : leaveForm.endDate)
    const calendar = { weekend: data.workCalendar.weekend, holidays: new Set(data.workCalendar.holidays) }
    // The form's dates stay inside the window the calendar covers, so the day count matches the server's
    const leaveMin = data.workCalendar.from
    const leaveMax = data.workCalendar.to
    const calculatedLeaveDays = leaveStart && leaveEnd && leaveEnd >= leaveStart ? countLeaveDays(leaveStart, leaveEnd, leaveForm.halfDay, calendar) : 0

    const handleApplyLeave = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!leaveForm.reason.trim()) {
            toast.error("Please enter a reason for your leave request")
            return
        }

        startTransition(async () => {
            const res = await applyEmployeeLeave({
                employeeId: data.employee.id,
                leaveTypeId: leaveForm.leaveTypeId,
                startDate: leaveForm.startDate,
                endDate: leaveForm.halfDay ? leaveForm.startDate : leaveForm.endDate,
                reason: leaveForm.reason,
                halfDay: leaveForm.halfDay
            })

            if (res.success) {
                toast.success("Leave request sent")
                setOpenLeaveModal(false)
                setLeaveForm(emptyLeaveForm())
                const updated = await getEmployeePortalData(data.employee.id)
                if (updated) setData(updated)
            } else {
                toast.error(res.error || "Failed to submit leave request")
            }
        })
    }

    // View Payslip Modal
    const [selectedPayslip, setSelectedPayslip] = useState<EmployeePortalData["payslips"][0] | null>(null)

    // Task Status Change
    const handleTaskStatusChange = (taskId: string, newStatus: ProjectTaskStatus) => {
        startTransition(async () => {
            const res = await updatePortalTaskStatus(taskId, newStatus)
            if (res.success) {
                toast.success(`Task marked as ${newStatus.replace("_", " ")}`)
                const updated = await getEmployeePortalData(data.employee.id)
                if (updated) setData(updated)
            } else {
                toast.error(res.error || "Failed to update task")
            }
        })
    }

    const { employee, todayAttendance, monthlyStats, leaveBalances, leaveRequests, payslips, tasks } = data

    const isClockedInToday = Boolean(todayAttendance?.checkIn)
    const isClockedOutToday = Boolean(todayAttendance?.checkOut)

    return (
        <div className="space-y-6">
            {/* Top Employee Profile Hero Header */}
            <div className="rounded-xl border bg-card text-foreground p-4">

                <div className="flex flex-col md:flex-row md:flex-wrap items-start md:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 rounded-xl bg-muted flex items-center justify-center text-muted-foreground font-semibold text-xl">
                            {employee.displayName.charAt(0)}
                        </div>
                        <div>
                            <div className="flex items-center gap-2 flex-wrap">
                                <h1 className="text-xl font-semibold tracking-tight">{employee.displayName}</h1>
                                <Badge variant="outline" className="text-xs">
                                    {words(employee.status)}
                                </Badge>
                                <Badge variant="outline" className="text-muted-foreground text-xs">
                                    {employee.employeeNumber}
                                </Badge>
                            </div>
                            <p className="text-sm text-muted-foreground mt-1 flex items-center gap-2">
                                <Briefcase className="h-3.5 w-3.5" />
                                <span>{employee.designationTitle || "No job title"}</span>
                                <span>•</span>
                                <Building2 className="h-3.5 w-3.5" />
                                <span>{employee.departmentName || "No department"}</span>
                            </p>
                            <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-muted-foreground">
                                <span className="flex items-center gap-1"><Mail className="h-3 w-3" /> {employee.email}</span>
                                {employee.phone && <span className="flex items-center gap-1"><Phone className="h-3 w-3" /> {employee.phone}</span>}
                                {employee.managerName && <span>Reporting to: <strong className="font-medium text-foreground">{employee.managerName}</strong></span>}
                            </div>
                        </div>
                    </div>

                    {/* Manager preview switcher */}
                    {data.allEmployees.length > 1 && (
                        <div className="w-full md:w-auto min-w-[220px]">
                            <Label className="text-xs font-semibold block mb-1">
                                Switch employee
                            </Label>
                            <Select
                                value={employee.id}
                                onValueChange={handleSwitchEmployee}
                                disabled={isPending}
                            >
                                <SelectTrigger size="sm" aria-label="Switch employee">
                                    <SelectValue placeholder="Select employee..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {data.allEmployees.map((emp) => (
                                        <SelectItem key={emp.id} value={emp.id} className="text-xs">
                                            {emp.displayName} ({emp.employeeNumber})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                </div>
            </div>

            {/* Quick Telemetry Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Card>
                    <CardHeader className="pb-2">
                        <CardDescription className="text-xs flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-muted-foreground" /> Hours this month
                        </CardDescription>
                        <CardTitle className="text-2xl font-semibold tabular-nums text-foreground">
                            {monthlyStats.totalHours} hrs
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="text-xs text-muted-foreground">
                        {monthlyStats.presentDays} days present this month
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="pb-2">
                        <CardDescription className="text-xs flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" /> Available leaves
                        </CardDescription>
                        <CardTitle className="text-2xl font-semibold tabular-nums">
                            {leaveBalances.reduce((a, b) => a + (b.available ?? 0), 0)} days
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="text-xs text-muted-foreground">
                        Across your paid leave types this year
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="pb-2">
                        <CardDescription className="text-xs flex items-center gap-1">
                            <CheckSquare className="h-3.5 w-3.5 text-muted-foreground" /> Active tasks
                        </CardDescription>
                        <CardTitle className="text-2xl font-semibold tabular-nums text-foreground">
                            {tasks.filter(t => t.status !== "DONE").length}
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="text-xs text-muted-foreground">
                        {tasks.filter(t => t.status === "IN_PROGRESS").length} currently in progress
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="pb-2">
                        <CardDescription className="text-xs flex items-center gap-1">
                            <Banknote className="h-3.5 w-3.5 text-muted-foreground" /> Last take-home pay
                        </CardDescription>
                        <CardTitle className="text-2xl font-semibold tabular-nums text-foreground">
                            {payslips[0] ? `${formatMoney(Number(payslips[0].netSalary))}` : "—"}
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="text-xs text-muted-foreground">
                        {payslips[0] ? `Period ${payslips[0].periodMonth}/${payslips[0].periodYear}` : "No payslips issued yet"}
                    </CardContent>
                </Card>
            </div>

            {/* My Space: upcoming holidays, and for managers what's waiting for them */}
            {(data.upcomingHolidays.length > 0 || data.approvals) && (
                <div className={`grid gap-4 ${data.upcomingHolidays.length > 0 && data.approvals ? "md:grid-cols-2" : ""}`}>
                    {data.upcomingHolidays.length > 0 && (
                        <section aria-labelledby="uh-h" className="rounded-lg border bg-card p-4">
                            <h2 id="uh-h" className="text-sm font-semibold">Upcoming holidays</h2>
                            <ul className="mt-2 divide-y text-sm">
                                {data.upcomingHolidays.map((h) => (
                                    <li key={h.date} className="flex justify-between gap-2 py-1.5">
                                        <span>{h.name}{h.optional ? <span className="text-muted-foreground"> · optional</span> : null}</span>
                                        <span className="tabular-nums text-muted-foreground">{formatDocDate(h.date)}</span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                    {data.approvals && (
                        <section aria-labelledby="wa-h" className="rounded-lg border bg-card p-4">
                            <h2 id="wa-h" className="text-sm font-semibold">Waiting for you</h2>
                            {/* Alone on its row: the three counts sit side by side instead of leaving half the row empty */}
                            <ul className={`mt-2 text-sm ${data.upcomingHolidays.length > 0 ? "divide-y" : "divide-y sm:grid sm:grid-cols-3 sm:gap-x-8 sm:divide-y-0"}`}>
                                {([["Leave requests", data.approvals.leaves, "/hr"], ["Comp-off requests", data.approvals.compOff, "/hr/comp-off"], ["Attendance corrections", data.approvals.corrections, "/hr/attendance"]] as const).map(([label, n, href]) => (
                                    <li key={label} className={`flex justify-between gap-2 py-1.5 ${data.upcomingHolidays.length > 0 ? "" : "sm:justify-start sm:gap-3"}`}>
                                        <Link href={href} className="text-primary underline-offset-4 hover:underline">{label}</Link>
                                        <span className={n ? "font-semibold tabular-nums" : "tabular-nums text-muted-foreground"}>{n}</span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                </div>
            )}

            {/* Navigation Workspace Tabs */}
            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList className="bg-muted/60 p-1">
                    <TabsTrigger value="attendance" className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" /> Shift &amp; clock desk
                    </TabsTrigger>
                    <TabsTrigger value="leaves" className="flex items-center gap-1.5">
                        <CalendarDays className="h-3.5 w-3.5" /> Leave ({leaveRequests.length})
                    </TabsTrigger>
                    <TabsTrigger value="payslips" className="flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5" /> Payslips ({payslips.length})
                    </TabsTrigger>
                    <TabsTrigger value="tasks" className="flex items-center gap-1.5">
                        <CheckSquare className="h-3.5 w-3.5" /> Project tasks ({tasks.length})
                    </TabsTrigger>
                    {showFiles && (
                        <TabsTrigger value="files" className="flex items-center gap-1.5">
                            <FolderOpen className="h-3.5 w-3.5" /> {data.employee.id === files?.ownId ? "My tasks & files" : "Files"}
                        </TabsTrigger>
                    )}
                </TabsList>
                <Link href="/hr/portal/performance" className="text-sm font-medium text-primary underline-offset-4 hover:underline">My reviews and goals →</Link>
                </div>

                {/* ========================================================================= */}
                {/* TAB 1: ATTENDANCE & LIVE CLOCK DESK */}
                {/* ========================================================================= */}
                <TabsContent value="attendance" className="space-y-4">
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                        {/* Live Digital Timeclock Widget */}
                        <Card className="shadow-xs">
                            <CardHeader className="pb-3">
                                <CardTitle className="text-base flex items-center justify-between">
                                    <span className="flex items-center gap-2">
                                        <Clock className="h-4 w-4 text-primary" /> Web timeclock
                                    </span>
                                    <Badge variant="outline" className="text-xs text-primary border-primary/30">
                                        Live
                                    </Badge>
                                </CardTitle>
                                <CardDescription className="text-xs">
                                    {currentDateString}
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                {/* Digital Digits */}
                                <div className="text-center py-3 bg-muted/40 rounded-xl border tabular-nums">
                                    <span className="text-3xl font-semibold tracking-tight text-foreground">
                                        {currentTime || "--:--:--"}
                                    </span>
                                    <p className="text-xs text-muted-foreground mt-1">Time on this device</p>
                                </div>

                                {/* Today's Status */}
                                <div className="space-y-2 text-xs">
                                    <div className="flex justify-between items-center py-1.5 border-b">
                                        <span className="text-muted-foreground">Clocked in:</span>
                                        <span className="tabular-nums font-semibold">
                                            {todayAttendance?.checkIn ? format(new Date(todayAttendance.checkIn), "hh:mm:ss a") : "Not clocked in"}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center py-1.5 border-b">
                                        <span className="text-muted-foreground">Clocked out:</span>
                                        <span className="tabular-nums font-semibold">
                                            {todayAttendance?.checkOut ? format(new Date(todayAttendance.checkOut), "hh:mm:ss a") : "—"}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center py-1.5 border-b">
                                        <span className="text-muted-foreground">Hours today:</span>
                                        <span className="tabular-nums font-semibold text-primary">
                                            {todayAttendance?.workingHours ? `${todayAttendance.workingHours} hrs` : "—"}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center py-1.5">
                                        <span className="text-muted-foreground">Status today:</span>
                                        <Badge variant={isClockedInToday ? "default" : "outline"} className="text-xs">
                                            {todayAttendance?.status ? words(todayAttendance.status) : "Not recorded"}
                                        </Badge>
                                    </div>
                                </div>

                                {/* Clock Actions */}
                                <div className="space-y-2">
                                    {!isClockedInToday ? (
                                        <Button
                                            onClick={handleClockIn}
                                            disabled={isPending}
                                            size="lg" className="w-full gap-2"
                                        >
                                            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                                            Clock in
                                        </Button>
                                    ) : !isClockedOutToday ? (
                                        <Button
                                            onClick={handleClockOut}
                                            disabled={isPending}
                                            variant="destructive"
                                            size="lg"
                                            className="w-full gap-2"
                                        >
                                            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
                                            Clock out
                                        </Button>
                                    ) : null}
                                    {isClockedInToday && !isClockedOutToday && (
                                        <Button onClick={handleBreak} disabled={isPending} variant="outline" size="lg" className="w-full">
                                            {todayAttendance?.onBreak ? "End break" : "Start break"}
                                            {todayAttendance?.breakMinutes ? <span className="ml-1 text-xs text-muted-foreground">({todayAttendance.breakMinutes} min so far)</span> : null}
                                        </Button>
                                    )}
                                    {isClockedOutToday && (
                                        <div className="p-3 bg-success-tint border border-success/30 rounded-lg text-center text-xs text-success font-medium">
                                            Day logged. Ask for a correction below if the times are wrong.
                                        </div>
                                    )}
                                </div>
                            </CardContent>
                        </Card>

                        {/* This week, day by day */}
                        <div className="lg:col-span-2">
                            <MyAttendanceWeek employeeId={data.employee.id} refreshKey={weekRefresh} />
                        </div>
                    </div>
                </TabsContent>

                {/* ========================================================================= */}
                {/* TAB 2: LEAVE MANAGEMENT & BALANCES */}
                {/* ========================================================================= */}
                <TabsContent value="leaves" className="space-y-6">
                    {/* Leave balances: one card per leave type the business has set up */}
                    {leaveBalances.length === 0 ? (
                        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                            Your business hasn&apos;t set up leave types yet. Ask your HR manager to add them.
                        </p>
                    ) : (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {leaveBalances.map((b) => (
                                <Card key={b.leaveTypeId}>
                                    <CardHeader className="pb-2">
                                        <CardDescription className="text-xs font-semibold">{b.name} ({b.code})</CardDescription>
                                        <CardTitle className="text-2xl font-semibold tabular-nums">
                                            {b.available === null ? `${b.used} days taken` : `${b.available} / ${b.total} days`}
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent className="space-y-2">
                                        {b.total !== null && b.total > 0 && <Progress value={Math.min(100, (b.used / b.total) * 100)} className="h-2" aria-label={`${b.name} used`} />}
                                        <div className="flex justify-between text-xs text-muted-foreground">
                                            <span>Used: {b.used}d</span>
                                            <span>Pending: {b.pending}d</span>
                                        </div>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    )}

                    {data.compOff.enabled && (
                        <CompOffCard employeeId={data.employee.id} requests={data.compOff.requests} onChanged={async () => {
                            const updated = await getEmployeePortalData(data.employee.id)
                            if (updated) setData(updated)
                        }} />
                    )}

                    {/* Leave History with Apply Button */}
                    <Card>
                        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b">
                            <div>
                                <CardTitle className="text-base">Leave applications &amp; history</CardTitle>
                                <CardDescription className="text-xs">
                                    Review submitted time-off requests and manager approval status.
                                </CardDescription>
                            </div>
                            <Button
                                size="sm"
                                onClick={() => setOpenLeaveModal(true)}
                                className="gap-1.5"
                            >
                                <Plus className="h-3.5 w-3.5" /> Apply for leave
                            </Button>
                        </CardHeader>
                        <CardContent className="p-0">
                            <div>
                                <table className="w-full text-xs text-left">
                                    <thead className="bg-muted/40 border-b text-muted-foreground text-xs">
                                        <tr>
                                            <th className="py-2.5 px-4">Leave type</th>
                                            <th className="py-2.5 px-4">Dates</th>
                                            <th className="py-2.5 px-4 text-center">Days</th>
                                            <th className="py-2.5 px-4">Reason</th>
                                            <th className="py-2.5 px-4">Submitted</th>
                                            <th className="py-2.5 px-4 text-right">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/60">
                                        {leaveRequests.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} className="py-8 text-center text-muted-foreground">
                                                    No leave applications recorded.
                                                </td>
                                            </tr>
                                        ) : (
                                            leaveRequests.map((req) => (
                                                <tr key={req.id} className="hover:bg-muted/30 transition-colors">
                                                    <td className="py-2.5 px-4 font-semibold text-foreground">
                                                        {req.leaveTypeName ?? req.type}
                                                    </td>
                                                    <td className="py-2.5 px-4 font-medium">
                                                        {format(new Date(req.startDate), "dd MMM yyyy")}
                                                        {req.startDate !== req.endDate && ` - ${format(new Date(req.endDate), "dd MMM yyyy")}`}
                                                    </td>
                                                    <td className="py-2.5 px-4 text-center tabular-nums font-semibold">
                                                        {req.days}d
                                                    </td>
                                                    <td className="py-2.5 px-4 text-muted-foreground max-w-xs truncate">
                                                        {req.reason}
                                                    </td>
                                                    <td className="py-2.5 px-4 text-muted-foreground text-xs">
                                                        {format(new Date(req.createdAt), "dd MMM yyyy")}
                                                    </td>
                                                    <td className="py-2.5 px-4 text-right">
                                                        <Badge
                                                            variant={
                                                                req.status === "APPROVED"
                                                                    ? "default"
                                                                    : req.status === "REJECTED"
                                                                    ? "destructive"
                                                                    : "secondary"
                                                            }
                                                            className="text-xs"
                                                        >
                                                            {words(req.status)}
                                                        </Badge>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* ========================================================================= */}
                {/* TAB 3: PAYSLIPS & SALARY */}
                {/* ========================================================================= */}
                <TabsContent value="payslips" className="space-y-4">
                    <Card>
                        <CardHeader className="border-b">
                            <CardTitle className="text-base flex items-center justify-between">
                                <span>Monthly payslips &amp; tax records</span>
                                <Badge variant="secondary" className="text-xs">
                                    {payslips.length} {payslips.length === 1 ? "slip" : "slips"}
                                </Badge>
                            </CardTitle>
                            <CardDescription className="text-xs">
                                Your salary slips with earnings and deductions
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="p-0">
                            <div>
                                <table className="w-full text-xs text-left">
                                    <thead className="bg-muted/40 border-b text-muted-foreground text-xs">
                                        <tr>
                                            <th className="py-2.5 px-4">Slip number</th>
                                            <th className="py-2.5 px-4">Pay period</th>
                                            <th className="py-2.5 px-4 text-right">Gross pay</th>
                                            <th className="py-2.5 px-4 text-right">Total deductions</th>
                                            <th className="py-2.5 px-4 text-right">Net take-home pay</th>
                                            <th className="py-2.5 px-4 text-center">Status</th>
                                            <th className="py-2.5 px-4 text-right">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/60">
                                        {payslips.length === 0 ? (
                                            <tr>
                                                <td colSpan={7} className="py-8 text-center text-muted-foreground">
                                                    No monthly payslips issued yet. Once payroll is processed, slips will appear here.
                                                </td>
                                            </tr>
                                        ) : (
                                            payslips.map((slip) => (
                                                <tr key={slip.id} className="hover:bg-muted/30 transition-colors">
                                                    <td className="py-2.5 px-4 font-mono font-semibold text-primary">
                                                        {slip.slipNumber}
                                                    </td>
                                                    <td className="py-2.5 px-4 font-medium text-foreground">
                                                        {format(new Date(slip.periodYear, slip.periodMonth - 1, 1), "MMMM yyyy")}
                                                    </td>
                                                    <td className="py-2.5 px-4 text-right tabular-nums">
                                                        {formatMoney(Number(slip.totalGross))}
                                                    </td>
                                                    <td className="py-2.5 px-4 text-right tabular-nums">
                                                        -{formatMoney(Number(slip.totalDeductions))}
                                                    </td>
                                                    <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-foreground">
                                                        {formatMoney(Number(slip.netSalary))}
                                                    </td>
                                                    <td className="py-2.5 px-4 text-center">
                                                        <Badge variant={slip.status === "PAID" ? "default" : "outline"} className="text-xs">
                                                            {words(slip.status)}
                                                        </Badge>
                                                    </td>
                                                    <td className="py-2.5 px-4 text-right">
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            className="gap-1"
                                                            onClick={() => setSelectedPayslip(slip)}
                                                        >
                                                            <FileText className="h-3 w-3" /> View slip
                                                        </Button>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {showFiles && (
                    <TabsContent value="files" className="space-y-4">
                        {data.employee.id === files?.ownId && <MyTasksCard today={files.today} />}
                        {data.employee.id === files?.ownId && <LetterRequestCard />}
                        <EmployeeLettersCard key={`l-${data.employee.id}`} employeeId={files?.manager ? data.employee.id : undefined} manager={files?.manager} />
                        <EmployeeFilesCard key={data.employee.id} employeeId={files?.manager ? data.employee.id : undefined} manager={files?.manager} />
                    </TabsContent>
                )}

                {/* ========================================================================= */}
                {/* TAB 4: MY DELIVERABLES & TASKS */}
                {/* ========================================================================= */}
                <TabsContent value="tasks" className="space-y-4">
                    <Card>
                        <CardHeader className="border-b">
                            <CardTitle className="text-base flex items-center justify-between">
                                <span>Assigned project deliverables</span>
                                <Badge variant="secondary" className="text-xs">
                                    {tasks.length} Total Tasks
                                </Badge>
                            </CardTitle>
                            <CardDescription className="text-xs">
                                Deliverables and backlog items assigned to you across active client contracts.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="p-0">
                            <div>
                                <table className="w-full text-xs text-left">
                                    <thead className="bg-muted/40 border-b text-muted-foreground text-xs">
                                        <tr>
                                            <th className="py-2.5 px-4">Task code</th>
                                            <th className="py-2.5 px-4">Title</th>
                                            <th className="py-2.5 px-4">Project</th>
                                            <th className="py-2.5 px-4">Due date</th>
                                            <th className="py-2.5 px-4 text-center">Priority</th>
                                            <th className="py-2.5 px-4 text-right">Status action</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/60">
                                        {tasks.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} className="py-8 text-center text-muted-foreground">
                                                    No project tasks currently assigned.
                                                </td>
                                            </tr>
                                        ) : (
                                            tasks.map((task) => (
                                                <tr key={task.id} className="hover:bg-muted/30 transition-colors">
                                                    <td className="py-2.5 px-4 font-mono font-semibold text-primary">
                                                        {task.taskCode}
                                                    </td>
                                                    <td className="py-2.5 px-4 font-medium text-foreground">
                                                        {task.title}
                                                    </td>
                                                    <td className="py-2.5 px-4 text-muted-foreground">
                                                        <span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded mr-1.5">
                                                            {task.projectCode}
                                                        </span>
                                                        {task.projectName}
                                                    </td>
                                                    <td className="py-2.5 px-4 font-medium text-muted-foreground">
                                                        {task.dueDate ? format(new Date(task.dueDate), "dd MMM yyyy") : "—"}
                                                    </td>
                                                    <td className="py-2.5 px-4 text-center">
                                                        <Badge
                                                            variant="outline"
                                                            className={`text-xs ${
                                                                task.priority === "HIGH" || task.priority === "URGENT"
                                                                    ? "border-danger/60 text-danger"
                                                                    : ""
                                                            }`}
                                                        >
                                                            {task.priority}
                                                        </Badge>
                                                    </td>
                                                    <td className="py-2.5 px-4 text-right">
                                                        <Select
                                                            value={task.status}
                                                            onValueChange={(val: ProjectTaskStatus) => handleTaskStatusChange(task.id, val)}
                                                            disabled={isPending}
                                                        >
                                                            <SelectTrigger size="sm" aria-label="Backlog" className="w-28 ml-auto">
                                                                <SelectValue />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                <SelectItem value="BACKLOG">Backlog</SelectItem>
                                                                <SelectItem value="TODO">To do</SelectItem>
                                                                <SelectItem value="IN_PROGRESS">In progress</SelectItem>
                                                                <SelectItem value="IN_REVIEW">In review</SelectItem>
                                                                <SelectItem value="DONE">Done</SelectItem>
                                                            </SelectContent>
                                                        </Select>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>

            {/* Apply for Leave Modal */}
            <Dialog open={openLeaveModal} onOpenChange={setOpenLeaveModal}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <CalendarDays className="h-5 w-5 text-primary" /> Apply for leave
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Submit a time-off request for manager approval.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleApplyLeave} className="space-y-4 py-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="pl-type" className="text-xs font-semibold">Leave type</Label>
                            <Select
                                value={leaveForm.leaveTypeId}
                                onValueChange={(val) => setLeaveForm({ ...leaveForm, leaveTypeId: val, halfDay: leaveForm.halfDay && !!data.leaveTypes.find((t) => t.id === val)?.allowHalfDay })}
                            >
                                <SelectTrigger id="pl-type">
                                    <SelectValue placeholder="Choose a leave type" />
                                </SelectTrigger>
                                <SelectContent>
                                    {leaveBalances.map((b) => (
                                        <SelectItem key={b.leaveTypeId} value={b.leaveTypeId}>
                                            {b.name} ({b.code}){b.available !== null ? ` — ${b.available}d left` : ""}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {data.leaveTypes.find((t) => t.id === leaveForm.leaveTypeId)?.allowHalfDay && (
                            <label className="flex items-center gap-2 text-xs">
                                <input type="checkbox" className="h-4 w-4 accent-primary" checked={leaveForm.halfDay} onChange={(e) => setLeaveForm({ ...leaveForm, halfDay: e.target.checked })} />
                                Half day (one working day)
                            </label>
                        )}

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Start date</Label>
                                <Input aria-label="Start date" min={leaveMin} max={leaveMax}
                                    type="date"
                                    value={leaveForm.startDate}
                                    onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                                    required
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">End date</Label>
                                <Input aria-label="End date" min={leaveMin} max={leaveMax}
                                    type="date"
                                    value={leaveForm.halfDay ? leaveForm.startDate : leaveForm.endDate}
                                    disabled={leaveForm.halfDay}
                                    onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                                    required
                                />
                            </div>
                        </div>

                        <div className="p-2.5 bg-muted/40 rounded-lg text-xs flex justify-between items-center text-muted-foreground">
                            <span>Working days:</span>
                            <span className="font-semibold text-foreground tabular-nums">{calculatedLeaveDays} Day(s)</span>
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">Reason for leave</Label>
                            <Textarea aria-label="Reason for leave"
                                placeholder="State the reason for taking time off..."
                                value={leaveForm.reason}
                                onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                                className="text-xs min-h-[80px]"
                                required
                            />
                        </div>

                        <DialogFooter className="pt-2">
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setOpenLeaveModal(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                size="sm"
                                disabled={isPending}
                                className="gap-1.5"
                            >
                                {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                Send request
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* View Payslip Dialog */}
            {selectedPayslip && (
                <Dialog open={Boolean(selectedPayslip)} onOpenChange={(open) => !open && setSelectedPayslip(null)}>
                    <DialogContent className="sm:max-w-2xl">
                        <DialogHeader className="border-b pb-3">
                            <div className="flex justify-between items-center pr-6">
                                <div>
                                    <DialogTitle className="text-base font-semibold">
                                        Payslip {selectedPayslip.slipNumber}
                                    </DialogTitle>
                                    <DialogDescription className="text-xs">
                                        Pay period: {format(new Date(selectedPayslip.periodYear, selectedPayslip.periodMonth - 1, 1), "MMMM yyyy")}
                                    </DialogDescription>
                                </div>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => window.print()}
                                    className="gap-1.5"
                                >
                                    <Printer className="h-3.5 w-3.5" /> Print
                                </Button>
                            </div>
                        </DialogHeader>

                        <div className="space-y-4 py-2 text-xs font-sans">
                            {/* Employee Info Header */}
                            <div className="grid grid-cols-2 p-3 bg-muted/40 rounded-lg gap-2 text-foreground">
                                <div>
                                    <p className="text-xs text-muted-foreground font-semibold">Employee name</p>
                                    <p className="font-semibold text-foreground text-sm">{employee.displayName}</p>
                                    <p className="text-xs text-muted-foreground mt-0.5">ID: {employee.employeeNumber}</p>
                                </div>
                                <div className="text-right">
                                    <p className="text-xs text-muted-foreground font-semibold">Department &amp; title</p>
                                    <p className="font-medium text-foreground">{employee.designationTitle}</p>
                                    <p className="text-xs text-muted-foreground mt-0.5">{employee.departmentName}</p>
                                </div>
                            </div>

                            {/* Earnings & Deductions Split */}
                            <div className="grid grid-cols-2 gap-4">
                                {/* Earnings */}
                                <div className="p-3 border rounded-lg space-y-2">
                                    <p className="font-semibold text-xs border-b pb-1">
                                        Earnings
                                    </p>
                                    <div className="space-y-1.5 text-xs">
                                        <div className="flex justify-between">
                                            <span className="text-muted-foreground">Basic salary</span>
                                            <span className="tabular-nums font-medium">{formatMoney(Number(selectedPayslip.basicSalary))}</span>
                                        </div>
                                        {(india || Number(selectedPayslip.hra) > 0) && <div className="flex justify-between">
                                            <span className="text-muted-foreground">House Rent (HRA)</span>
                                            <span className="tabular-nums font-medium">{formatMoney(Number(selectedPayslip.hra))}</span>
                                        </div>}
                                        {(india || Number(selectedPayslip.conveyance) > 0) && <div className="flex justify-between">
                                            <span className="text-muted-foreground">Conveyance allowance</span>
                                            <span className="tabular-nums font-medium">{formatMoney(Number(selectedPayslip.conveyance))}</span>
                                        </div>}
                                        {(india || Number(selectedPayslip.medical) > 0) && <div className="flex justify-between">
                                            <span className="text-muted-foreground">Medical allowance</span>
                                            <span className="tabular-nums font-medium">{formatMoney(Number(selectedPayslip.medical))}</span>
                                        </div>}
                                        <div className="flex justify-between">
                                            <span className="text-muted-foreground">Special allowance</span>
                                            <span className="tabular-nums font-medium">{formatMoney(Number(selectedPayslip.specialAllowance))}</span>
                                        </div>
                                        <div className="pt-2 border-t flex justify-between font-semibold">
                                            <span>Total gross</span>
                                            <span className="tabular-nums">{formatMoney(Number(selectedPayslip.totalGross))}</span>
                                        </div>
                                    </div>
                                </div>

                                {/* Deductions */}
                                <div className="p-3 border rounded-lg space-y-2">
                                    <p className="font-semibold text-xs border-b pb-1">
                                        {india ? "Statutory deductions" : "Deductions"}
                                    </p>
                                    <div className="space-y-1.5 text-xs">
                                        {(india || Number(selectedPayslip.pfEmployee) > 0) && <div className="flex justify-between">
                                            <span className="text-muted-foreground">Provident Fund (PF)</span>
                                            <span className="tabular-nums font-medium">{formatMoney(Number(selectedPayslip.pfEmployee))}</span>
                                        </div>}
                                        {(india || Number(selectedPayslip.esiEmployee) > 0) && <div className="flex justify-between">
                                            <span className="text-muted-foreground">Employee ESI</span>
                                            <span className="tabular-nums font-medium">{formatMoney(Number(selectedPayslip.esiEmployee))}</span>
                                        </div>}
                                        {(india || Number(selectedPayslip.professionalTax) > 0) && <div className="flex justify-between">
                                            <span className="text-muted-foreground">Professional tax</span>
                                            <span className="tabular-nums font-medium">{formatMoney(Number(selectedPayslip.professionalTax))}</span>
                                        </div>}
                                        <div className="flex justify-between">
                                            <span className="text-muted-foreground">{india ? "Income Tax (TDS)" : "Income tax withheld"}</span>
                                            <span className="tabular-nums font-medium">{formatMoney(Number(selectedPayslip.tdsDeduction))}</span>
                                        </div>
                                        {Number(selectedPayslip.unpaidLeaveDeduction) > 0 && <div className="flex justify-between">
                                            <span className="text-muted-foreground">Unpaid leave</span>
                                            <span className="tabular-nums font-medium">{formatMoney(Number(selectedPayslip.unpaidLeaveDeduction))}</span>
                                        </div>}
                                        <div className="pt-2 border-t flex justify-between font-semibold">
                                            <span>Total deductions</span>
                                            <span className="tabular-nums">{formatMoney(Number(selectedPayslip.totalDeductions))}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            {Number(selectedPayslip.superAmount) > 0 && (
                                <div className="p-3 border rounded-lg flex justify-between text-xs">
                                    <span className="text-muted-foreground">Super paid by your employer ({Number(selectedPayslip.superRate)}%, not deducted)</span>
                                    <span className="tabular-nums font-medium">{formatMoney(Number(selectedPayslip.superAmount))}</span>
                                </div>
                            )}

                            {/* Net Take-Home Callout */}
                            <div className="p-4 rounded-lg bg-primary/10 border border-primary/30 flex justify-between items-baseline">
                                <span className="font-semibold text-sm text-foreground">Net pay</span>
                                <span className="text-2xl font-semibold tabular-nums text-primary">
                                    {formatMoney(Number(selectedPayslip.netSalary))}
                                </span>
                            </div>

                            <p className="text-xs text-muted-foreground text-center">
                                This is a computer-generated salary payslip authorized by the organization&apos;s payroll department.
                            </p>
                        </div>
                    </DialogContent>
                </Dialog>
            )}
        </div>
    )
}
