"use client"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { useTaxRegime } from "@/hooks/use-tax-regime"

import { useState, useMemo } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, Plus, Trash2, Percent, AlertTriangle } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

import {
  GstRate,
  SupplyType,
  computeLineItemGst,
  computeInvoiceGstSummary,
} from "@/lib/gst-engine"
import { TDS_SECTIONS, calculateTds } from "@/lib/tds-engine"
import { createBill, updateBill, BillStatus, BillItem } from "@/app/actions/finance/bills"
import { toast } from "sonner"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils";

/** The fields of an existing bill (snake_case row) this form reads */
export type BillFormData = {
  id: string
  bill_number?: string
  contact_id?: string
  status?: BillStatus
  bill_date?: string | Date
  due_date?: string | Date | null
  notes?: string | null
  discount?: number
  items: {
    product_id?: string | null
    description: string
    quantity: number | string
    unit_price: number | string
    tax_percent: number | string
    tax_amount: number | string
    line_total: number | string
  }[]
}

export type BillVendor = { id: string; display_name: string; company_name?: string | null; pan?: string | null; type?: string }

interface BillFormProps {
  initialData?: BillFormData
  vendors: BillVendor[]
  products: unknown[]
}

export function BillForm({ initialData, vendors }: BillFormProps) {
  const { regime, formatMoney, taxLabel, rates, defaultRate } = useTaxRegime()
  const isIndia = (regime?.mode ?? "IN_GST") === "IN_GST"
  const router = useRouter()
  const mode = initialData ? "edit" : "create"
  
  const [billNumber, setBillNumber] = useState(initialData?.bill_number || "")
  const [vendorId, setVendorId] = useState(initialData?.contact_id || "")
  const [status, setStatus] = useState<BillStatus>(initialData?.status || "DRAFT")
  const [billDate, setBillDate] = useState(initialData?.bill_date ? new Date(initialData.bill_date).toISOString().split("T")[0] : new Date().toISOString().split("T")[0])
  const [dueDate, setDueDate] = useState(initialData?.due_date ? new Date(initialData.due_date).toISOString().split("T")[0] : "")
  const [notes, setNotes] = useState(initialData?.notes || "")
  const [items, setItems] = useState<BillItem[]>(initialData?.items?.map((item) => ({
    productId: item.product_id ?? undefined,
    description: item.description,
    quantity: Number(item.quantity),
    unitPrice: Number(item.unit_price),
    taxPercent: Number(item.tax_percent),
    taxAmount: Number(item.tax_amount),
    lineTotal: Number(item.line_total)
  })) || [])

  const [discount, setDiscount] = useState(initialData?.discount || 0)
  const [supplyType, ] = useState<SupplyType>("intra") // Default to intra for now

  // Parse existing TDS deduction from notes if in edit mode
  const initialTds = (() => {
    if (initialData?.notes && initialData.notes.includes("TDS_DEDUCTION:")) {
      try {
        const jsonStr = initialData.notes.split("TDS_DEDUCTION:")[1]?.split("\n")[0]?.trim()
        return JSON.parse(jsonStr)
      } catch {
        return null
      }
    }
    return null
  })()

  const [tdsEnabled, setTdsEnabled] = useState(!!initialTds)
  const [tdsSection, setTdsSection] = useState<string>(initialTds?.sectionCode || "194C")

  const selectedVendor = useMemo(() => vendors.find((v) => v.id === vendorId), [vendors, vendorId])

  const totals = useMemo(() => {
    return computeInvoiceGstSummary(
      items.map(item => ({
        qty: item.quantity,
        unitPrice: item.unitPrice,
        gstRate: item.taxPercent as GstRate
      })),
      supplyType,
      discount,
      "FIXED"
    )
  }, [items, supplyType, discount])

  const tdsCalc = useMemo(() => {
    if (!isIndia || !tdsEnabled || totals.subtotal <= 0) return null
    return calculateTds({
      grossAmount: totals.subtotal,
      sectionCode: tdsSection,
      deducteePan: selectedVendor?.pan,
      isIndividualOrHuf: selectedVendor?.type === "INDIVIDUAL",
    })
  }, [isIndia, tdsEnabled, totals.subtotal, tdsSection, selectedVendor])

  const addLineItem = () => {
    setItems([...items, {
      description: "",
      quantity: 1,
      unitPrice: 0,
      taxPercent: defaultRate,
      taxAmount: 0,
      lineTotal: 0
    }])
  }

  const updateLineItem = (index: number, field: keyof BillItem, value: BillItem[keyof BillItem]) => {
    const newItems = [...items]
    newItems[index] = { ...newItems[index], [field]: value }
    
    // Recalculate line total for this item
    if (field === "quantity" || field === "unitPrice" || field === "taxPercent") {
      const q = field === "quantity" ? Number(value) : newItems[index].quantity
      const p = field === "unitPrice" ? Number(value) : newItems[index].unitPrice
      const t = field === "taxPercent" ? Number(value) : newItems[index].taxPercent
      
      const res = computeLineItemGst(q, p, t, supplyType)
      newItems[index].taxAmount = res.totalTaxAmount
      newItems[index].lineTotal = res.lineTotal
    }
    
    setItems(newItems)
  }

  const removeLineItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index))
  }

  const handleSave = async () => {
    if (!vendorId) {
      toast.error("Please select a vendor")
      return
    }
    if (items.length === 0) {
      toast.error("Please add at least one item")
      return
    }

    let updatedNotes = (notes || "").replace(/TDS_DEDUCTION:.*(\r?\n)?/g, "").trim()
    if (tdsEnabled && tdsCalc && tdsCalc.tdsAmount > 0) {
      const meta = {
        sectionCode: tdsCalc.sectionCode,
        tdsRate: tdsCalc.appliedRate,
        tdsAmount: tdsCalc.tdsAmount,
        is206AAPenaltyApplied: tdsCalc.is206AAPenaltyApplied,
      }
      updatedNotes = updatedNotes
        ? `${updatedNotes}\nTDS_DEDUCTION:${JSON.stringify(meta)}`
        : `TDS_DEDUCTION:${JSON.stringify(meta)}`
    }

    const data = {
      contactId: vendorId,
      billNumber,
      status,
      billDate: new Date(billDate),
      dueDate: dueDate ? new Date(dueDate) : undefined,
      subtotal: totals.subtotal,
      taxAmount: totals.totalTax,
      discount,
      total: totals.grandTotal,
      currencyCode: regime?.currency || "INR",
      notes: updatedNotes,
      items
    }

    try {
      let savedId = initialData?.id
      if (mode === "create") {
        savedId = unwrap(await createBill(data))?.id
        toast.success("Bill created successfully")
      } else if (initialData) {
        unwrap(await updateBill(initialData.id, data))
        toast.success("Bill updated successfully")
      }
      // Open the bill beside the list
      router.push(savedId ? `/finance/bills/${savedId}` : "/finance/bills")
    } catch (err) {
      toast.error(errorMessage(err) || "Failed to save bill")
    }
  }

  const { leave, trackProps } = useUnsavedChanges({ billNumber, vendorId, status, billDate, dueDate, notes, items, discount, tdsEnabled, tdsSection })

  return (
    <div className="space-y-6" {...trackProps}>
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => leave("/finance/bills")} aria-label="Back">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h2 className="text-3xl font-semibold tracking-tight">
            {mode === "create" ? "New Vendor Bill" : "Edit Bill"}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Record cost of goods or services from your vendors.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardContent className="pt-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Vendor *</Label>
                  <Select value={vendorId} onValueChange={setVendorId}>
                    <SelectTrigger aria-label="Vendor">
                      <SelectValue placeholder="Select a vendor" />
                    </SelectTrigger>
                    <SelectContent>
                      {vendors.map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {v.display_name} {v.company_name ? `(${v.company_name})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Bill Number *</Label>
                  <Input aria-label="Bill Number" 
                    value={billNumber} 
                    onChange={(e) => setBillNumber(e.target.value)} 
                    placeholder="Enter bill number"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label>Bill Date</Label>
                  <Input aria-label="Bill Date" 
                    type="date" 
                    value={billDate} 
                    onChange={(e) => setBillDate(e.target.value)} 
                  />
                </div>
                <div className="space-y-2">
                  <Label>Due Date</Label>
                  <Input aria-label="Due Date" 
                    type="date" 
                    value={dueDate} 
                    onChange={(e) => setDueDate(e.target.value)} 
                  />
                </div>
                <div className="space-y-2">
                  <Label>Status</Label>
                  <Select value={status} onValueChange={(v) => setStatus(v as BillStatus)}>
                    <SelectTrigger aria-label="Status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="DRAFT">Draft</SelectItem>
                      <SelectItem value="OPEN">Open</SelectItem>
                      <SelectItem value="PAID">Paid</SelectItem>
                      <SelectItem value="VOID">Void</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-lg">Line Items</CardTitle>
              <Button variant="outline" size="sm" onClick={addLineItem}>
                <Plus className="mr-2 h-4 w-4" /> Add Line
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Description</TableHead>
                    <TableHead className="w-[100px]">Qty</TableHead>
                    <TableHead className="w-[150px]">Unit Price</TableHead>
                    <TableHead className="w-[120px]">Tax %</TableHead>
                    <TableHead className="text-right pr-6">Total</TableHead>
                    <TableHead className="w-[50px]"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                        No items added. Click &quot;Add Line&quot; to begin.
                      </TableCell>
                    </TableRow>
                  ) : (
                    items.map((item, index) => (
                      <TableRow key={index}>
                        <TableCell className="pl-6">
                          <Input 
                            value={item.description} 
                            onChange={(e) => updateLineItem(index, "description", e.target.value)}
                            placeholder="Product or service description"
                          />
                        </TableCell>
                        <TableCell>
                          <Input 
                            type="number" 
                            value={item.quantity} 
                            onChange={(e) => updateLineItem(index, "quantity", e.target.value)}
                          />
                        </TableCell>
                        <TableCell>
                          <Input 
                            type="number" 
                            value={item.unitPrice} 
                            onChange={(e) => updateLineItem(index, "unitPrice", e.target.value)}
                          />
                        </TableCell>
                        <TableCell>
                          <Select 
                            value={item.taxPercent.toString()} 
                            onValueChange={(v) => updateLineItem(index, "taxPercent", Number(v))}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {[...new Set([...rates, item.taxPercent])].sort((a, b) => a - b).map(rate => (
                                <SelectItem key={rate} value={rate.toString()}>{rate}%</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="text-right font-medium pr-6">
                          {formatMoney(item.lineTotal)}
                        </TableCell>
                        <TableCell>
                          <Button variant="ghost" size="icon" onClick={() => removeLineItem(index)} aria-label="Delete">
                            <Trash2 className="h-4 w-4 text-red-700 dark:text-red-400" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <Label>Notes / Terms</Label>
              <Textarea aria-label="Notes / Terms" 
                className="mt-2" 
                placeholder="Internal notes or vendor terms..." 
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Subtotal</span>
                <span>{formatMoney(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{taxLabel} Total</span>
                <span>{formatMoney(totals.totalTax)}</span>
              </div>
              <div className="flex justify-between text-sm items-center">
                <span className="text-muted-foreground">Discount</span>
                <div className="flex items-center gap-2">
                  <span>-</span>
                  <Input 
                    type="number" 
                    aria-label="Discount"
                    className="h-8 w-24 text-right" 
                    value={discount}
                    onChange={(e) => setDiscount(Number(e.target.value))}
                  />
                </div>
              </div>
              <div className="pt-4 border-t flex justify-between items-center">
                <span className="font-semibold">Total Bill Amount</span>
                <span className="text-xl font-semibold text-indigo-700 dark:text-indigo-400">
                  {formatMoney(totals.grandTotal)}
                </span>
              </div>

              {/* TDS Withholding Section (India only) */}
              {isIndia && (
              <div className="pt-3 border-t space-y-3">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                      <Percent className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                      Apply Indian TDS Withholding
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Deduct tax at source per CBDT rates
                    </p>
                  </div>
                  <Switch aria-label="Apply Indian TDS Withholding"
                    checked={tdsEnabled}
                    onCheckedChange={setTdsEnabled}
                  />
                </div>

                {tdsEnabled && (
                  <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 space-y-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">TDS Section *</Label>
                      <Select value={tdsSection} onValueChange={setTdsSection}>
                        <SelectTrigger aria-label="TDS Section" className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select section" />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.values(TDS_SECTIONS).map((sec) => (
                            <SelectItem key={sec.code} value={sec.code} className="text-xs">
                              {sec.code} - {sec.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {selectedVendor && (
                      <div className="text-xs space-y-1">
                        {isIndia && <div className="flex items-center justify-between text-muted-foreground">
                          <span>Vendor PAN:</span>
                          <span className="font-mono font-medium text-foreground">
                            {selectedVendor.pan || "Not Provided"}
                          </span>
                        </div>}
                        {tdsCalc?.is206AAPenaltyApplied && (
                          <div className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 p-1.5 rounded text-xs">
                            <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                            <span>
                              Sec 206AA: Missing/invalid PAN triggers 20% penalty TDS rate.
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {tdsCalc && (
                      <div className="space-y-1 pt-1 border-t border-amber-500/20 text-xs">
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Applied Rate:</span>
                          <span className="font-semibold text-amber-700 dark:text-amber-400">{tdsCalc.appliedRate}%</span>
                        </div>
                        <div className="flex justify-between font-medium">
                          <span className="text-muted-foreground">TDS Deducted:</span>
                          <span className="text-amber-700 dark:text-amber-400">
                            - {formatMoney(tdsCalc.tdsAmount)}
                          </span>
                        </div>
                        <div className="flex justify-between font-semibold pt-1 border-t border-amber-500/20 text-foreground">
                          <span>Net Payable to Vendor:</span>
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            {formatMoney(
                              Math.max(0, totals.grandTotal - tdsCalc.tdsAmount)
                            )}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
              )}
              
              <Button className="w-full mt-4" size="lg" onClick={handleSave}>
                {mode === "create" ? "Create Bill" : "Update Bill"}
              </Button>
              <Button variant="outline" className="w-full" onClick={() => leave("/finance/bills")}>
                Cancel
              </Button>
            </CardContent>
          </Card>
          
          <Card className="bg-indigo-50/50 dark:bg-indigo-950/30 border-indigo-100 dark:border-indigo-900">
            <CardContent className="pt-6 space-y-2">
              <h4 className="font-semibold text-indigo-900 dark:text-indigo-300 flex items-center gap-2">
                <Badge variant="outline" className="bg-indigo-100 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-400 border-indigo-200">Pro Tip</Badge>
              </h4>
              <p className="text-xs text-indigo-800 dark:text-indigo-300 leading-relaxed">
                {isIndia
                  ? "Recording bills accurately helps in claiming Input Tax Credit (ITC) during GST filing. Ensure vendor GSTIN is captured in the contact profile."
                  : `Record the ${taxLabel} on each bill so the ${taxLabel} Summary shows what you can reclaim.`}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
