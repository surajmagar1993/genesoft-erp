import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { weekStartOf } from "@/lib/timesheets"
import { createProjectInvoice, deleteProjectTime, logProjectTime } from "@/app/actions/projects"
import { deleteInvoice } from "@/app/actions/sales/invoices"
import { getTimesheetWeek, reopenTimesheet, submitTimesheet } from "@/app/actions/timesheets"
import { decideApproval, myApprovals, saveApprovalRule } from "@/app/actions/approvals"
import { actAs, addUser, createTestTenant } from "./helpers"

describe("timesheets (Phase 6 Step 5)", () => {
    it("weeks are Monday to Sunday on UTC days", () => {
        expect(weekStartOf("2026-12-02").toISOString()).toBe("2026-11-30T00:00:00.000Z") // Wednesday
        expect(weekStartOf("2026-11-30").toISOString()).toBe("2026-11-30T00:00:00.000Z") // Monday
        expect(weekStartOf("2026-12-06").toISOString()).toBe("2026-11-30T00:00:00.000Z") // Sunday
        expect(weekStartOf(new Date("2026-12-07T23:30:00Z")).toISOString()).toBe("2026-12-07T00:00:00.000Z")
    })

    it("a submitted week waits for approval and freezes; only approved hours are invoiced once a rule exists", async () => {
        const { tenant, user: admin } = await createTestTenant({ country: "AE", currency: "AED" })
        const staff = await addUser(tenant.id, "USER")
        const colleague = await addUser(tenant.id, "USER")
        const client = await prisma.contact.create({ data: { tenantId: tenant.id, displayName: "Client Co" } })
        const emp = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E-1", firstName: "Asha", displayName: "Asha", email: staff.email, basicSalary: 1000 } as never })
        const project = await prisma.project.create({ data: { tenantId: tenant.id, projectCode: "P-1", name: "Website", clientId: client.id } as never })
        await prisma.projectMember.create({ data: { tenantId: tenant.id, projectId: project.id, employeeId: emp.id, hourlyRate: 100 } })
        const log = (workDate: string, hours: number) => logProjectTime({ projectId: project.id, employeeId: emp.id, workDate, hours, description: "Build", isBillable: true })

        // Without a rule: submitting approves at once, and billing works as before (every billable hour)
        actAs(staff)
        expect((await log("2026-11-02", 3)).success).toBe(true)
        expect(unwrap(await submitTimesheet(emp.id, "2026-11-04"))).toEqual({ status: "APPROVED" })
        expect((await log("2026-11-03", 1)).error).toMatch(/approved: reopen/)
        expect(await reopenTimesheet((await prisma.timesheet.findFirstOrThrow({ where: { tenantId: tenant.id } })).id)).toMatchObject({ success: false }) // approved: Projects full only

        // With a timesheet rule (an admin approves)
        actAs(admin)
        unwrap(await saveApprovalRule(null, { docType: "TIMESHEET", minAmount: 0, steps: [{ approver: "ADMIN" }] }))
        actAs(staff)
        expect((await log("2026-11-10", 5)).success).toBe(true)
        expect((await log("2026-11-17", 2)).success).toBe(true) // a week never submitted
        // A colleague without HR edit can't submit someone else's week (HR edit may act for anyone, like other self-service)
        await prisma.tenant.update({ where: { id: tenant.id }, data: { settings: { team: { access: { [colleague.id]: { hr: "VIEW" } } } } } as never })
        actAs(colleague)
        expect(await submitTimesheet(emp.id, "2026-11-10")).toMatchObject({ success: false, error: expect.stringMatching(/your own/) })
        actAs(staff)
        expect(unwrap(await submitTimesheet(emp.id, "2026-11-10"))).toEqual({ status: "SUBMITTED" })
        expect(await submitTimesheet(emp.id, "2026-11-10")).toMatchObject({ success: false })
        expect(await submitTimesheet(emp.id, "2026-11-24")).toMatchObject({ success: false, error: expect.stringMatching(/no time/) })
        const entry = await prisma.projectTimeEntry.findFirstOrThrow({ where: { tenantId: tenant.id, hours: 5 } })
        expect((await deleteProjectTime(entry.id)).error).toMatch(/waiting for approval/)

        // The waiting week isn't billed even if the rule is removed meanwhile
        const rule = await prisma.approvalRule.findFirstOrThrow({ where: { tenantId: tenant.id, docType: "TIMESHEET" } })
        await prisma.approvalRule.delete({ where: { id: rule.id } })
        expect(await createProjectInvoice({ projectId: project.id, mode: "TIME", from: "2026-11-09", to: "2026-11-15" })).toMatchObject({ success: false })
        await prisma.approvalRule.create({ data: { tenantId: tenant.id, docType: "TIMESHEET", minAmount: 0, steps: rule.steps as never } })
        // Bad ranges are refused, never widened
        expect(await createProjectInvoice({ projectId: project.id, mode: "TIME", from: "2026-11-15T00:00:00Z" })).toMatchObject({ success: false, error: expect.stringMatching(/valid/) })
        expect(await createProjectInvoice({ projectId: project.id, mode: "TIME", from: "2026-11-20", to: "2026-11-10" })).toMatchObject({ success: false, error: expect.stringMatching(/on or before/) })

        // Rejected: open for changes again; resubmitted and approved
        actAs(admin)
        const rows = unwrap(await myApprovals())
        expect(rows.map((r) => [r.title, r.party])).toEqual([["Timesheet, week of 9 Nov 2026", "Asha"]])
        unwrap(await decideApproval(rows[0].id, "REJECTED", "Split by task"))
        actAs(staff)
        expect(unwrap(await getTimesheetWeek(emp.id, "2026-11-12")).status).toBe("REJECTED")
        expect((await log("2026-11-11", 1)).success).toBe(true)
        unwrap(await submitTimesheet(emp.id, "2026-11-10"))
        actAs(admin)
        unwrap(await decideApproval(unwrap(await myApprovals())[0].id, "APPROVED"))
        expect(unwrap(await getTimesheetWeek(emp.id, "2026-11-10"))).toMatchObject({ status: "APPROVED", approvalOn: true })

        // Billing: approved weeks only (3 h from the first week + 6 h), the date range narrows it, the unsubmitted week waits
        actAs(staff)
        expect(await createProjectInvoice({ projectId: project.id, mode: "TIME", from: "2026-11-15" })).toMatchObject({ success: false, error: expect.stringMatching(/approved weeks/) })
        const inv = await createProjectInvoice({ projectId: project.id, mode: "TIME", to: "2026-11-30" })
        expect(inv.success).toBe(true)
        const line = await prisma.invoiceItem.findFirstOrThrow({ where: { invoiceId: inv.invoiceId! } })
        expect(Number(line.quantity)).toBe(9)
        expect(await prisma.projectTimeEntry.count({ where: { tenantId: tenant.id, isBilled: false } })).toBe(1)

        // Invoiced hours can't be deleted, and their week can't be reopened (even by the admin)
        expect((await deleteProjectTime(entry.id)).error).toMatch(/invoice/)
        actAs(admin)
        const sheet = await prisma.timesheet.findFirstOrThrow({ where: { tenantId: tenant.id, weekStart: new Date("2026-11-09T00:00:00Z") } })
        expect(await reopenTimesheet(sheet.id)).toMatchObject({ success: false, error: expect.stringMatching(/invoiced/) })

        // Deleting the invoice gives the hours back: the week reopens and the hours can be billed again
        expect((await deleteInvoice(inv.invoiceId!)).error).toBeNull()
        expect(await prisma.projectTimeEntry.count({ where: { tenantId: tenant.id, isBilled: true } })).toBe(0)
        expect(unwrap(await reopenTimesheet(sheet.id))).toEqual({ status: "DRAFT" })
        expect(await prisma.tenantAuditLog.count({ where: { tenantId: tenant.id, action: "TIMESHEET_REOPENED" } })).toBe(1)
    })
})
