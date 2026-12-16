import { listNotifications } from "@/app/actions/notifications"
import { NotificationsList } from "./notifications-list"

export const metadata = { title: "Notifications | Genesoft ERP" }

export const dynamic = "force-dynamic"

/** The signed-in member's own notifications (every member, no module needed, like the bell) */
export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ page?: string; view?: string }> }) {
    const sp = await searchParams
    const unreadOnly = sp.view === "unread"
    const res = await listNotifications(Number(sp.page) || 1, unreadOnly)
    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <div>
                <h1 className="text-xl font-semibold">Notifications</h1>
                <p className="text-sm text-muted-foreground">Approvals waiting for you, decisions on what you submitted, and other things the app tells you about.</p>
            </div>
            {res.success
                ? <NotificationsList key={`${res.data.page}-${unreadOnly}`} {...res.data} unreadOnly={unreadOnly} />
                : <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{res.error}</p>}
        </div>
    )
}
