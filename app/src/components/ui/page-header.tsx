import React from "react"
import { Button } from "@/components/ui/button"
import { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

interface PageHeaderProps {
  title: string
  description?: string
  children?: React.ReactNode
  className?: string
  action?: {
    label: string
    onClick: () => void
    icon?: LucideIcon
    variant?: "default" | "outline" | "secondary" | "ghost" | "link" | "destructive"
  }
}

export function PageHeader({ title, description, children, className, action }: PageHeaderProps) {
  return (
    <div className={cn("mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between", className)}>
      <div className="space-y-1">
        <h1 className="text-xl font-semibold text-foreground">{title}</h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {children}
        {action && (
          <Button onClick={action.onClick} variant={action.variant || "default"}>
            {action.icon && <action.icon className="mr-2 h-4 w-4" aria-hidden="true" />}
            {action.label}
          </Button>
        )}
      </div>
    </div>
  )
}
