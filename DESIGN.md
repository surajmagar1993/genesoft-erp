---
name: Genesoft ERP
description: Business software for small companies that people use all day; calm, readable and consistent.
colors:
  # App (light). Source of truth: app/src/app/globals.css (:root). Dark values are in the Colors section.
  brand-orange: "#9D500B"
  on-brand: "#FFFFFF"
  page: "oklch(1 0 0)"
  ink: "oklch(0.145 0 0)"
  surface-muted: "oklch(0.97 0 0)"
  ink-muted: "oklch(0.5 0 0)"
  hairline: "oklch(0.922 0 0)"
  field-border: "oklch(0.64 0 0)"
  sidebar: "oklch(0.985 0 0)"
  sidebar-active: "#FDEBD9"
  sidebar-active-ink: "#9A4508"
  success: "#12743A"
  success-tint: "#E8F5EC"
  warning: "#A15C07"
  warning-tint: "#FDF3E1"
  danger: "#B91C1C"
  danger-tint: "#FDECEC"
  info: "#1D4ED8"
  info-tint: "#E8EFFD"
  destructive: "oklch(0.577 0.245 27.325)"
typography:
  page-title:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.4
  section-title:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  subsection-title:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.43
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.43
  small:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
  figure:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.33
    fontFeature: "tnum"
  doc-number:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.875rem"
    fontWeight: 500
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  full: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "6": "24px"
  "8": "32px"
components:
  button-primary:
    backgroundColor: "{colors.brand-orange}"
    textColor: "{colors.on-brand}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "0 16px"
  button-small:
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 12px"
  button-large:
    rounded: "{rounded.md}"
    height: "40px"
    padding: "0 24px"
  button-icon:
    rounded: "{rounded.md}"
    size: "36px"
  button-icon-small:
    rounded: "{rounded.md}"
    size: "32px"
  input:
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "4px 12px"
  sidebar:
    backgroundColor: "{colors.sidebar}"
    width: "256px"
  sidebar-item:
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 8px"
  sidebar-item-active:
    backgroundColor: "{colors.sidebar-active}"
    textColor: "{colors.sidebar-active-ink}"
  sidebar-section-label:
    typography: "{typography.small}"
    height: "28px"
  top-bar:
    height: "56px"
    padding: "0 16px"
  card:
    rounded: "{rounded.xl}"
    padding: "16px"
  table-header:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.small}"
    height: "36px"
    padding: "0 12px"
  table-cell:
    typography: "{typography.body}"
    height: "40px"
    padding: "10px 12px (4px top and bottom in a cell holding a button, so rows with row actions stay 40px)"
  status-pill:
    typography: "{typography.small}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  dialog:
    rounded: "{rounded.lg}"
    padding: "24px"
    width: "512px"
---

# Design System: Genesoft ERP

This file is the rulebook for every app and Super Admin screen. Before building or changing a screen, read it and use the classes it names. The public website (genesoftinfotech.com) has its own look: see "The public website" at the end.

## Overview

**Creative North Star: "The well-kept ledger"**

Genesoft is used all day by owners, accountants and staff. Every page should look like a clean, well-ruled book: quiet grey surfaces, black text, one orange accent for the action that matters, and the same sizes in the same places everywhere. Brand shows in exact details, not decoration.

The size is **Standard** (owner decision 2026-12-15): a 16px root on every screen, 14px body text, and nothing smaller than 12px. It replaces the 15px compact root of 2026-12-07.

**Key characteristics:**
- One accent (brand orange) for the main action and the key number on a screen. Everything else is neutral.
- Status colours (success, warning, danger, info) only for status, never decoration.
- Weights 400, 500 and 600 only. Sentence case everywhere.
- Flat surfaces: a border plus a faint shadow on cards; nothing glows, floats or pulses.
- Light and dark follow the device; every colour below has both.

## Colors

All colours are CSS variables in `app/src/app/globals.css`, used through Tailwind classes. **Never use Tailwind's own palette (`emerald-600`, `slate-500`, `blue-700`…) or hex values in screens.** Every colour already has a name below.

### Brand and neutrals

