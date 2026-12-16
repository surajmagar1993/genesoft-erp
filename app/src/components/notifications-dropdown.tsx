"use client"

import { useEffect, useState } from "react"
import { Bell } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { 
    getNotifications, 
    markNotificationAsRead, 
    markAllAsRead,
    Notification 
} from "@/app/actions/notifications"
import Link from "next/link"
import { useRouter } from "next/navigation"

export function NotificationsDropdown() {
    const router = useRouter()
    const [notifications, setNotifications] = useState<Notification[]>([])
    const [unreadCount, setUnreadCount] = useState(0)
    const [state, setState] = useState<"loading" | "ready" | "error">("loading")

    const fetchNotifications = async () => {
        const res = await getNotifications().catch(() => null)
        if (!res?.success) {
            // Keep what's shown; only say so when there's nothing to show
            setState((s) => (s === "ready" ? s : "error"))
            return
        }
        setNotifications(res.data.items)
        setUnreadCount(res.data.unread)
        setState("ready")
    }

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- loading notifications when the menu mounts
        fetchNotifications()
        // Polling every 60 seconds as a simple mechanism
        const interval = setInterval(fetchNotifications, 60000)
        return () => clearInterval(interval)
    }, [])

    // Shown as read straight away; put back if the server refuses
    const handleMarkAsRead = async (n: Notification) => {
        if (n.is_read) return
        setNotifications(prev => prev.map(x => x.id === n.id ? { ...x, is_read: true } : x))
        setUnreadCount(c => Math.max(0, c - 1))
        const res = await markNotificationAsRead(n.id).catch(() => null)
        if (!res?.success) {
            setNotifications(prev => prev.map(x => x.id === n.id ? { ...x, is_read: false } : x))
            setUnreadCount(c => c + 1)
        }
    }

    const handleMarkAllAsRead = async () => {
        const before = { notifications, unreadCount }
        setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
        setUnreadCount(0)
        const res = await markAllAsRead().catch(() => null)
        if (!res?.success) {
            setNotifications(before.notifications)
            setUnreadCount(before.unreadCount)
        }
    }

    return (
        <DropdownMenu onOpenChange={(open) => { if (open) fetchNotifications() }}>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="relative" aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}>
                    <Bell className="h-4 w-4" />
                    {unreadCount > 0 && (
                        <Badge
                            aria-hidden="true"
                            variant="destructive"
                            className="absolute -top-1 -right-1 h-4 min-w-4 px-1 flex items-center justify-center text-xs"
                        >
                            {unreadCount > 99 ? "99+" : unreadCount}
                        </Badge>
                    )}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-80">
                <div className="flex items-center justify-between px-4 py-2 border-b">
                    <span className="text-sm font-semibold">Notifications</span>
                </div>
                {unreadCount > 0 && (
                    // A real menu item, so it can be reached with the arrow keys
                    <DropdownMenuItem className="justify-center text-xs text-muted-foreground" onSelect={(e) => { e.preventDefault(); handleMarkAllAsRead() }}>
                        Mark all as read
                    </DropdownMenuItem>
                )}
                <div className="max-h-[350px] overflow-auto">
                    {state === "loading" ? (
                        <div className="p-8 text-center text-sm text-muted-foreground" role="status">
                            Loading notifications…
                        </div>
                    ) : state === "error" ? (
                        <div className="p-8 text-center text-sm text-muted-foreground" role="status">
                            Couldn&apos;t load notifications. Try again in a moment.
                        </div>
                    ) : notifications.length === 0 ? (
                        <div className="p-8 text-center text-sm text-muted-foreground">
                            No notifications
                        </div>
                    ) : (
                        notifications.map((n) => (
                            <DropdownMenuItem 
                                key={n.id} 
                                className={`flex flex-col items-start gap-1 p-4 cursor-pointer focus:bg-accent border-b last:border-0 rounded-none ${!n.is_read ? 'bg-primary/5' : ''}`}
                                // Opening a notification marks it read and goes to what it is about
                                onSelect={() => {
                                    handleMarkAsRead(n)
                                    if (n.link) router.push(n.link)
                                }}
                            >
                                <div className="flex items-center justify-between w-full">
                                    <span className={`text-sm ${!n.is_read ? 'font-semibold text-primary' : 'font-medium'}`}>
                                        {n.title}
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                        {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
                                    </span>
                                </div>
                                <p className="text-xs text-muted-foreground line-clamp-2">
                                    {n.description}
                                </p>
                                {n.link && <span className="text-xs text-primary mt-1 font-medium">Open</span>}
                                {!n.is_read && <span className="sr-only">Unread</span>}
                            </DropdownMenuItem>
                        ))
                    )}
                </div>
                {state === "ready" && (
                    <div className="p-2 border-t mt-1">
                        <Button variant="ghost" size="sm" className="w-full text-muted-foreground" asChild>
                            <Link href="/settings/notifications">
                                View all notifications
                            </Link>
                        </Button>
                    </div>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
