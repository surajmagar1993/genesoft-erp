import { Manrope, Sora } from "next/font/google"
import { PublicNavbar } from "@/components/marketing/navbar"
import { PublicFooter } from "@/components/marketing/footer"
import { WhatsAppButton, PhoneActionBar } from "@/components/marketing/contact-actions"
import { SITE_THEME_SCRIPT } from "@/lib/site-theme-script"
import { SiteThemeSync } from "@/components/marketing/site-theme"
import { Analytics } from "@/components/marketing/analytics"
import { GA_ID } from "@/lib/features"

// Built once and kept: publishing in Super Admin → Website refreshes it at once
// (revalidatePath in actions/website.ts); otherwise it is rebuilt at most hourly.
export const revalidate = 3600

const sora = Sora({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-sora", display: "swap" })
const manrope = Manrope({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-manrope", display: "swap" })

/**
 * Public website (genesoftinfotech.com). Its own light/dark theme follows the
 * visitor's device setting automatically (no toggle), separately from the app's theme.
 */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
    return (
        <div
            id="site-root"
            suppressHydrationWarning
            className={`site light ${sora.variable} ${manrope.variable} flex min-h-screen flex-col bg-s-bg font-site text-s-text antialiased`}
        >
            {/* Sets the device's light/dark before first paint on a full page load. Passed as HTML so React never
                renders a <script> itself (it wouldn't run on in-app navigation; SiteThemeSync covers that). */}
            <div hidden dangerouslySetInnerHTML={{ __html: `<script>${SITE_THEME_SCRIPT}</script>` }} />
            <SiteThemeSync />
            <PublicNavbar />
            <main className="flex-1">{children}</main>
            <PublicFooter />
            <WhatsAppButton />
            <PhoneActionBar />
            {GA_ID && <Analytics />}
        </div>
    )
}
