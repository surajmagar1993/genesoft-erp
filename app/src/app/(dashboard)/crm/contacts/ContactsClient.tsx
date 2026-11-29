"use client"

import { useState, useTransition, useRef } from "react"
import { useRouter } from "next/navigation"
import Papa from "papaparse"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem,
    DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
    Plus, Search, Download, Upload, MoreHorizontal,
    Mail, Phone, Building2, User, Pencil, Trash2, Receipt, Eye, Loader2,
} from "lucide-react"
import { deleteContact, type Contact, importContacts, exportContacts } from "@/app/actions/crm/contacts"
import { formatCurrency } from "@/lib/utils"
import { RequireRole } from "@/components/auth/role-context"
import { toast } from "sonner"

/** Figures for the whole customer list, not just the page shown */
export interface CustomerCounts {
    all: number
    COMPANY: number
    INDIVIDUAL: number
    outstanding: number
}

type CustomerFilter = "all" | "COMPANY" | "INDIVIDUAL"

interface Props {
    initialContacts: Contact[]
    total: number
    baseCurrency: string
    counts: CustomerCounts
    type: CustomerFilter
}

const FILTERS: { value: CustomerFilter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "COMPANY", label: "Businesses" },
    { value: "INDIVIDUAL", label: "Individuals" },
]

