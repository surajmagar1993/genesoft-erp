"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { ChoiceGroup } from "@/components/ui/choice-group"
import { ListPager } from "@/components/list-pager"
import { LocalDateTime } from "@/components/local-date-time"
import { markAllAsRead, markNotificationAsRead, type Notification } from "@/app/actions/notifications"
import { toast } from "sonner"

export function NotificationsList({ items, total, unread, page, pageSize, unreadOnly }: { items: Notification[]; total: number; unread: number; page: number; pageSize: number; unreadOnly: boolean }) {
    const router = useRouter()
    const pathname = usePathname()
    const [rows, setRows] = useState(items)
    const [unreadCount, setUnreadCount] = useState(unread)

    const markRead = async (n: Notification) => {
        if (n.is_read) return
        setRows((r) => r.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)))
        setUnreadCount((c) => Math.max(0, c - 1))
        const res = await markNotificationAsRead(n.id).catch(() => null)
        if (!res?.success) {
            setRows((r) => r.map((x) => (x.id === n.id ? { ...x, is_read: false } : x)))
            setUnreadCount((c) => c + 1)
            toast.error("Couldn't mark it as read", { description: res?.error ?? "Try again in a moment." })
        }
    }

    const markAll = async () => {
        const before = { rows, unreadCount }
        setRows((r) => r.map((x) => ({ ...x, is_read: true })))
        setUnreadCount(0)
        const res = await markAllAsRead().catch(() => null)
        if (!res?.success) {
            setRows(before.rows)
            setUnreadCount(before.unreadCount)
            toast.error("Couldn't mark them as read", { description: res?.error ?? "Try again in a moment." })
        } else router.refresh()
    }

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <ChoiceGroup
                    label="Show"
                    value={unreadOnly ? "unread" : "all"}
                    options={[{ value: "all", label: "All" }, { value: "unread", label: `Unread (${unreadCount})` }]}
                    onChange={(v) => router.push(v === "unread" ? `${pathname}?view=unread` : pathname)}
                />
                {unreadCount > 0 && <Button variant="outline" size="sm" onClick={markAll}>Mark all as read</Button>}
            </div>
            {rows.length === 0 ? (
                <p className="rounded-lg border p-8 text-center text-sm text-muted-foreground">{unreadOnly ? "No unread notifications." : "No notifications yet."}</p>
            ) : (
                <ul className="divide-y rounded-lg border">
                    {rows.map((n) => (
                        <li key={n.id} className={`flex items-start gap-3 p-4 ${n.is_read ? "" : "bg-primary/5"}`}>
                            <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${n.is_read ? "bg-transparent" : "bg-primary"}`} />
                            <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                                    <p className={`text-sm ${n.is_read ? "font-medium" : "font-semibold"}`}>
                                        {n.title}
                                        {!n.is_read && <span className="sr-only"> (unread)</span>}
                                    </p>
                                    <span className="text-xs text-muted-foreground"><LocalDateTime value={n.created_at} /></span>
                                </div>
                                {n.description && <p className="text-sm text-muted-foreground">{n.description}</p>}
                                <div className="flex flex-wrap gap-2 pt-1">
                                    {n.link && (
                                        <Button size="sm" variant="outline" asChild>
                                            <Link href={n.link} onClick={() => markRead(n)}>Open</Link>
                                        </Button>
                                    )}
                                    {!n.is_read && <Button size="sm" variant="ghost" onClick={() => markRead(n)}>Mark as read</Button>}
                                </div>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            <ListPager total={total} page={page} pageSize={pageSize} label="Notifications" />
        </div>
    )
}
