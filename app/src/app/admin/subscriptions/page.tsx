import { getPlatformSubscriptions } from "@/app/actions/saas/admin"
import { SubscriptionsClient } from "./SubscriptionsClient"

export const metadata = { title: "Subscriptions | Super Admin" }

export const dynamic = "force-dynamic"

export default async function AdminSubscriptionsPage() {
    const data = await getPlatformSubscriptions()

    return <SubscriptionsClient data={data} />
}
