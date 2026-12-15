"use client"

import { ConfirmHost } from "@/components/confirm-dialog"
import { useState, useEffect, useRef } from "react"
import { LogoutMenuItem } from '@/components/auth/logout-button'
import { SidebarSection, useSidebarSections } from '@/components/sidebar-section'
import { RoleProvider } from "@/components/auth/role-context"
import { MoneyFormatProvider } from "@/hooks/use-tax-regime"
import { SkipLink } from "@/components/skip-link"
import { IdleWatcher } from "@/components/auth/idle-watcher"
import { getMyAccess } from "@/lib/get-tenant-id"
import { MODULES, isAdminRole, moduleForPath, type ModuleAccess } from "@/lib/access"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import Image from "next/image"
import {
    Users,
    Target,
    Handshake,
    Package,
    FileText,
    ShoppingCart,
    Receipt,
    BarChart3,
    Settings,
    LayoutDashboard,
    Warehouse,
    Truck,
    PackageCheck,
    Factory,
    Banknote,
    UserCog,
    FolderKanban,
    Home,
    FileMinus,
    ChevronDown,
    Search,
    CheckSquare,
    CreditCard,
    Landmark,
    TrendingUp,
    Wallet,
    ReceiptText,
    Tag,
    Scale,
    Repeat,
    Mail,
    Globe,
    Percent,
    FileSpreadsheet,
    ShieldCheck,
    MessageSquare,
    Megaphone,
    X,
    Eye,
    UserCheck,
    Award,
    Zap,
    BookOpen,
    SlidersHorizontal,
    CalendarCheck,
    CalendarPlus,
    Clock,
    Network,
    Briefcase,
    ListChecks,
    Lock,
    FileDown,
    Undo2,
    DoorOpen,
    FileQuestion,
    CalendarClock,
} from "lucide-react"
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarProvider,
    SidebarTrigger,
    SidebarInset,
} from "@/components/ui/sidebar"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Separator } from "@/components/ui/separator"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { NotificationsDropdown } from '@/components/notifications-dropdown'
import Script from "next/script"
import { getTaxJurisdiction, isTaxRouteApplicable, tallyExportAvailable } from "@/lib/tax-jurisdiction"
import { COMPLIANCE_MODULES_ENABLED, isComplianceRoute, PARKED_MODULES_ENABLED, isParkedRoute } from "@/lib/features"
import { getAnnouncement } from "@/app/actions/announcement"

const STATUTORY_TAX_ROUTES = [
    "/finance/vat-uae",
    "/finance/vat-ksa",
    "/finance/tax-australia",
    "/finance/vat-uk",
    "/finance/tax-us",
]

