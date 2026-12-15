import { describe, expect, it } from "vitest"
import { checkWebhookTarget, isPrivateAddress } from "@/lib/smtp-guard"

describe("isPrivateAddress", () => {
    it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "::ffff:10.0.0.1"])(
        "treats %s as private",
        (ip) => expect(isPrivateAddress(ip)).toBe(true)
    )
    it.each(["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700::1111"])("treats %s as public", (ip) =>
        expect(isPrivateAddress(ip)).toBe(false)
    )
})

describe("network targets", () => {
    it("rejects webhooks that are not https", async () => {
        expect(await checkWebhookTarget("http://example.com/hook")).toMatch(/https/)
        expect(await checkWebhookTarget("not a url")).toMatch(/not valid/)
    })

    it("rejects webhooks on private addresses", async () => {
        expect(await checkWebhookTarget("https://127.0.0.1/hook")).toMatch(/public/)
        expect(await checkWebhookTarget("https://169.254.169.254/latest/meta-data")).toMatch(/public/)
    })

    it("allows a public IP", async () => {
        expect(await checkWebhookTarget("https://1.1.1.1/hook")).toBeNull()
    })
})
