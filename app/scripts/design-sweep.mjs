// Moves screens to DESIGN.md: Tailwind palette colours → theme/status tokens, bold → semibold, px font sizes → scale.
// Usage: node scripts/design-sweep.mjs <file or folder>... [--write]   (dry run without --write)
// Prints what it changed and the leftovers to fix by hand (gradients, dark fills, uppercase, button heights).
import fs from "node:fs"
import path from "node:path"

const write = process.argv.includes("--write")
const roots = process.argv.slice(2).filter(a => a !== "--write")
// Printed documents keep their own fixed paper colours
const SKIP = [/components\/invoices\/templates\//, /\/lib\/pdf\//, /delivery-note/, /\/print\//]

const STATUS = {
  success: ["green", "emerald", "lime", "teal"],
  warning: ["amber", "yellow", "orange"],
  danger: ["red", "rose"],
  info: ["blue", "sky", "indigo", "cyan", "violet", "purple", "fuchsia", "pink"],
}
const NEUTRAL = ["slate", "gray", "zinc", "neutral", "stone"]
const tokenOf = fam => Object.keys(STATUS).find(k => STATUS[k].includes(fam))

const PREFIX = String.raw`((?:[a-z-]+:)*)` // variants like hover:, md:, group-hover:
const FAMS = [...NEUTRAL, ...Object.values(STATUS).flat()].join("|")
const CLASS = new RegExp(String.raw`(?<![\w-])${PREFIX}(bg|text|border|ring|fill|stroke|divide|outline|decoration|placeholder|accent|from|via|to|border-[lrtbxy])-(${FAMS})-(\d{2,3})(?:\/(\d+))?(?![\w-])`, "g")

function mapColour(variants, prop, fam, shade, alpha) {
  const n = Number(shade)
  if (prop === "from" || prop === "via" || prop === "to") return null // gradients: by hand
  const status = tokenOf(fam)
  const op = alpha ? Number(alpha) : null
  let out
  if (!status) {
    // neutrals
    if (prop === "text" || prop === "placeholder") out = n >= 700 ? "text-foreground" : "text-muted-foreground"
    else if (prop === "bg") out = n <= 200 ? "bg-muted" : n >= 800 ? null : "bg-muted"
    else if (prop.startsWith("border") || prop === "divide" || prop === "outline") out = `${prop}-border`
    else if (prop === "ring") out = "ring-border"
    else if (prop === "fill" || prop === "stroke") out = n >= 700 ? `${prop}-foreground` : `${prop}-muted-foreground`
    else return null
    if (out && op != null && prop === "bg") out = `bg-muted`
  } else {
    if (prop === "text" || prop === "fill" || prop === "stroke" || prop === "decoration" || prop === "accent" || prop === "placeholder") out = `${prop}-${status}`
    else if (prop === "bg") out = (n <= 300 || (op != null && op <= 20)) ? `bg-${status}-tint` : `bg-${status}${op != null ? "/" + op : ""}`
    else if (prop.startsWith("border") || prop === "divide" || prop === "outline" || prop === "ring") out = `${prop}-${status}/${op != null ? op : n <= 300 ? 30 : 60}`
    else return null
  }
  if (!out) return null
  return variants + out
}

function sweepText(src) {
  const notes = []
  let changed = 0
  let s = src.replace(CLASS, (m, variants, prop, fam, shade, alpha) => {
    // dark: variants of palette colours go: the tokens already carry the dark value
    if (variants.includes("dark:")) { changed++; return "\u0000" }
    const r = mapColour(variants, prop, fam, shade, alpha)
    if (r == null) { notes.push(m); return m }
    changed++
    return r
  })
  // white/black surfaces become theme surfaces (their dark: partner was removed above)
  s = s.replace(/(?<![\w-])((?:[a-z-]+:)*)bg-white(?![\w/-])/g, (m, v) => v.includes("dark:") ? (changed++, "\u0000") : (changed++, `${v}bg-card`))
  s = s.replace(/(?<![\w-])((?:[a-z-]+:)*)text-black(?![\w/-])/g, (m, v) => v.includes("dark:") ? (changed++, "\u0000") : (changed++, `${v}text-foreground`))
  // weights: 600 is the top
  s = s.replace(/(?<![\w-])((?:[a-z-]+:)*)font-(bold|extrabold|black)(?![\w-])/g, (m, v) => { changed++; return `${v}font-semibold` })
  // pixel font sizes → scale
  const PX = { 8: "xs", 9: "xs", 10: "xs", 11: "xs", 12: "xs", 13: "sm", 14: "sm", 15: "base", 16: "base", 17: "lg", 18: "lg" }
  s = s.replace(/(?<![\w-])((?:[a-z-]+:)*)text-\[(\d+)px\](?![\w-])/g, (m, v, px) => PX[px] ? (changed++, `${v}text-${PX[px]}`) : (notes.push(m), m))
  // Control heights come from the size prop (DESIGN.md): drop hand-set heights and 12px text, or switch to the size they meant.
  // Tags may span lines and hold arrows (=>), so a tag ends at the first ">" that isn't part of "=>".
  s = s.replace(/<(Button|Input|SelectTrigger|Textarea)\b(?:=>|[^>])*?>/g, (tag, name) => {
    const cls = tag.match(/className="([^"]*)"/)
    if (!cls) return tag
    const list = cls[1].split(/\s+/).filter(Boolean)
    const has = c => list.includes(c)
    const size = (tag.match(/\bsize="([a-z-]+)"/) || [, "default"])[1]
    let next = size
    const drop = []
    if (name === "Button") {
      if (size === "icon" && has("h-9") && has("w-9")) drop.push("h-9", "w-9")
      else if (size === "icon" && ((has("h-8") && has("w-8")) || (has("h-7") && has("w-7")))) { next = "icon-sm"; drop.push("h-8", "w-8", "h-7", "w-7") }
      else if (size === "sm" && (has("h-8") || has("h-7"))) drop.push("h-8", "h-7", "text-xs")
      else if (size === "sm" && has("h-9")) { next = "default"; drop.push("h-9", "text-xs") }
      else if (size === "default" && has("h-9")) drop.push("h-9")
      else if (size === "default" && has("h-10") && !list.some(c => /^w-\d/.test(c) && c !== "w-full")) { next = "lg"; drop.push("h-10") }
      else return tag
    } else if (name === "SelectTrigger") {
      if (has("h-9")) drop.push("h-9", "text-xs")
      else if (has("h-8") || has("h-7")) { next = "sm"; drop.push("h-8", "h-7", "text-xs") }
      else return tag
    } else { // Input, Textarea: 36px, or h-8 in dense rows (the one allowed override)
      if (has("h-9")) drop.push("h-9", "text-xs")
      else if (has("h-7") || (has("h-8") && has("text-xs"))) { drop.push("h-7", "text-xs"); if (!has("h-8")) list.push("h-8") }
      else return tag
    }
    changed++
    const kept = list.filter(c => !drop.includes(c)).join(" ")
    let out = kept ? tag.replace(cls[0], `className="${kept}"`) : tag.replace(/[ \t]*className="[^"]*"/, "").replace(/\n[ \t]*\n/, "\n")
    if (next !== size) {
      if (/\bsize="/.test(out)) out = out.replace(/[ \t]*\bsize="[a-z-]+"/, next === "default" ? "" : ` size="${next}"`)
      else out = out.replace(`<${name}`, `<${name} size="${next}"`)
    }
    return out
  })
  // Card already pads 16px: CardContent straight inside a padded Card drops its own p-3…p-6 (keeps p-0 and side-only padding)
  s = s.replace(/(<Card\b(?:=>|[^>])*?>)(\s*)<CardContent className="([^"]*)"/g, (m, card, gap, cls) => {
    if (/className="[^"]*\b(p-0|py-0)\b/.test(card)) return m
    const list = cls.split(/\s+/).filter(Boolean)
    const kept = list.filter(c => !/^p-[3-6]$/.test(c))
    if (kept.length === list.length) return m
    changed++
    return `${card}${gap}<CardContent${kept.length ? ` className="${kept.join(" ")}"` : ""}`
  })
  // same for CardHeader straight inside a padded Card, and a "p-4 pt-0" CardContent under a header
  s = s.replace(/(<Card\b(?:=>|[^>])*?>)(\s*)<CardHeader className="([^"]*)"/g, (m, card, gap, cls) => {
    if (/className="[^"]*\b(p-0|py-0)\b/.test(card)) return m
    const list = cls.split(/\s+/).filter(Boolean)
    const kept = list.filter(c => !/^p-[3-6]$/.test(c))
    if (kept.length === list.length) return m
    changed++
    return `${card}${gap}<CardHeader${kept.length ? ` className="${kept.join(" ")}"` : ""}`
  })
  s = s.replace(/<CardContent className="([^"]*)"/g, (m, cls, at) => {
    const list = cls.split(/\s+/).filter(Boolean)
    if (!list.includes("pt-0") || !list.some(c => /^p-[3-6]$/.test(c))) return m
    const card = s.slice(0, at).match(/<Card\b(?:=>|[^>])*?>(?![\s\S]*<Card\b[\s>])/)
    if (!card || /className="[^"]*\b(p-0|py-0)\b/.test(card[0])) return m
    const kept = list.filter(c => c !== "pt-0" && !/^p-[3-6]$/.test(c))
    changed++
    return kept.length ? `<CardContent className="${kept.join(" ")}"` : "<CardContent"
  })
  // Card's own py-4 and gap-4 already space its parts: CardContent drops extra pt-1…6 / pb-1…6 (not in a p-0/py-0 Card)
  s = s.replace(/<CardContent className="([^"]*)"/g, (m, cls, at) => {
    const list = cls.split(/\s+/).filter(Boolean)
    if (!list.some(c => /^p[tb]-[1-6]$/.test(c)) || list.some(c => /^(border-t|p-\d+)$/.test(c))) return m
    const card = s.slice(0, at).match(/<Card\b(?:=>|[^>])*?>(?![\s\S]*<Card\b[\s>])/)
    if (!card || /className="[^"]*\b(p-0|py-0)\b/.test(card[0])) return m
    const kept = list.filter(c => !/^p[tb]-[1-6]$/.test(c))
    changed++
    return kept.length ? `<CardContent className="${kept.join(" ")}"` : "<CardContent"
  })
  // buttons and tabs carry their own type (14px, medium): no text-xs / font-semibold, no restated primary colours
  s = s.replace(/<(Button|TabsTrigger)\b(?:=>|[^>])*?>/g, tag => tag.replace(/className="([^"]*)"/, (m, cls) => {
    const drop = new Set(["text-xs", "font-semibold"])
    if (tag.startsWith("<Button") && !/\bvariant=/.test(tag)) ["bg-primary", "text-primary-foreground", "hover:bg-primary/90"].forEach(c => drop.add(c))
    const list = cls.split(/\s+/).filter(Boolean)
    const kept = list.filter(c => !drop.has(c))
    if (kept.length === list.length) return m
    changed++
    return kept.length ? `className="${kept.join(" ")}"` : "className=\"\""
  }).replace(/\s*className=""/, ""))
  // card titles are never below 14px (stat card titles: text-sm font-medium)
  s = s.replace(/<CardTitle className="([^"]*)"/g, (m, cls) => /(?<![\w-])text-xs(?![\w-])/.test(cls) ? (changed++, `<CardTitle className="${cls.replace(/(?<![\w-])text-xs(?![\w-])/, "text-sm")}"`) : m)
  // money icons follow the business currency: no dollar sign
  if (/import\s*\{[^}]*\bDollarSign\b[^}]*\}\s*from "lucide-react"/.test(s)) s = s.replace(/(?<![\w.])DollarSign\b(?=\s*[,}\s/>])(?![^\n]*from "lucide-react")/g, () => (changed++, "Banknote"))
  s = s.replace(/<DollarSign\b/g, () => (changed++, "<Banknote")).replace(/import\s*\{[^}]*\}\s*from "lucide-react"/, imp => imp.includes("Banknote") ? imp.replace(/\bDollarSign,\s*/, "") : imp.replace(/\bDollarSign\b/, "Banknote"))
  // drop removed classes with the space before them (or after, at the start of a string)
  s = s.replace(/([ \t]*)\u0000([ \t]*)/g, (m, a, b) => (a && b ? " " : ""))
  // a solid status fill takes text-background (white in light mode, dark in dark mode), never text-white
  s = s.replace(/(["'`])([^"'`\n]*\bbg-(?:success|warning|danger|info)(?:\/\d+)?(?![\w-])[^"'`\n]*)\1/g, (m, q, body) => q + body.replace(/(?<![\w-])text-white(?![\w/-])/g, () => (changed++, "text-background")) + q)
  // hover on a solid status fill: slightly lighter, not the same colour
  s = s.replace(/(?<![\w-])hover:bg-(success|warning|danger|info)(?![\w/-])/g, (m, t) => `hover:bg-${t}/90`)
  // coloured icon tiles (banned): the icon stays, quiet; cards don't light up on hover
  s = s.replace(/(["'`])(p-[1-3](?:\.5)? rounded-(?:lg|md|xl|full)) bg-(?:success|warning|danger|info|primary)(?:-tint|\/\d+) text-(?:success|warning|danger|info|primary)(?: border border-(?:success|warning|danger|info|primary)\/\d+)?\1/g, (m, q, keep) => (changed++, `${q}${keep} text-muted-foreground${q}`))
  // same for tiles written in another order (h-8 w-8 / size-8 / p-2 … rounded … bg-tint … text-colour)
  s = s.replace(/(["'`])([^"'`\n]*)\1/g, (m, q, body) => {
    const c = body.split(/\s+/)
    const tile = c.some(x => /^(size-\d+|p-[1-3](\.5)?)$/.test(x) || (/^h-(6|7|8|9|10|11|12)$/.test(x) && c.includes(x.replace("h-", "w-"))))
    const round = c.some(x => /^rounded-(md|lg|xl|full)$/.test(x))
    const bg = c.findIndex(x => /^bg-(success|warning|danger|info|primary)(-tint|\/\d+)$/.test(x))
    const tx = c.findIndex(x => /^text-(success|warning|danger|info|primary)$/.test(x))
    if (!tile || !round || bg < 0 || tx < 0 || c.some(x => /^(px-|text-(xs|sm))/.test(x))) return m
    changed++
    return q + c.filter((x, i) => i !== bg && i !== tx && !/^border-(success|warning|danger|info|primary)\//.test(x)).concat("text-muted-foreground").join(" ").replace(/\s+(?=text-muted-foreground$)/, " ") + q
  })
  // an emptied tile (no fill left) is just a box around a 16px icon: keep the icon's colour, lose the box
  s = s.replace(/(["'`])([^"'`\n]*)\1/g, (m, q, body) => {
    const c = body.split(/\s+/).filter(Boolean)
    const box = x => /^(size-\d+|[hw]-(6|7|8|9|10|11|12)|p-[1-3](\.5)?|rounded-(md|lg|xl|full)|flex|items-center|justify-center|shrink-0)$/.test(x)
    if (!c.includes("text-muted-foreground") || !c.some(x => /^rounded-/.test(x)) || !c.some(x => /^(size-|h-|p-)/.test(x))) return m
    if (!c.every(x => box(x) || x === "text-muted-foreground")) return m
    changed++
    return q + "shrink-0 text-muted-foreground" + q
  })
  s = s.replace(/[ \t]hover:border-(?:success|warning|danger|info|primary)\/\d+(?![\w/-])/g, () => (changed++, ""))
  // tidy class strings: doubled spaces left by removals, duplicate classes
  s = s.replace(/(className=|cn\(|clsx\()?(["'`])([^"'`\n]*)\2/g, (m, pre, q, body) => {
    if (!/\b(text|bg|border|font)-/.test(body)) return m
    const seen = new Set()
    const tidy = body.split(/\s+/).filter(c => c && !seen.has(c) && seen.add(c)).join(" ")
    const lead = body.startsWith(" ") ? " " : "", trail = body.endsWith(" ") ? " " : ""
    return (pre ?? "") + q + lead + tidy + trail + q
  })
  // text-white on a solid status fill turns dark in dark mode
  for (const line of s.split("\n")) {
    if (/\buppercase\b/.test(line)) notes.push("uppercase: " + line.trim().slice(0, 100))
    if (/<Button[^>]*className=["'`{][^>]*\bh-(7|8|9|10|11)\b/.test(line)) notes.push("button height: " + line.trim().slice(0, 100))
    if (/bg-\[#|text-\[#/.test(line)) notes.push("hex colour: " + line.trim().slice(0, 100))
    if (/\bbg-card\b[^"'`]*\btext-foreground\b[^"'`]*\bprint:/.test(line)) notes.push("paper preview? add `light`: " + line.trim().slice(0, 100))
  }
  return { s, changed, notes }
}

function files(p) {
  const st = fs.statSync(p)
  if (st.isFile()) return /\.tsx?$/.test(p) ? [p] : []
  return fs.readdirSync(p).flatMap(f => files(path.join(p, f)))
}

if (process.argv.includes("--check")) {
  const t = c => sweepText(`<div className="${c}">`).s
  const eq = (a, b) => { if (a !== b) { console.error("FAIL", a, "!==", b); process.exit(1) } }
  eq(t("text-emerald-700 dark:text-emerald-400 font-bold"), '<div className="text-success font-semibold">')
  eq(t("bg-white dark:bg-slate-900 border-slate-200"), '<div className="bg-card border-border">')
  eq(t("bg-amber-50 border-amber-200 text-amber-800"), '<div className="bg-warning-tint border-warning/30 text-warning">')
  eq(t("hover:bg-slate-100 text-slate-500 text-[11px]"), '<div className="hover:bg-muted text-muted-foreground text-xs">')
  eq(t("bg-red-500/10 text-red-600"), '<div className="bg-danger-tint text-danger">')
  eq(t("text-emerald-700 dark:text-emerald-400"), '<div className="text-success">')
  eq(t("dark:bg-slate-900 bg-white"), '<div className="bg-card">')
  eq(t("bg-emerald-600 hover:bg-emerald-700 text-white"), '<div className="bg-success hover:bg-success/90 text-background">')
  const b = c => sweepText(c).s
  eq(b('<Button variant="ghost" size="icon" className="h-8 w-8" aria-label="x">'), '<Button variant="ghost" size="icon-sm" aria-label="x">')
  eq(b('<Button size="sm" className="h-9 text-xs">'), '<Button >'.replace(" >", ">"))
  eq(b('<Button size="sm" variant="outline" className="h-8" onClick={f}>'), '<Button size="sm" variant="outline" onClick={f}>')
  eq(b('<Input\n    value={x}\n    onChange={(e) => f(e)}\n    className="h-9 text-xs font-mono"\n/>'), '<Input\n    value={x}\n    onChange={(e) => f(e)}\n    className="font-mono"\n/>')
  eq(b('<SelectTrigger className="h-7 text-xs">'), '<SelectTrigger size="sm">')
  eq(b('<Input className="h-7 text-xs" />'), '<Input className="h-8" />')
  eq(t("p-2 rounded-lg bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400"), '<div className="shrink-0 text-muted-foreground">')
  eq(t("p-2 rounded-lg bg-primary/10 text-primary border border-primary/20"), '<div className="shrink-0 text-muted-foreground">')
  eq(b('<Card key={i} className="shadow-sm">\n  <CardContent className="p-4">'), '<Card key={i} className="shadow-sm">\n  <CardContent>')
  eq(b('<Card className="p-0">\n  <CardContent className="p-4">'), '<Card className="p-0">\n  <CardContent className="p-4">')
  eq(b('<Card>\n  <CardContent className="p-4 space-y-2">'), '<Card>\n  <CardContent className="space-y-2">')
  eq(b('<Card>\n  <CardContent className="pt-4 pb-3">'), '<Card>\n  <CardContent>')
  eq(b('import { Plus, DollarSign } from "lucide-react"\nconst m = { icon: DollarSign }'), 'import { Plus, Banknote } from "lucide-react"\nconst m = { icon: Banknote }')
  eq(b('<Button type="submit" className="w-full h-10">'), '<Button size="lg" type="submit" className="w-full">')
  eq(b('<Button size="sm" className="gap-2 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90">'), '<Button size="sm" className="gap-2">')
  eq(b('<TabsTrigger value="a" className="text-xs font-semibold">'), '<TabsTrigger value="a">')
  eq(b('<Card>\n  <CardContent className="pt-2 border-t">'), '<Card>\n  <CardContent className="pt-2 border-t">')
  eq(b('<Card className="py-0">\n  <CardContent className="pt-4 pb-3">'), '<Card className="py-0">\n  <CardContent className="pt-4 pb-3">')
  eq(b('import {\n  Plus, DollarSign, Eye,\n} from "lucide-react"\n<DollarSign />'), 'import {\n  Plus, Banknote, Eye,\n} from "lucide-react"\n<Banknote />')
  eq(b('<Card>\n  <CardHeader className="p-4 pb-2">\n  <CardContent className="p-4 pt-0 text-xs">'), '<Card>\n  <CardHeader className="pb-2">\n  <CardContent className="text-xs">')
  eq(b('<Card className="p-0">\n  <CardHeader className="p-4">\n  <CardContent className="p-4 pt-0">'), '<Card className="p-0">\n  <CardHeader className="p-4">\n  <CardContent className="p-4 pt-0">')
  eq(b('<CardTitle className="text-xs font-medium text-muted-foreground">'), '<CardTitle className="text-sm font-medium text-muted-foreground">')
  eq(t("h-8 w-8 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600"), '<div className="shrink-0 text-muted-foreground">')
  eq(t("rounded-full px-2 py-0.5 bg-emerald-50 text-emerald-700 text-xs"), '<div className="rounded-full px-2 py-0.5 bg-success-tint text-success text-xs">')
  eq(t("from-indigo-500 to-blue-600"), '<div className="from-indigo-500 to-blue-600">')
  console.log("check ok"); process.exit(0)
}

let total = 0
for (const f of roots.flatMap(files)) {
  if (SKIP.some(r => r.test(f)) || /\.test\.tsx?$/.test(f)) continue
  const src = fs.readFileSync(f, "utf8")
  const { s, changed, notes } = sweepText(src)
  if (!changed && !notes.length) continue
  total += changed
  console.log(`${changed ? "~" : " "} ${f}  ${changed} changed${notes.length ? `, ${notes.length} by hand` : ""}`)
  for (const n of [...new Set(notes)]) console.log(`    - ${n}`)
  if (write && changed) fs.writeFileSync(f, s)
}
console.log(`${write ? "Changed" : "Would change"} ${total} classes`)

export { sweepText }