const navigation = [
    {
        label: "Overview",
        items: [
            { name: "Dashboard", href: "/reports", icon: LayoutDashboard },
            // All reports by group; each report checks its own module (src/lib/report-catalog.ts)
            { name: "All reports", href: "/reports/all", icon: BarChart3 },
            { name: "Approvals", href: "/approvals", icon: ShieldCheck },
        ],
    },
    {
        label: "CRM",
        items: [
            { name: "Customers", href: "/crm/contacts", icon: Users },
            { name: "Leads", href: "/crm/leads", icon: Target },
            { name: "Deals", href: "/crm/deals", icon: Handshake },
            { name: "Emails", href: "/crm/emails", icon: Mail },
            { name: "WhatsApp", href: "/crm/whatsapp", icon: MessageSquare },
            { name: "Web Forms", href: "/crm/forms", icon: Globe },
            { name: "Tasks", href: "/crm/tasks", icon: CheckSquare },
        ],
    },
    {
        label: "Sales",
        items: [
            { name: "Items", href: "/sales/products", icon: Package },
            { name: "Price lists", href: "/sales/price-lists", icon: Tag },
            { name: "Quotations", href: "/sales/quotes", icon: FileText },
            { name: "Orders", href: "/sales/orders", icon: ShoppingCart },
            { name: "Invoices", href: "/sales/invoices", icon: Receipt },
            { name: "Delivery challans", href: "/sales/delivery-challans", icon: PackageCheck },
            { name: "E-Way Bills", href: "/sales/eway-bills", icon: Truck },
            { name: "Recurring invoices", href: "/sales/invoices/recurring", icon: Repeat },
            { name: "Credit notes", href: "/sales/credit-notes", icon: FileMinus },
            { name: "Rental", href: "/sales/rental", icon: Home },
        ],
    },
    {
        label: "Finance",
        items: [
            { name: "Chart of accounts", href: "/finance/accounts", icon: Landmark },
            { name: "General ledger", href: "/finance/ledger", icon: BookOpen },
            { name: "Expenses & ledger", href: "/finance/expenses", icon: ReceiptText },
            { name: "Bank reconciliation", href: "/finance/bank-reconciliation", icon: Scale },
            { name: "Budgets & Variance", href: "/finance/budgets", icon: Target },
            { name: "Receivables", href: "/finance/receivable", icon: TrendingUp },
            { name: "Payables", href: "/finance/payable", icon: Wallet },
            { name: "Bills", href: "/finance/bills", icon: FileText },
            { name: "Vendor credits", href: "/finance/vendor-credits", icon: Undo2 },
            { name: "Recurring bills & expenses", href: "/finance/recurring", icon: Repeat },
            { name: "Payments", href: "/finance/payments", icon: CreditCard },
            { name: "UAE VAT (Form 201)", href: "/finance/vat-uae", icon: Landmark },
            { name: "KSA VAT & ZATCA", href: "/finance/vat-ksa", icon: ShieldCheck },
            { name: "Australia BAS (GST)", href: "/finance/tax-australia", icon: Landmark },
            { name: "UK VAT (MTD)", href: "/finance/vat-uk", icon: FileSpreadsheet },
            { name: "US Sales Tax & 1099", href: "/finance/tax-us", icon: Banknote },
            { name: "Tax summary", href: "/finance/tax-summary", icon: Percent },
            { name: "Reports", href: "/finance/reports", icon: BarChart3 },
            { name: "Export to Tally", href: "/finance/tally", icon: FileDown },
            { name: "Lock period", href: "/finance/lock", icon: Lock },
            { name: "Approval rules", href: "/finance/approval-rules", icon: ListChecks },
        ],
    },
    {
        label: "Purchase & inventory",
        items: [
            { name: "Purchase", href: "/purchase", icon: Truck },
            { name: "Inventory", href: "/inventory", icon: Warehouse },
            { name: "Manufacturing", href: "/manufacturing", icon: Factory },
        ],
    },
    {
        label: "HR",
        items: [
            { name: "HR", href: "/hr", icon: UserCog },
            { name: "Employee portal", href: "/hr/portal", icon: UserCheck },
            { name: "Organization", href: "/hr/organization", icon: Network },
            { name: "Attendance", href: "/hr/attendance", icon: Clock },
            { name: "Leave balances", href: "/hr/leave-balances", icon: CalendarCheck },
            { name: "Comp-off", href: "/hr/comp-off", icon: CalendarPlus },
            { name: "Onboarding", href: "/hr/onboarding", icon: ListChecks },
            { name: "Exits", href: "/hr/exits", icon: DoorOpen },
            { name: "Letter requests", href: "/hr/letter-requests", icon: FileQuestion },
            { name: "HR settings", href: "/hr/settings", icon: SlidersHorizontal },
            { name: "Performance & training", href: "/hr/performance", icon: Award },
            { name: "Recruitment", href: "/hr/recruitment", icon: Briefcase },
        ],
    },
    {
        label: "Projects",
        items: [
            { name: "Projects", href: "/projects", icon: FolderKanban },
            { name: "Timesheets", href: "/projects/timesheets", icon: CalendarClock },
        ],
    },
    {
        label: "Analytics",
        items: [
            { name: "Report Builder", href: "/reports/builder", icon: FileSpreadsheet },
        ],
    },
    {
        label: "System",
        items: [
            { name: "Settings", href: "/settings", icon: Settings },
            { name: "Workflows", href: "/settings/workflows", icon: Zap },
        ],
    },
]