| Role | Class | Light | Dark | Use |
|---|---|---|---|---|
| Brand orange | `bg-primary` / `text-primary` | `#9D500B` | `#F28C33` | The main button, the active tab underline, the key number, links in text. One main button per area. |
| Text on orange | `text-primary-foreground` | white | `#1F1E1D` | Text on `bg-primary` |
| Page | `bg-background` | white | `oklch(0.145 0 0)` | Page background |
| Card | `bg-card` | white | `oklch(0.205 0 0)` | Cards, panels |
| Text | `text-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | All normal text |
| Secondary text | `text-muted-foreground` | `oklch(0.5 0 0)` | `oklch(0.708 0 0)` | Hints, dates, column headers, descriptions |
| Quiet surface | `bg-muted` | `oklch(0.97 0 0)` | `oklch(0.269 0 0)` | Table header band, hover, empty states |
| Line | `border-border` | `oklch(0.922 0 0)` | white 10% | Card and table lines |
| Field border | `border-input` | `oklch(0.64 0 0)` | white 38% | Inputs, selects (3:1 for WCAG 1.4.11) |

Orange as text sits only on white or on a tint of up to ~15%. Don't use `text-primary/NN`.

### Status (added 2026-12-15)

| Status | Text / icon / border | Background tint | Light | Dark | Means |
|---|---|---|---|---|---|
| Success | `text-success`, `border-success/40` | `bg-success-tint` | `#12743A` on `#E8F5EC` | `#4ADE80` on `#0F2A1A` | Paid, approved, present, active, done |
| Warning | `text-warning` | `bg-warning-tint` | `#A15C07` on `#FDF3E1` | `#FBBF24` on `#2E2208` | Due soon, pending, waiting, part paid, low stock |
| Danger | `text-danger` | `bg-danger-tint` | `#B91C1C` on `#FDECEC` | `#F87171` on `#33130F` | Overdue, rejected, absent, failed, errors |
| Info | `text-info` | `bg-info-tint` | `#1D4ED8` on `#E8EFFD` | `#7DA7F7` on `#111D38` | Sent, in progress, notes, tips |
| Neutral | `text-muted-foreground` | `bg-muted` | | | Draft, void, cancelled, closed, inactive |

Each text colour is at least 4.5:1 on white, on its own tint and on dark cards. Status is never shown by colour alone: the word ("Overdue") is always there.

Destructive buttons use `variant="destructive"` (`bg-destructive`). Document lists use `StatusPill` / the list pane's tones (`muted | info | success | warning | danger`), which are built on these tokens.

### Charts

`--chart-1` … `--chart-5` (`fill-chart-1`, `var(--chart-1)`), in that order. Ageing, attendance, deal stages and Gantt keep their meaning colours; build new ones from the status tokens.

## Typography

One family: **Inter** (`font-sans`, loaded in `app/layout.tsx`). Monospace (`font-mono`) only for identifiers: document numbers (INV-2026-0042), codes (SKU, HSN/SAC, price list code, vehicle number) and serial numbers. Never for amounts, percentages or text: those use `tabular-nums`.

| Role | Classes | Size (px) | Use |
|---|---|---|---|
| Page title | `text-xl font-semibold` | 20 | The one `h1` of a page (via `PageHeader`) |
| Section title | `text-base font-semibold` | 16 | `h2`, `CardTitle` of a main card, dialog title |
| Subsection | `text-sm font-semibold` | 14 | `h3`, small card titles, group headings in forms |
| Body | `text-sm` | 14 | Table cells, form fields, paragraphs, menu items |
| Label / emphasis | `text-sm font-medium` | 14 | Field labels, button text, names in lists |
| Small | `text-xs` | 12 | Hints under fields, dates under a name, table column headers, badges. The smallest size allowed |
| Figure | `text-2xl font-semibold tabular-nums` | 24 | The number on a stat card |
| Money in tables | `text-sm tabular-nums text-right` | 14 | Every amount column |

Rules:
- **Never** `text-[10px]`, `text-[11px]` or any `text-[NNpx]`; nothing below `text-xs`.
- **Never** `font-bold`, `font-extrabold` or `font-black`: the top weight is `font-semibold` (600).
- **Never** `uppercase` or wide `tracking-*` on labels; sentence case.
- `text-lg` and above only for the page title and stat figures (and `text-3xl` for a single hero number on the dashboard, at most one per page).
- Numbers that line up (money, quantities, dates in tables) use `tabular-nums`.

## Layout

