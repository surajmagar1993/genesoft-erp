import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { getOrganization } from "@/app/actions/hr/organization"
import { getEmployeePortalData } from "@/app/actions/hr/portal"
import { saveHoliday } from "@/app/actions/hr/holidays"
import { moduleForPath } from "@/lib/access"
import { businessToday } from "@/lib/attendance"
import { actAs, addUser, createTestTenant } from "./helpers"

const DAY = 86_400_000
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)

describe("My Space and Organization (Phase 2 Step 7)", () => {
    it("Organization is open to every member and shows work details only; birthdays and new joiners are worked out", async () => {
        expect(moduleForPath("/hr/organization")).toBeNull()
        const { tenant, user } = await createTestTenant()
        actAs(user)
        const dept = await prisma.department.create({ data: { tenantId: tenant.id, name: "Sales", code: "SAL" } as never })
        // Count from the business's day (India), not the test machine's
        const now = new Date(`${(await businessToday(tenant.id)).today}T00:00:00Z`).getTime()
        const soon = new Date(now + 5 * DAY)
        await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E1", firstName: "Ana", displayName: "Ana", email: "ana@example.test", departmentId: dept.id, basicSalary: 50000, joiningDate: new Date(Date.UTC(2024, 0, 1)), dateOfBirth: new Date(Date.UTC(1990, soon.getUTCMonth(), soon.getUTCDate())) } as never })
        await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E2", firstName: "Bo", displayName: "Bo", email: "bo@example.test", joiningDate: new Date(`${iso(now - 3 * DAY)}T00:00:00Z`) } as never })
        await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E3", firstName: "Cy", displayName: "Cy", email: "cy@example.test", status: "RESIGNED" } as never })
        await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E4", firstName: "Di", displayName: "Di", email: "di@example.test", joiningDate: new Date(`${iso(now + DAY)}T00:00:00Z`) } as never }) // starts tomorrow

        // a member with no HR access
        const staff = await addUser(tenant.id, "USER")
        actAs(staff)
        const o = await getOrganization()
        expect(o.people.map((p) => p.name)).toEqual(["Ana", "Bo", "Di"]) // people who left aren't listed
        expect(Object.keys(o.people[0]).sort()).toEqual(["department", "designation", "email", "id", "joined", "managerName", "name"])
        expect(o.birthdays.map((b) => [b.name, b.inDays])).toEqual([["Ana", 5]])
        expect(o.newJoiners.map((p) => p.name)).toEqual(["Bo"])
        expect(o.departments.find((d) => d.name === "Sales")?.members.map((m) => m.name)).toEqual(["Ana"])
    })

    it("the portal lists upcoming holidays, and managers see what's waiting for them", async () => {
        const { tenant, user } = await createTestTenant()
        actAs(user)
        const me = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E1", firstName: "Me", displayName: "Me", email: "me@example.test", userId: user.id } as never })
        unwrap(await saveHoliday({ date: iso(Date.now() + 10 * DAY), name: "Founders Day", isOptional: false }))
        await prisma.leave.create({ data: { tenantId: tenant.id, employeeId: me.id, type: "CASUAL", startDate: new Date(), endDate: new Date(), days: 1, reason: "x" } })
        const mine = (await getEmployeePortalData(me.id))!
        expect(mine.upcomingHolidays.map((h) => h.name)).toEqual(["Founders Day"])
        expect(mine.approvals).toEqual({ leaves: 1, compOff: 0, corrections: 0 })
        // HR Edit but not a manager: can't decide, so no waiting list
        const editor = await addUser(tenant.id, "USER")
        const theirsToo = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E3", firstName: "Ed", displayName: "Ed", email: "ed@example.test", userId: editor.id } as never })
        actAs(editor)
        expect((await getEmployeePortalData(theirsToo.id))!.approvals).toBeNull()
        actAs(user)

        const staff = await addUser(tenant.id, "USER")
        const theirs = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E2", firstName: "St", displayName: "St", email: "st@example.test", userId: staff.id } as never })
        await prisma.tenant.update({ where: { id: tenant.id }, data: { settings: { team: { access: { [staff.id]: { hr: "NONE" } } } } } as never })
        actAs(staff)
        expect((await getEmployeePortalData(theirs.id))!.approvals).toBeNull()
    })
})