interface AppSidebarProps {
    /** Module access of a member (null for admins: everything) */
    access: ModuleAccess | null
    accessLoaded: boolean
    /** Modules the workspace's plan includes (Rentals too); hidden when false */
    planModules: Record<string, boolean>
    countryCode: string
    multiJurisdiction: boolean
    tenantName?: string
    /** The business's uploaded logo ("" = Genesoft mark) */
    tenantLogoUrl?: string
    /** The platform Super Admin, in their own workspace: show the way back to the console */
    isSuperAdmin?: boolean
    userName: string
    userEmail: string
}

/** What the server layout loads once before the first paint */
export interface ShellInitial {
    role: string
    access: ModuleAccess
    planModules: Record<string, boolean>
    /** The business's country ("" until they set one) */
    countryCode: string
    /** The business's currency and number format, so money shows its symbol on first paint */
    currency: string
    locale: string
    multiJurisdiction: boolean
    tenantName: string
    tenantLogoUrl: string
    announcement: string | null
    userName: string
    userEmail: string
}

/** Two letters for the avatar, from the person's name or email */
function initialsOf(name: string, email: string): string {
    const words = name.trim().split(/\s+/).filter(Boolean)
    if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase()
    return (words[0] || email).slice(0, 2).toUpperCase()
}

const DISMISSED_ANNOUNCEMENT_KEY = "genesoft:dismissed-announcement"

/** Parts of Sales a plan can leave out */
const PLAN_ROUTES: Record<string, string> = { "/sales/rental": "rentals", "/hr/performance": "performance", "/hr/recruitment": "recruitment", "/hr/organization": "hr", "/hr/onboarding": "lifecycle", "/hr/exits": "lifecycle", "/hr/letter-requests": "lifecycle" }

/** The menu as this person sees it: modules switched off, not in the plan, or without access are left out */
function visibleNavigation({ access, accessLoaded, planModules, countryCode, multiJurisdiction }: Pick<AppSidebarProps, "access" | "accessLoaded" | "planModules" | "countryCode" | "multiJurisdiction">) {
    return navigation.map((group) => {
        // Government-filing modules stay hidden until connected to the official APIs
        if (!COMPLIANCE_MODULES_ENABLED) {
            group = { ...group, items: group.items.filter((item) => !isComplianceRoute(item.href)) }
        }
        // Switched-off modules (src/lib/features.ts)
        if (!PARKED_MODULES_ENABLED) {
            group = { ...group, items: group.items.filter((item) => !isParkedRoute(item.href)) }
        }
        if (group.label === "Finance") {
            const items = group.items.filter((item) => {
                if (item.href === "/finance/tally") return tallyExportAvailable(countryCode)
                if (STATUTORY_TAX_ROUTES.includes(item.href)) {
                    return isTaxRouteApplicable(item.href, countryCode, multiJurisdiction)
                }
                return true
            })
            return { ...group, items }
        }
        if (group.label === "Sales") {
            const items = group.items.filter((item) => {
                if (item.href === "/sales/eway-bills") {
                    return countryCode === "IN" || multiJurisdiction
                }
                // Delivery challans are an Indian document (owner decision 2026-12-13)
                if (item.href === "/sales/delivery-challans") return getTaxJurisdiction(countryCode).mode === "IN_GST"
                return true
            })
            return { ...group, items }
        }
        return group
    })
        // Members see only the modules they have access to (hidden until access is known)
        .map((group) => ({
            ...group,
            items: group.items.filter((item) => {
                const pathModule = moduleForPath(item.href)
                // Modules the plan leaves out are hidden for everyone, admins too
                if (planModules[PLAN_ROUTES[item.href] ?? pathModule ?? ""] === false) return false
                if (!pathModule) return true
                if (!accessLoaded) return false
                return !access || access[pathModule] !== "NONE"
            }),
        }))
        .filter((group) => group.items.length > 0)
}