- **Root size:** 16px everywhere (no density switch). Phones keep 16px inputs so iOS doesn't zoom.
- **Frame:** sidebar 256px (icon-only 48px, phone sheet 288px), top bar 56px with a bottom border, content padding `p-3 sm:p-4 md:p-6`.
- **Page structure:** `PageHeader` (title, one-line description, actions on the right) → optional stat cards row → main content. Lists with an open record use `DocumentWorkspace`.
- **Spacing scale (4px steps):** use only these.
  - `gap-1` / `gap-1.5` (4–6px): icon and its text, inside a badge.
  - `gap-2` (8px): buttons in a row, label to field, small groups.
  - `gap-4` / `space-y-4` (16px): between cards, between form rows, inside a card.
  - `gap-6` / `space-y-6` (24px): between page sections.
  - `gap-8` (32px): only for a two-column form's columns.
- **Grids:** stat cards `grid gap-4 sm:grid-cols-2 lg:grid-cols-4`; forms one column on phones, two from `md`.
- **Forms** are full pages, not dialogs (see CLAUDE.md). Field width follows the content (dates and amounts narrow, names and addresses wide).
- Rows of buttons use `flex flex-wrap gap-2` so nothing runs off a phone.

## Elevation & Depth

Flat, layered by tone. Only four levels:

| Level | Class | Where |
|---|---|---|
| Flat | border only | Table rows, inner panels, inputs (`shadow-xs` built in) |
| Card | `border shadow-sm` (built into `Card`) | Cards |
| Popover | `shadow-md` (built in) | Menus, selects, popovers, tooltips |
| Dialog | `shadow-lg` (built in) | Dialogs, sheets |

Don't add `shadow-xl`, `shadow-2xl`, coloured shadows, glows, gradients or blur.

## Shapes

Base radius `--radius` = 10px.

| Class | px | Where |
|---|---|---|
| `rounded-md` | 8 | Buttons, inputs, selects, tabs, menu items, small panels |
| `rounded-lg` | 10 | Dialogs, popovers, alert boxes |
| `rounded-xl` | 14 | Cards (built into `Card`) |
| `rounded-full` | | Status pills, badges, avatars, switches |

Don't use `rounded-2xl`, `rounded-3xl`, plain `rounded` or `rounded-sm` in new code.

## Components

Use the components in `app/src/components/ui/` as they are. **Don't change their height, padding or font size with `className`**; pick a size prop instead. Raw `<button>` is only for things that aren't buttons visually (a whole clickable row is a `TableRow onClick`).

### Buttons (`ui/button.tsx`)

| Size prop | Height | Where |
|---|---|---|
| `default` | 36px | Page actions in `PageHeader`, form Save/Cancel, dialog buttons |
| `sm` | 32px | Card headers, table toolbars, filter bars, row actions, bulk bar |
| `lg` | 40px | Only sign-in, sign-up and onboarding's single main action |
| `icon` | 36×36 | Icon-only next to default buttons |
| `icon-sm` | 32×32 | Icon-only in tables and toolbars (needs `aria-label` or `title`) |
| `xs`, `icon-xs` | 24 | Avoid; only inside a dense cell where 32px can't fit |

| Variant | Use |
|---|---|
| `default` (orange) | The one main action of the page or dialog |
| `outline` | Other actions next to it (Export, Print, Edit) |
| `ghost` | Toolbar and icon buttons, menus |
| `destructive` | Confirming a delete/void inside a confirm dialog |
| `link` | Inline text actions |

Icons inside buttons are 16px (automatic). Label text: verb first, sentence case ("Record payment", not "RECORD PAYMENT" or "Payment!").

### Inputs (`ui/input.tsx`, `ui/select.tsx`, `ui/textarea.tsx`)

36px tall (`Input`, `SelectTrigger` default), 14px text on desktop, 16px on phones. In table toolbars and filter bars use `SelectTrigger size="sm"` (32px) and `className="h-8"` on `Input` (the one allowed height override, so fields line up with `sm` buttons). Labels `Label` (14px medium) above the field, `gap-2`; hints and errors `text-xs` under it; errors `text-danger` with `aria-invalid` and `aria-describedby`.

One-of choices use `ChoiceGroup`, never a row of toggle buttons.

### Sidebar and top bar (`ui/sidebar.tsx`, `dashboard-shell.tsx`, `sidebar-section.tsx`)

- Menu item: `SidebarMenuButton` default size, 32px, 14px text, 16px icon, `rounded-md`. Active: orange tint `bg-sidebar-primary` with `text-sidebar-primary-foreground`.
- Section label (Sales, Finance…): 28px, 12px medium, muted, with the chevron; one section open at a time.
- Business logo: up to 40px tall, 104px wide.
- Top bar: 56px, page finder (Ctrl K), notifications, account menu.

