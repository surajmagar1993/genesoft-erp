"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"

export interface Choice<T extends string> {
  value: T
  label: React.ReactNode
  /** Spoken name when the visible label is a symbol (%, ₹) */
  ariaLabel?: string
}

/**
 * Pick exactly one of a few options, drawn as a row of buttons. Built on native radio inputs,
 * so screen readers announce "radio button, 1 of 2" and arrow keys move the choice.
 */
export function ChoiceGroup<T extends string>({
  label,
  name,
  value,
  options,
  onChange,
  size = "sm",
  className,
  itemClassName,
}: {
  /** Accessible name of the group */
  label: string
  name?: string
  value: T
  options: readonly Choice<T>[]
  onChange: (value: T) => void
  size?: "sm" | "default"
  className?: string
  itemClassName?: string
}) {
  const autoName = React.useId()
  const groupName = name ?? autoName
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
      {options.map((o) => {
        const checked = o.value === value
        return (
          <label
            key={o.value}
            className={cn(
              buttonVariants({ variant: checked ? "default" : "outline", size }),
              "cursor-pointer has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
              itemClassName,
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={groupName}
              value={o.value}
              checked={checked}
              onChange={() => onChange(o.value)}
              aria-label={o.ariaLabel}
            />
            {o.label}
          </label>
        )
      })}
    </div>
  )
}