function AppSidebar({ access, accessLoaded, planModules, countryCode, multiJurisdiction, tenantName, tenantLogoUrl, isSuperAdmin = false, userName, userEmail }: AppSidebarProps) {
    const pathname = usePathname()
    const jurisdiction = getTaxJurisdiction(countryCode)

    const filteredNavigation = visibleNavigation({ access, accessLoaded, planModules, countryCode, multiJurisdiction })

    // Only the closest match is the current page ("Invoices" isn't lit on Recurring Invoices)
    const activeHref = filteredNavigation
        .flatMap((group) => group.items.map((item) => item.href))
        .filter((href) => pathname === href || pathname.startsWith(href + "/"))
        .sort((a, b) => b.length - a.length)[0]
    const activeSection = filteredNavigation.find((group) => group.items.some((item) => item.href === activeHref))?.label
    const sections = useSidebarSections("app-menu-sections", activeSection)

    return (
        <Sidebar collapsible="icon" variant="sidebar">
            <SidebarHeader className="border-b border-sidebar-border">
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton size="lg" asChild>
                            <Link href="/reports" className="flex items-center gap-2">
                                {tenantLogoUrl ? (
                                    // Wide logos keep their shape (40px tall, up to 104px wide) on a white plate so dark logos read in dark mode; a 32px square when collapsed
                                    <div className="flex h-[40px] max-w-[104px] shrink-0 items-center justify-center rounded-md bg-card px-1 group-data-[collapsible=icon]:h-8 group-data-[collapsible=icon]:max-w-8 group-data-[collapsible=icon]:px-0.5">
                                        {/* eslint-disable-next-line @next/next/no-img-element -- tenant's own storage file, any size/ratio */}
                                        <img src={tenantLogoUrl} alt={tenantName || "Business logo"} className="h-[36px] w-auto max-w-full object-contain group-data-[collapsible=icon]:h-7" />
                                    </div>
                                ) : (
                                <div className="flex aspect-square size-8 shrink-0 items-center justify-center">
                                        <Image
                                            src="/logo-mark.png"
                                            alt="Genesoft Infotech"
                                            width={32}
                                            height={32}
                                            className="size-8 object-contain"
                                        />
                                </div>
                                )}
                                <div className="grid flex-1 text-left text-sm leading-tight">
                                    <span className="truncate font-semibold text-sm" title={tenantName || undefined}>
                                        {tenantName || "Genesoft ERP"}
                                    </span>
                                    <span className="truncate text-xs text-muted-foreground flex items-center gap-1">
                                        <span>{jurisdiction.flag} {jurisdiction.taxLabel}</span>
                                        <span>•</span>
                                        <span>{jurisdiction.currencyCode}</span>
                                    </span>
                                </div>
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            <nav aria-label="Main menu" className="contents">
            <SidebarContent>
                {filteredNavigation.map((group) => (
                    <SidebarSection
                        key={group.label}
                        label={group.label}
                        open={sections.isOpen(group.label)}
                        onOpenChange={(open) => sections.setSection(group.label, open)}
                        badge={group.label === "Finance" ? (
                            <span className="text-xs font-medium px-1.5 py-0.5 rounded bg-sidebar-accent text-sidebar-foreground/80">
                                {jurisdiction.flag} {jurisdiction.taxLabel}
                            </span>
                        ) : undefined}
                    >
                            <SidebarMenu>
                                {group.items.map((item) => {
                                    const isActive = item.href === activeHref
                                    return (
                                        <SidebarMenuItem key={item.name}>
                                            <SidebarMenuButton
                                                asChild
                                                isActive={isActive}
                                                tooltip={item.name}
                                            >
                                                <Link href={item.href} aria-current={isActive ? "page" : undefined}>
                                                    <item.icon className="size-4" />
                                                    <span>{item.name}</span>
                                                </Link>
                                            </SidebarMenuButton>
                                        </SidebarMenuItem>
                                    )
                                })}
                            </SidebarMenu>
                    </SidebarSection>
                ))}
            </SidebarContent>
            </nav>


            <SidebarFooter className="border-t border-sidebar-border">
                <SidebarMenu>
                    <SidebarMenuItem>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <SidebarMenuButton
                                    size="lg"
                                    className="data-[state=open]:bg-sidebar-accent"
                                >
                                    <Avatar className="h-8 w-8 rounded-lg">
                                        <AvatarFallback className="rounded-lg bg-primary text-primary-foreground text-sm font-medium">
                                            {initialsOf(userName, userEmail)}
                                        </AvatarFallback>
                                    </Avatar>
                                    <div className="grid flex-1 text-left text-sm leading-tight">
                                        <span className="truncate font-semibold">
                                            {userName || (isSuperAdmin ? "Super Admin" : userEmail)}
                                        </span>
                                        <span className="truncate text-xs text-muted-foreground">
                                            {userName ? userEmail : isSuperAdmin ? userEmail : ""}
                                        </span>
                                    </div>
                                    <ChevronDown className="ml-auto size-4" />
                                </SidebarMenuButton>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                                className="w-[--radix-dropdown-menu-trigger-width] min-w-56"
                                align="end"
                                side="top"
                                sideOffset={4}
                            >
                                <DropdownMenuLabel>My Account</DropdownMenuLabel>
                                <DropdownMenuSeparator />
                                {isSuperAdmin && (
                                    <DropdownMenuItem asChild>
                                        <Link href="/admin/dashboard" className="flex items-center cursor-pointer w-full">
                                            <ShieldCheck className="mr-2 h-4 w-4" />
                                            Super Admin console
                                        </Link>
                                    </DropdownMenuItem>
                                )}
                                <DropdownMenuItem asChild>
                                    <Link href="/settings" className="flex items-center cursor-pointer w-full">
                                        <Settings className="mr-2 h-4 w-4" />
                                        Settings
                                    </Link>
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <LogoutMenuItem />
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarFooter>
        </Sidebar>
    )
}

