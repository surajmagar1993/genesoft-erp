"use server"

import { prisma } from "@/lib/prisma"
import { toRows } from "@/lib/pg-row"
import { getCurrentUser } from "@/lib/current-user"
import { getTenantId, getTenantWriterId } from "@/lib/get-tenant-id"
import { safeAction } from "@/lib/safe-action"
import { revalidatePath } from "next/cache"

export type NotificationType = "lead" | "deal" | "quote" | "bill" | "system"

export interface Notification {
  id: string
  type: NotificationType
  title: string
  description?: string
  link?: string
  is_read: boolean
  user_id: string
  tenant_id: string
  created_at: string
  updated_at: string
}

const PAGE_SIZE = 25

// toRows drops the zone from timestamps; the browser would read them as local time, so send the full UTC time
const rowsOf = (rows: { createdAt: Date }[]) => toRows<Notification>("Notification", rows).map((n, i) => ({ ...n, created_at: rows[i].createdAt.toISOString() }))

/** The signed-in member's own notifications: every query is limited to their user id and business */
async function mine() {
  const user = await getCurrentUser()
  if (!user) throw new Error("Sign in again")
  return { userId: user.id, tenantId: await getTenantId() }
}

/** Newest 20 for the bell, and how many are unread in all */
async function _getNotifications(): Promise<{ items: Notification[]; unread: number }> {
  const where = await mine()
  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.notification.count({ where: { ...where, isRead: false } }),
  ])
  return { items: rowsOf(rows), unread }
}

/** One page of the notifications page, newest first; `unreadOnly` for the Unread view */
async function _listNotifications(page = 1, unreadOnly = false): Promise<{ items: Notification[]; total: number; unread: number; page: number; pageSize: number }> {
  const where = await mine()
  const p = Number.isInteger(page) && page > 0 ? page : 1
  const filter = unreadOnly ? { ...where, isRead: false } : where
  const [rows, total, unread] = await Promise.all([
    prisma.notification.findMany({ where: filter, orderBy: { createdAt: "desc" }, skip: (p - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    prisma.notification.count({ where: filter }),
    prisma.notification.count({ where: { ...where, isRead: false } }),
  ])
  return { items: rowsOf(rows), total, unread, page: p, pageSize: PAGE_SIZE }
}

async function _markNotificationAsRead(id: string): Promise<void> {
  if (typeof id !== "string" || !/^[\w-]{1,64}$/.test(id)) throw new Error("Notification not found")
  await prisma.notification.updateMany({ where: { id, ...(await mine()) }, data: { isRead: true } })
  revalidatePath("/settings/notifications")
}

async function _markAllAsRead(): Promise<void> {
  await prisma.notification.updateMany({ where: { ...(await mine()), isRead: false }, data: { isRead: true } })
  revalidatePath("/settings/notifications")
}

export async function getNotifications(...a: Parameters<typeof _getNotifications>) { return safeAction(() => _getNotifications(...a)) }
export async function listNotifications(...a: Parameters<typeof _listNotifications>) { return safeAction(() => _listNotifications(...a)) }
export async function markNotificationAsRead(...a: Parameters<typeof _markNotificationAsRead>) { return safeAction(() => _markNotificationAsRead(...a)) }
export async function markAllAsRead(...a: Parameters<typeof _markAllAsRead>) { return safeAction(() => _markAllAsRead(...a)) }

/**
 * Create a new notification (To be called from other server actions)
 */
export async function createNotification(data: {
  type: NotificationType
  title: string
  description?: string
  link?: string
  userId: string
  tenantId: string
}) {
  // Callable from the client as a server action: only allow notifying users within the caller's own tenant
  const tenantId = await getTenantWriterId()
  if (data.tenantId !== tenantId) throw new Error("Unauthorized")
  if (!(await prisma.user.count({ where: { id: data.userId, tenantId } }))) throw new Error("Unauthorized")
  // Links stay inside the app ("/finance/bills/…"), never javascript: or another site
  if (data.link && !/^\/(?![\/\\])/.test(data.link)) throw new Error("Notification links must be paths in this app")

  await prisma.notification.create({
    data: {
      id: crypto.randomUUID(),
      type: data.type,
      title: data.title,
      description: data.description,
      link: data.link,
      userId: data.userId,
      tenantId,
      isRead: false,
    },
  })
}