### Cards (`ui/card.tsx`)

16px padding, `rounded-xl`, `border shadow-sm`, 16px between header and content. `CardTitle` is set by its role: `text-base` for a main card, `text-sm` for a small one. Padding overrides: none, except `p-0` on `CardContent` when a table runs edge to edge.

**Stat card:** `CardHeader className="pb-2"` with `CardTitle className="text-sm font-medium text-muted-foreground"`, then the figure `text-2xl font-semibold tabular-nums`, then an optional `text-xs text-muted-foreground` note. No coloured icon tiles.

### Tables (`ui/table.tsx`)

Body text 14px, header row 36px with 12px medium muted sentence-case labels on `bg-muted/60`, cells `px-3 py-2.5` (~40px rows). Amounts right-aligned with `tabular-nums`. Clickable rows use `TableRow onClick` (keyboard works). Long lists use `ListPager`.

### Status and badges

Document status: `StatusPill` (pill with border) or the list pane's coloured text. Other labels: `Badge` (`text-xs`, `rounded-full`) with `variant="outline"` or `secondary`. Status always comes from the status tokens above.

### Tabs (`ui/tabs.tsx`)

One row, 36px, scrolls sideways when full (`tabs-scroll`). Never `grid grid-cols-N` or `flex-wrap` on a `TabsList`.

### Dialogs (`ui/dialog.tsx`)

Native `<dialog>`, `max-w-lg` (512px) by default, 24px padding, title `text-lg font-semibold` (built in), buttons right-aligned (`default` size). Use for confirmations and short tasks; full forms are pages.

### Icons

`lucide-react`. 16px (`size-4`) in buttons, menus and text; 14px (`size-3.5`) next to `text-xs`; 20px (`size-5`) in empty states and section headers. `aria-hidden="true"` when next to text.

### Empty states

`text-sm text-muted-foreground` sentence, optional 20px icon, and one `outline` or `default` button with the next step.

## Do's and Don'ts

**Do**
- Start every page with `PageHeader` and use the role classes above.
- Use `text-success|warning|danger|info` and `bg-*-tint` for status.
- Pick button and input sizes with the `size` prop.
- Check light and dark mode, and a 375px phone, before finishing a screen.
- Format money with `useTaxRegime().formatMoney` and right-align it.

**Don't**
- Tailwind palette colours (`emerald-`, `slate-`, `amber-`, `blue-`, `indigo-`, `red-`, `rose-`, `purple-`, `zinc-`, `gray-`) or hex values in app screens.
- `font-bold`, `font-extrabold`, `font-black`, `uppercase`, `tracking-wider`.
- `text-[NNpx]` or anything below `text-xs`.
- Hand-set heights on buttons (`h-7`, `h-10`…), or padding overrides on cards.
- Gradients, glows, blur, coloured icon tiles, looping pulse/ping, `transition-all`, hover zoom, emoji or "!" in messages.
- `font-mono` for anything but identifiers (document numbers, codes, serials).
- More than one orange (`default`) button in the same area.

## The public website

genesoftinfotech.com (`app/src/app/(marketing)`) keeps its own warmer look and is not covered by the sizes above:
- Colours: `--s-*` tokens on `.site` in `globals.css`, used as `bg-s-*` / `text-s-*` (page `#FBFAF8`, ink `#1F1E1D`, orange `#EF7F1A` with dark text, orange text `#AC5009`); never `slate`/`blue`/`white` classes.
- Fonts: Sora for headings (`font-display`), Manrope for text (`font-site`), weights up to 600.
- No orange call-to-action bands; calm cards instead.

## Moving existing screens to this file

Written 2026-12-15 after a scan of 494 app files: about 4,700 Tailwind palette colours, 471 bold/black weights, 73 custom pixel font sizes, 107 hand-set button heights, 160 raw `<button>`s, card padding overrides and 757 `font-mono` uses. Screens are moved module by module with `app/scripts/design-sweep.mjs` (dry run by default, `--write` to apply, `--check` for its self-test; leaves printed documents alone) plus a hand pass on what it lists, (Sales, Finance, Purchase & inventory, HR, CRM, Projects, Settings, Super Admin); each module is checked in the browser in light and dark before and after. New code follows this file from today.
