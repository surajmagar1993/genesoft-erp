"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer
} from "recharts"

interface DashboardChartsProps {
  growthData: { name: string; total: number }[]
  distributionData: { name: string; value: number }[]
}


export function DashboardCharts({ growthData, distributionData }: DashboardChartsProps) {
  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-7">
      {/* Signup Growth Chart */}
      <Card className="lg:col-span-4">
        <CardHeader>
          <CardTitle>Tenant growth</CardTitle>
          <CardDescription>New businesses each month, last 6 months</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-[300px] w-full mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={growthData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--muted-foreground)" opacity={0.1} />
                <XAxis 
                  dataKey="name" 
                  stroke="var(--muted-foreground)" 
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis 
                   stroke="var(--muted-foreground)" 
                   fontSize={12}
                   tickLine={false}
                   axisLine={false}
                />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'var(--card)', 
                    borderColor: 'var(--border)',
                    borderRadius: '8px',
                    fontSize: '12px'
                  }}
                  itemStyle={{ color: 'var(--primary)' }}
                />
                <Line 
                  type="monotone" 
                  dataKey="total" 
                  stroke="var(--primary)" 
                  strokeWidth={3} 
                  dot={{ r: 4, fill: 'var(--primary)', strokeWidth: 2, stroke: 'var(--background)' }}
                  activeDot={{ r: 6, strokeWidth: 0 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Tenants per country: a ranked list, so the growth line stays the one main chart */}
      <Card className="lg:col-span-3">
        <CardHeader>
          <CardTitle>Tenants by country</CardTitle>
          <CardDescription>Top 5 countries</CardDescription>
        </CardHeader>
        <CardContent>
          {distributionData.length === 0 ? (
            <p className="text-sm text-muted-foreground">No tenants yet</p>
          ) : (
            <ul className="space-y-4">
              {distributionData.map((region) => {
                const max = Math.max(...distributionData.map((r) => r.value), 1)
                return (
                  <li key={region.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span>{region.name}</span>
                      <span className="tabular-nums text-muted-foreground">{region.value}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(region.value / max) * 100}%` }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
