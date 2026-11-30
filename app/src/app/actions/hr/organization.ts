"use server"

import { prisma } from "@/lib/prisma"
import { getTenantId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { dayDate, localDay } from "@/lib/attendance-days"
import { hasLeavePolicies } from "@/lib/leave-types"
import { getEffectivePlan, planAllows } from "@/lib/plan-limits"
import { getPlanConfig } from "@/lib/plan-config"

const CURRENT = ["ACTIVE", "PROBATION", "ON_LEAVE"] as const
const DAY = 86_400_000

export interface OrgPerson { id: string; name: string; designation: string | null; department: string | null; managerName: string | null; email: string; joined: string }

/**
 * Organization page (every member): who works here and where, departments, birthdays (day and month only),
 * new joiners and the year's holidays. Work details only: no salary, phone, address or full date of birth.
 */
export async function getOrganization() {
    // Every member of a business whose plan includes HR (owner decision 2026-11-30: a staff directory, like Zoho People)
    const tenantId = await getTenantId()
    const [plan, config] = await Promise.all([getEffectivePlan(tenantId), getPlanConfig()])
    if (!planAllows(config, plan.tier, "hr")) throw new Error("HR isn't included in your plan")
    const { today, timeZone } = await businessToday(tenantId)
    const year = Number(today.slice(0, 4))
    const [people, departments, holidays, policies] = await Promise.all([
        prisma.employee.findMany({
            where: { tenantId, status: { in: [...CURRENT] } },
            orderBy: { displayName: "asc" },
            select: { id: true, displayName: true, email: true, joiningDate: true, dateOfBirth: true, departmentId: true, department: { select: { name: true } }, designation: { select: { title: true } }, manager: { select: { displayName: true } } },
        }),
        prisma.department.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true, manager: { select: { displayName: true } } } }),
        prisma.holiday.findMany({ where: { tenantId, date: { gte: dayDate(`${year}-01-01`), lte: dayDate(`${year}-12-31`) } }, orderBy: { date: "asc" }, select: { date: true, name: true, isOptional: true } }),
        hasLeavePolicies(tenantId),
    ])
    const t = dayDate(today).getTime()
    const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
    // Birthdays in the next 30 days, by day and month in the business's zone (29 Feb is 1 Mar in other years)
    const birthdays = people.flatMap((p) => {
        if (!p.dateOfBirth) return []
        const md = localDay(p.dateOfBirth, timeZone).slice(5)
        const on = (y: number) => dayDate(`${y}-${md === "02-29" && !leap(y) ? "03-01" : md}`)
        let next = on(year)
        if (next.getTime() < t) next = on(year + 1)
        const inDays = Math.round((next.getTime() - t) / DAY)
        return inDays <= 30 ? [{ id: p.id, name: p.displayName, date: next.toISOString().slice(0, 10), inDays }] : []
    }).sort((a, b) => a.inDays - b.inDays)
    const toPerson = (p: (typeof people)[number]): OrgPerson => ({ id: p.id, name: p.displayName, designation: p.designation?.title ?? null, department: p.department?.name ?? null, managerName: p.manager?.displayName ?? null, email: p.email, joined: p.joiningDate.toISOString().slice(0, 10) })
    return {
        today,
        people: people.map(toPerson),
        departments: [
            ...departments.map((d) => ({ id: d.id, name: d.name, head: d.manager?.displayName ?? null, members: people.filter((p) => p.departmentId === d.id).map((p) => ({ id: p.id, name: p.displayName })) })),
            ...(people.some((p) => !p.departmentId) ? [{ id: "none", name: "No department", head: null, members: people.filter((p) => !p.departmentId).map((p) => ({ id: p.id, name: p.displayName })) }] : []),
        ].filter((d) => d.members.length > 0 || d.id !== "none"),
        birthdays,
        // Joined on or before today, within the last 30 days (not those still to start)
        newJoiners: people.filter((p) => { const j = dayDate(p.joiningDate.toISOString().slice(0, 10)).getTime(); return j <= t && j >= t - 30 * DAY }).map(toPerson),
        holidays: policies ? holidays.map((h) => ({ date: h.date.toISOString().slice(0, 10), name: h.name, optional: h.isOptional })) : [],
    }
}
