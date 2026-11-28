import { formatCurrency } from "@/lib/utils"
import { prisma } from "@/lib/prisma"
import { getTenantId } from "@/lib/get-tenant-id"
import { toRows } from "@/lib/pg-row"
import {
  Users,
  Target,
  Handshake,
  Building2,
  TrendingUp,
  ArrowUpRight,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

async function getCRMStats() {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const tenantId = await getTenantId();
  const currency = (await prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }))?.currencyCode || "INR";

  const [contactsCount, leadsCount, dealsCount, companiesCount, leads, deals] = await Promise.all([
    prisma.contact.count({ where: { tenantId } }),
    prisma.lead.count({ where: { tenantId } }),
    prisma.deal.count({ where: { tenantId } }),
    prisma.contact.count({ where: { tenantId, type: "COMPANY" } }),
    prisma.lead.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 5 }),
    prisma.deal.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  const recentLeads = toRows<{ id: string; title: string; contact_name: string | null; status: string; created_at: string }>("Lead", leads);
  const recentDeals = toRows<{ id: string; title: string; stage: string; value: number; created_at: string }>("Deal", deals);

  return {
    contacts: contactsCount ?? 0,
    leads: leadsCount ?? 0,
    deals: dealsCount ?? 0,
    companies: companiesCount ?? 0,
    recentLeads: recentLeads ?? [],
    currency,
    recentDeals: recentDeals ?? [],
  };
}