function TopBar({ pages }: { pages: { group: string; name: string; href: string }[] }) {
    const router = useRouter()
    const [finderOpen, setFinderOpen] = useState(false)
    // Ctrl+K / ⌘K opens the page finder anywhere in the app
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                setFinderOpen((open) => !open)
            }
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [])

    return (
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4 print:hidden">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mr-2 h-4" />

            {/* Find a page */}
            <div className="flex-1 max-w-xs sm:max-w-md">
                <button
                    type="button"
                    onClick={() => setFinderOpen(true)}
                    className="flex h-9 w-full items-center gap-2 rounded-md border bg-muted/50 px-2.5 text-left text-sm text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="flex-1 truncate">Go to a page…</span>
                    <kbd className="hidden sm:inline rounded border bg-background px-1.5 text-xs font-medium">Ctrl K</kbd>
                </button>
            </div>
            <CommandDialog open={finderOpen} onOpenChange={setFinderOpen} title="Go to a page" description="Type the name of a page and press Enter">
                <CommandInput placeholder="Type a page name" />
                <CommandList>
                    <CommandEmpty>No page with that name.</CommandEmpty>
                    {[...new Set(pages.map((p) => p.group))].map((group) => (
                        <CommandGroup key={group} heading={group}>
                            {pages.filter((p) => p.group === group).map((p) => (
                                <CommandItem
                                    key={p.href}
                                    value={`${p.name} ${group}`}
                                    onSelect={() => {
                                        setFinderOpen(false)
                                        router.push(p.href)
                                    }}
                                >
                                    {p.name}
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    ))}
                </CommandList>
            </CommandDialog>

            <div className="ml-auto flex items-center gap-2">
                {/* Notifications */}
                <NotificationsDropdown />

            </div>
        </header>
    )
}

export function DashboardShell({
    children,
    initial,
}: {
    children: React.ReactNode
    initial: ShellInitial
}) {
    const pathname = usePathname()
    const tenantCountry = initial.countryCode
    const multiJurisdiction = initial.multiJurisdiction
    const tenantName = initial.tenantName
    const [announcement, setAnnouncement] = useState<string | null>(initial.announcement)
    const [dismissed, setDismissed] = useState<string | null>(null)
    const [role, setRole] = useState<string>(initial.role)
    const [access, setAccess] = useState<ModuleAccess>(initial.access)
    const [planModules, setPlanModules] = useState<Record<string, boolean>>(initial.planModules)

    // A message the user closed stays closed (on this device) until the platform posts a different one
    useEffect(() => {
        try {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- read from the browser after hydration
            setDismissed(window.localStorage.getItem(DISMISSED_ANNOUNCEMENT_KEY))
        } catch {
            // storage blocked: the message simply shows again next time
        }
    }, [])
    const dismissAnnouncement = () => {
        setDismissed(announcement)
        try {
            if (announcement) window.localStorage.setItem(DISMISSED_ANNOUNCEMENT_KEY, announcement)
        } catch {
            // storage blocked
        }
    }

    // New broadcasts reach people who keep the app open: check again every few minutes
    useEffect(() => {
        const timer = window.setInterval(() => {
            getAnnouncement().then(setAnnouncement).catch(() => {})
        }, 5 * 60 * 1000)
        return () => window.clearInterval(timer)
    }, [])

    // Access was loaded with the page; when the user moves to another page, pick up
    // any change an admin made meanwhile (in the background, the menu doesn't blank)
    const firstPath = useRef(pathname)
    useEffect(() => {
        if (firstPath.current === pathname) return
        firstPath.current = ""
        let isMounted = true
        getMyAccess()
            .then(({ role, access, planModules }) => {
                if (!isMounted) return
                setRole(role)
                setAccess(access)
                setPlanModules(planModules)
            })
            .catch((err) => console.error("Error loading access:", err))
        return () => {
            isMounted = false
        }
    }, [pathname])

    const bannerMessage = announcement && announcement !== dismissed ? announcement : null
    const currentModule = moduleForPath(pathname)
    const viewOnlyModule = !isAdminRole(role) && currentModule && access[currentModule] === "VIEW"
        ? MODULES.find((m) => m.key === currentModule)?.label
        : null

    return (
        <SidebarProvider>
            <SkipLink />
            <ConfirmHost />
            <IdleWatcher />
            <Script {...({ id: "razorpay-checkout", src: "https://checkout.razorpay.com/v1/checkout.js", strategy: "lazyOnload" })} />
            <AppSidebar
                access={isAdminRole(role) ? null : access}
                accessLoaded
                planModules={planModules}
                countryCode={tenantCountry}
                multiJurisdiction={multiJurisdiction}
                tenantName={tenantName}
                tenantLogoUrl={initial.tenantLogoUrl}
                isSuperAdmin={role === "SUPER_ADMIN"}
                userName={initial.userName}
                userEmail={initial.userEmail}
            />
            <SidebarInset id="main-content" tabIndex={-1} className="focus:outline-none">
                <TopBar
                    pages={visibleNavigation({
                        access: isAdminRole(role) ? null : access,
                        accessLoaded: true,
                        planModules,
                        countryCode: tenantCountry,
                        multiJurisdiction,
                    }).flatMap((g) => g.items.map((i) => ({ group: g.label, name: i.name, href: i.href })))}
                />
                {/* *:w-full: a page wrapper centred with mx-auto would otherwise shrink to its content's width in this column and run off a phone screen */}
                <div className="flex-1 flex flex-col min-w-0 overflow-x-clip p-3 sm:p-4 md:p-6 w-full *:w-full">
                    {bannerMessage && (
                        <div role="status" className="mb-4 p-3 rounded-lg bg-warning-tint border border-warning/20 text-warning text-sm font-medium flex items-start justify-between gap-3 shadow-sm animate-in fade-in">
                            <div className="flex items-start gap-2 min-w-0">
                                <Megaphone className="h-4 w-4 mt-0.5 text-warning shrink-0" aria-hidden="true" />
                                <span className="whitespace-pre-line break-words">{bannerMessage}</span>
                            </div>
                            <button
                                type="button"
                                onClick={dismissAnnouncement}
                                className="shrink-0 rounded p-1.5 text-current opacity-70 hover:opacity-100"
                                aria-label="Dismiss this notice"
                                title="Dismiss this notice"
                            >
                                <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                        </div>
                    )}
                    {viewOnlyModule && (
                        <div className="mb-4 p-3 rounded-lg bg-muted border text-muted-foreground text-xs font-medium flex items-center gap-2">
                            <Eye className="h-4 w-4 shrink-0" />
                            <span>You have view-only access to {viewOnlyModule}. Ask a workspace admin if you need to make changes.</span>
                        </div>
                    )}
                    <RoleProvider role={role} access={access}>
                        <MoneyFormatProvider currency={initial.currency} locale={initial.locale}>
                            {children}
                        </MoneyFormatProvider>
                    </RoleProvider>
                </div>
            </SidebarInset>
        </SidebarProvider>
    )
}


