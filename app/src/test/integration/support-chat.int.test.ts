import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/system-email", () => ({ sendSystemEmail: vi.fn() }))

import { createTicket, getTicket } from "@/app/actions/support/tickets"
import { getTicketMessages, replyToTicket } from "@/app/actions/saas/admin"
import { unwrap } from "@/lib/action-result"
import { actAs, createTestTenant } from "./helpers"

describe("support chat", () => {
    it("shows each side the other's messages, and nothing to another business", async () => {
        const { user } = await createTestTenant({ role: "ADMIN" })
        const { user: staff } = await createTestTenant({ role: "SUPER_ADMIN" })
        const { user: stranger } = await createTestTenant({ role: "ADMIN" })

        actAs(user)
        const ticket = unwrap(await createTicket("Printer", "It is stuck"))

        actAs(staff)
        expect((await getTicketMessages(ticket.id)).map((m) => m.content)).toEqual(["It is stuck"])
        unwrap(await replyToTicket(ticket.id, "Try again now"))

        actAs(user)
        expect((await getTicket(ticket.id))?.messages.map((m) => [m.content, m.isFromAdmin])).toEqual([["It is stuck", false], ["Try again now", true]])

        actAs(stranger)
        expect(await getTicket(ticket.id)).toBeNull()
        await expect(getTicketMessages(ticket.id)).rejects.toThrow()
    })
})