export default function ContactsClient({ initialContacts, total, baseCurrency, counts, type: filterType }: Props) {
    const router = useRouter()
    const [searchQuery, setSearchQuery] = useState("")

    const setFilterType = (value: CustomerFilter) => {
        const params = new URLSearchParams(window.location.search)
        if (value === "all") params.delete("type")
        else params.set("type", value)
        params.set("page", "1")
        router.push(`/crm/contacts?${params.toString()}`)
    }
    const [deletingId, setDeletingId] = useState<string | null>(null)
    const [isExporting, setIsExporting] = useState(false)
    const [isImporting, setIsImporting] = useState(false)
    const fileInputRef = useRef<HTMLInputElement>(null)
    const [, startTransition] = useTransition()

    // Server-side search handler
    const handleSearch = (query: string) => {
        setSearchQuery(query)
        const params = new URLSearchParams(window.location.search)
        if (query) {
            params.set("search", query)
        } else {
            params.delete("search")
        }
        params.set("page", "1")
        router.push(`/crm/contacts?${params.toString()}`)
    }

    const handlePageChange = (page: number) => {
        const params = new URLSearchParams(window.location.search)
        params.set("page", page.toString())
        router.push(`/crm/contacts?${params.toString()}`)
    }

    const handleDelete = (id: string) => {
        setDeletingId(id)
        startTransition(async () => {
            const { error } = await deleteContact(id)
            if (!error) {
                router.refresh()
            }
            setDeletingId(null)
        })
    }

    const searchParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams()
    const currentPage = parseInt(searchParams.get("page") || "1")
    const limit = 10
    const totalPages = Math.ceil(total / limit)

    const handleExport = async () => {
        setIsExporting(true)
        try {
            const data = await exportContacts()
            const csv = Papa.unparse(data)
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
            const url = URL.createObjectURL(blob)
            const link = document.createElement("a")
            link.href = url
            link.setAttribute("download", `customers_export_${new Date().toISOString().split('T')[0]}.csv`)
            document.body.appendChild(link)
            link.click()
            document.body.removeChild(link)
        } catch (error) {
            console.error("Export failed", error)
            toast.error("Export failed!")
        } finally {
            setIsExporting(false)
        }
    }

    const handleImportClick = () => {
        fileInputRef.current?.click()
    }

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return

        setIsImporting(true)
        Papa.parse(file, {
            header: true,
            skipEmptyLines: true,
            complete: async (results) => {
                const { error, count } = await importContacts(results.data as Record<string, unknown>[])
                setIsImporting(false)
                if (error) {
                    toast.error(`Import failed: ${error}`)
                } else {
                    toast.success(`Imported ${count} customers.`)
                    router.refresh()
                }
                if (fileInputRef.current) {
                    fileInputRef.current.value = ""
                }
            },
            error: (error) => {
                console.error("Parse error:", error)
                toast.error("Failed to parse CSV file.")
                setIsImporting(false)
            }
        })
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">Customers</h1>
                    <p className="text-muted-foreground mt-1">People and businesses you sell to or buy from</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <input 
                        type="file" 
                        accept=".csv" 
                        ref={fileInputRef} 
                        className="hidden" 
                        onChange={handleFileUpload} 
                    />
                    <Button variant="outline" size="sm" onClick={handleImportClick} disabled={isImporting}>
                        {isImporting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
                        Import
                    </Button>
                    <Button variant="outline" size="sm" onClick={handleExport} disabled={isExporting}>
                        {isExporting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
                        Export
                    </Button>
                    <Button size="sm" onClick={() => router.push("/crm/contacts/new")}>
                        <Plus className="h-4 w-4 mr-2" />New Customer
                    </Button>
                </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <Card>
                    <CardContent className="pt-4 pb-3">
                        <p className="text-xs text-muted-foreground">All customers</p>
                        <p className="text-2xl font-bold">{counts.all}</p>
                    </CardContent>
                </Card>
                <Card>
                    <CardContent className="pt-4 pb-3">
                        <p className="text-xs text-muted-foreground">Businesses</p>
                        <p className="text-2xl font-bold">{counts.COMPANY}</p>
                    </CardContent>
                </Card>
                <Card>
                    <CardContent className="pt-4 pb-3">
                        <p className="text-xs text-muted-foreground">Individuals</p>
                        <p className="text-2xl font-bold">{counts.INDIVIDUAL}</p>
                    </CardContent>
                </Card>
                <Card>
                    <CardContent className="pt-4 pb-3">
                        <p className="text-xs text-muted-foreground">Total outstanding</p>
                        <p className="text-2xl font-bold">{formatCurrency(counts.outstanding, baseCurrency)}</p>
                    </CardContent>
                </Card>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[12rem] max-w-sm">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                        type="search"
                        placeholder="Search by name, email, phone or company"
                        className="pl-8"
                        value={searchQuery}
                        onChange={(e) => handleSearch(e.target.value)}
                    />
                </div>
                <div className="ml-auto flex gap-1.5" role="group" aria-label="Show">
                    {FILTERS.map((f) => (
                        <Button
                            key={f.value}
                            size="sm"
                            variant={filterType === f.value ? "default" : "outline"}
                            aria-pressed={filterType === f.value}
                            className="h-8 rounded-full text-xs"
                            onClick={() => setFilterType(f.value)}
                        >
                            {f.label} ({counts[f.value]})
                        </Button>
                    ))}
                </div>
            </div>

            <Card>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Customer</TableHead>
                            <TableHead>Contact Info</TableHead>
                            <TableHead>Tax IDs</TableHead>
                            <TableHead>Group</TableHead>
                            <TableHead className="text-right">Balance</TableHead>
                            <TableHead className="w-[50px]"></TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {initialContacts.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                                    No customers found.
                                </TableCell>
                            </TableRow>
                        ) : initialContacts.map((contact) => (
                            <TableRow 
                                key={contact.id}
                                className="cursor-pointer hover:bg-muted/50"
                                onClick={() => router.push(`/crm/contacts/${contact.id}`)}
                            >
                                <TableCell>
                                    <div className="flex items-center gap-3">
                                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                                            {contact.type === "COMPANY" ? (
                                                <Building2 className="h-5 w-5 text-primary" />
                                            ) : (
                                                <User className="h-5 w-5 text-primary" />
                                            )}
                                        </div>
                                        <div>
                                            <p className="font-medium leading-none">{contact.display_name}</p>
                                            <p className="text-sm text-muted-foreground capitalize mt-1">
                                                {contact.type === "COMPANY" ? "Business" : "Individual"}
                                            </p>
                                        </div>
                                    </div>
                                </TableCell>
                                <TableCell>
                                    <div className="space-y-1">
                                        <div className="flex items-center text-sm">
                                            <Mail className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                                            {contact.email}
                                        </div>
                                        <div className="flex items-center text-sm text-muted-foreground">
                                            <Phone className="mr-2 h-3.5 w-3.5" />
                                            {contact.phone}
                                        </div>
                                    </div>
                                </TableCell>
                                <TableCell>
                                    <div className="space-y-1 text-sm">
                                        {contact.gstin && (
                                            <div className="flex justify-between gap-4">
                                                <span className="text-muted-foreground">Tax ID:</span>
                                                <span className="font-medium">{contact.gstin}</span>
                                            </div>
                                        )}
                                        {contact.pan && (
                                            <div className="flex justify-between gap-4">
                                                <span className="text-muted-foreground">PAN:</span>
                                                <span className="font-medium">{contact.pan}</span>
                                            </div>
                                        )}
                                        {!contact.gstin && !contact.pan && (
                                            <span className="text-muted-foreground">-</span>
                                        )}
                                    </div>
                                </TableCell>
                                <TableCell>
                                    <Badge variant="secondary" className="capitalize">
                                        {contact.customer_group}
                                    </Badge>
                                </TableCell>
                                <TableCell className="text-right font-medium">
                                    {(contact.balance ?? 0) > 0 ? (
                                        <span className="text-destructive">{formatCurrency(contact.balance, baseCurrency)}</span>
                                    ) : (
                                        <span className="text-muted-foreground">{formatCurrency(0, baseCurrency)}</span>
                                    )}
                                </TableCell>
                                <TableCell onClick={(e) => e.stopPropagation()}>
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button variant="ghost" size="icon" disabled={deletingId === contact.id} aria-label="More actions">
                                                {deletingId === contact.id
                                                    ? <Loader2 className="h-4 w-4 animate-spin" />
                                                    : <MoreHorizontal className="h-4 w-4" />}
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            <DropdownMenuItem onClick={() => router.push(`/crm/contacts/${contact.id}`)}>
                                                <Eye className="h-4 w-4 mr-2" />View Details
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onClick={() => router.push(`/crm/contacts/${contact.id}/edit`)}>
                                                <Pencil className="h-4 w-4 mr-2" />Edit Customer
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onClick={() => router.push(`/crm/contacts/${contact.id}`)}>
                                                <Receipt className="h-4 w-4 mr-2" />View Ledger
                                            </DropdownMenuItem>
                                            <DropdownMenuSeparator />
                                            <RequireRole min="MANAGER"><DropdownMenuItem
                                                className="text-destructive focus:text-destructive"
                                                onClick={() => handleDelete(contact.id)}
                                            >
                                                <Trash2 className="h-4 w-4 mr-2" />Delete Customer
                                            </DropdownMenuItem></RequireRole>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
                {totalPages > 1 && (
                    <div className="flex items-center justify-between px-4 py-4 border-t bg-muted/20">
                        <p className="text-sm text-muted-foreground">
                            Showing <span className="font-medium">{(currentPage - 1) * limit + 1}</span> to{" "}
                            <span className="font-medium">{Math.min(currentPage * limit, total)}</span> of{" "}
                            <span className="font-medium">{total}</span> customers
                        </p>
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handlePageChange(currentPage - 1)}
                                disabled={currentPage === 1}
                            >
                                Previous
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handlePageChange(currentPage + 1)}
                                disabled={currentPage === totalPages}
                            >
                                Next
                            </Button>
                        </div>
                    </div>
                )}
            </Card>
        </div>
    )
}