export default async function CRMPage() {
  const stats = await getCRMStats();

  return (
    <div className="flex-1 space-y-4 p-2 sm:p-4 md:p-6 lg:p-8 pt-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">CRM Dashboard</h1>
        <div className="flex items-center space-x-2">
          <Link href="/crm/deals/new">
            <Button className="bg-blue-600 hover:bg-blue-500 text-white">
              Create Deal
            </Button>
          </Link>
        </div>
      </div>

      {/* Live KPI Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card className="bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Leads
            </CardTitle>
            <Target className="h-4 w-4 text-blue-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">{stats.leads}</div>
            <p className="text-xs text-muted-foreground mt-1">
              <Link href="/crm/leads" className="text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center">
                <ArrowUpRight className="h-3 w-3 mr-1" />
                View all leads
              </Link>
            </p>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Active Deals
            </CardTitle>
            <Handshake className="h-4 w-4 text-purple-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">{stats.deals}</div>
            <p className="text-xs text-muted-foreground mt-1">
              <Link href="/crm/deals" className="text-purple-700 dark:text-purple-400 hover:underline inline-flex items-center">
                <ArrowUpRight className="h-3 w-3 mr-1" />
                View all deals
              </Link>
            </p>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Customers
            </CardTitle>
            <Users className="h-4 w-4 text-green-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">{stats.contacts}</div>
            <p className="text-xs text-muted-foreground mt-1">
              <Link href="/crm/contacts" className="text-green-700 dark:text-green-400 hover:underline inline-flex items-center">
                <ArrowUpRight className="h-3 w-3 mr-1" />
                View all customers
              </Link>
            </p>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Business customers
            </CardTitle>
            <Building2 className="h-4 w-4 text-amber-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">{stats.companies}</div>
            <p className="text-xs text-muted-foreground mt-1">
              <Link href="/crm/contacts?type=COMPANY" className="text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center">
                <ArrowUpRight className="h-3 w-3 mr-1" />
                View business customers
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Module Quick Access */}
      <h3 className="text-xl font-semibold text-foreground pt-4">Module Access</h3>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Link href="/crm/contacts">
          <Card className="bg-card border-border hover:bg-accent transition-colors cursor-pointer group">
            <CardHeader>
              <Users className="h-8 w-8 text-blue-400 group-hover:scale-110 transition-transform" />
              <CardTitle className="pt-2 text-foreground">Customers</CardTitle>
              <CardContent className="p-0 text-muted-foreground text-sm">People and businesses you sell to</CardContent>
            </CardHeader>
          </Card>
        </Link>
        <Link href="/crm/leads">
          <Card className="bg-card border-border hover:bg-accent transition-colors cursor-pointer group">
            <CardHeader>
              <Target className="h-8 w-8 text-purple-400 group-hover:scale-110 transition-transform" />
              <CardTitle className="pt-2 text-foreground">Leads</CardTitle>
              <CardContent className="p-0 text-muted-foreground text-sm">Track business opportunities</CardContent>
            </CardHeader>
          </Card>
        </Link>
        <Link href="/crm/deals">
          <Card className="bg-card border-border hover:bg-accent transition-colors cursor-pointer group">
            <CardHeader>
              <Handshake className="h-8 w-8 text-green-400 group-hover:scale-110 transition-transform" />
              <CardTitle className="pt-2 text-foreground">Deals</CardTitle>
              <CardContent className="p-0 text-muted-foreground text-sm">Monitor your pipeline</CardContent>
            </CardHeader>
          </Card>
        </Link>
        <Link href="/crm/contacts?type=COMPANY">
          <Card className="bg-card border-border hover:bg-accent transition-colors cursor-pointer group">
            <CardHeader>
              <Building2 className="h-8 w-8 text-amber-400 group-hover:scale-110 transition-transform" />
              <CardTitle className="pt-2 text-foreground">Business customers</CardTitle>
              <CardContent className="p-0 text-muted-foreground text-sm">Customers that are companies</CardContent>
            </CardHeader>
          </Card>
        </Link>
      </div>

      {/* Recent Activity */}
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-7">
        <Card className="col-span-1 lg:col-span-4 bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-foreground">Recent Leads</CardTitle>
            <Link href="/crm/leads/new">
              <Button size="sm" variant="outline" className="bg-card border-border text-muted-foreground hover:bg-accent text-xs">
                + Add Lead
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {stats.recentLeads.length === 0 ? (
              <div className="text-muted-foreground text-sm text-center py-10 italic">
                No leads yet.{" "}
                <Link href="/crm/leads/new" className="text-blue-700 dark:text-blue-400 hover:underline">
                  Create your first lead →
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {stats.recentLeads.map((lead: { id: string; title: string; contact_name: string | null; status: string; created_at: string }) => (
                  <Link key={lead.id} href={`/crm/leads/${lead.id}`}>
                    <div className="flex items-center justify-between py-2 border-b border-border hover:bg-accent px-2 rounded transition-colors cursor-pointer">
                      <div>
                        <p className="text-foreground text-sm font-medium">{lead.contact_name ? `${lead.title} · ${lead.contact_name}` : lead.title}</p>
                        <p className="text-muted-foreground text-xs">{new Date(lead.created_at).toLocaleDateString(undefined)}</p>
                      </div>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 capitalize">
                        {lead.status ?? "new"}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="col-span-1 lg:col-span-3 bg-card border-border">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-foreground">Recent Deals</CardTitle>
            <Link href="/crm/deals/new">
              <Button size="sm" variant="outline" className="bg-card border-border text-muted-foreground hover:bg-accent text-xs">
                + Add Deal
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {stats.recentDeals.length === 0 ? (
              <div className="text-muted-foreground text-sm text-center py-10 italic">
                No deals yet.{" "}
                <Link href="/crm/deals/new" className="text-purple-700 dark:text-purple-400 hover:underline">
                  Create your first deal →
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {stats.recentDeals.map((deal: { id: string; title: string; stage: string; value: number; created_at: string }) => (
                  <Link key={deal.id} href={`/crm/deals/${deal.id}`}>
                    <div className="flex items-center justify-between py-2 border-b border-border hover:bg-accent px-2 rounded transition-colors cursor-pointer">
                      <div>
                        <p className="text-foreground text-sm font-medium">{deal.title}</p>
                        <p className="text-muted-foreground text-xs capitalize">{deal.stage ?? "—"}</p>
                      </div>
                      <span className="text-xs font-semibold text-green-400">
                        {deal.value ? formatCurrency(Number(deal.value), stats.currency) : "—"}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Pipeline Summary */}
      <Card className="bg-card border-border">
        <CardHeader>
          <CardTitle className="text-foreground flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-green-400" />
            Pipeline Summary
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
            <div className="bg-card rounded-lg p-4">
              <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Total Records</p>
              <p className="text-foreground text-xl font-bold">{stats.leads + stats.deals + stats.contacts}</p>
            </div>
            <div className="bg-card rounded-lg p-4">
              <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Leads</p>
              <p className="text-blue-400 text-xl font-bold">{stats.leads}</p>
            </div>
            <div className="bg-card rounded-lg p-4">
              <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Deals</p>
              <p className="text-purple-400 text-xl font-bold">{stats.deals}</p>
            </div>
            <div className="bg-card rounded-lg p-4">
              <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Contacts</p>
              <p className="text-green-400 text-xl font-bold">{stats.contacts}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
