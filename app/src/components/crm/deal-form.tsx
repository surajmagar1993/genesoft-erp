"use client"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ArrowLeft, Save, X } from "lucide-react"
import { toast } from "sonner"

export type DealStage = "PROSPECTING" | "QUALIFICATION" | "PROPOSAL" | "NEGOTIATION" | "CLOSED_WON" | "CLOSED_LOST"

export interface DealFormData {
    id?: string
    title: string
    contactName: string
    company: string
    value: number
    stage: DealStage
    probability: number
    expectedClose: string
    assignedTo: string
    notes: string
}

export const defaultDealForm: DealFormData = {
    title: "",
    contactName: "",
    company: "",
    value: 0,
    stage: "PROSPECTING",
    probability: 20,
    expectedClose: "",
    assignedTo: "",
    notes: "",
}

const stageProbability: Record<DealStage, number> = {
    PROSPECTING: 20, QUALIFICATION: 40, PROPOSAL: 60, NEGOTIATION: 80, CLOSED_WON: 100, CLOSED_LOST: 0,
}

interface DealFormProps {
    // Partial: server pages can't import the defaults from this client file, so they're merged here
    initialData?: Partial<DealFormData>
    mode: "create" | "edit"
}

export function DealForm({ initialData, mode }: DealFormProps) {
    const router = useRouter()
    const [form, setForm] = useState<DealFormData>({ ...defaultDealForm, ...initialData })
    const [isSubmitting, setIsSubmitting] = useState(false)

    const update = (field: keyof DealFormData, value: DealFormData[keyof DealFormData]) => {
        setForm((prev) => {
            const updated = { ...prev, [field]: value };

            // Auto update probability if stage changes
            if (field === 'stage') {
                updated.probability = stageProbability[value as DealStage];
            }

            return updated;
        });
    }

    const handleSave = async () => {
        if (!form.title.trim()) {
            document.getElementById("deal-title")?.focus()
            toast.error("Enter a deal title")
            return
        }

        setIsSubmitting(true)

        const payload = {
            title: form.title,
            contact_name: form.contactName,
            company: form.company,
            value: form.value,
            stage: form.stage,
            probability: form.probability,
            expected_close: form.expectedClose || "",
            assigned_to: form.assignedTo,
            notes: form.notes,
        }

        const { createDeal, updateDeal } = await import("@/app/actions/crm/deals")
        const result = mode === "create"
            ? await createDeal(payload)
            : await updateDeal(form.id!, payload)

        if (result.error) {
            toast.error(result.error)
            setIsSubmitting(false)
        } else {
            router.push("/crm/deals")
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <Button variant="ghost" size="icon" onClick={() => router.push("/crm/deals")} aria-label="Back">
                        <ArrowLeft className="h-4 w-4" />
                    </Button>
                    <div>
                        <h1 className="text-xl font-semibold tracking-tight">
                            {mode === "create" ? "New Deal" : "Edit Deal"}
                        </h1>
                        <p className="text-muted-foreground mt-1">
                            {mode === "create"
                                ? "Add a new sales opportunity"
                                : "Update deal details"}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" onClick={() => router.push("/crm/deals")} disabled={isSubmitting}>
                        <X className="h-4 w-4 mr-2" />
                        Cancel
                    </Button>
                    <Button onClick={handleSave} disabled={isSubmitting}>
                        <Save className="h-4 w-4 mr-2" />
                        {isSubmitting ? "Saving..." : "Save Deal"}
                    </Button>
                </div>
            </div>

            <Card>
                <CardContent className="pt-6 space-y-6">
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="deal-title">Deal title <span className="text-destructive" aria-hidden="true">*</span></Label>
                            <Input
                                id="deal-title"
                                required
                                value={form.title}
                                onChange={(e) => update("title", e.target.value)}
                                placeholder="Enter deal title"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>Contact name</Label>
                                <Input aria-label="Contact name"
                                    value={form.contactName}
                                    onChange={(e) => update("contactName", e.target.value)}
                                    placeholder="Enter contact name"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label>Company</Label>
                                <Input aria-label="Company"
                                    value={form.company}
                                    onChange={(e) => update("company", e.target.value)}
                                    placeholder="Enter company name"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-3 gap-4">
                            <div className="space-y-2">
                                <Label>Deal value</Label>
                                <Input aria-label="Deal value"
                                    type="number"
                                    min="0"
                                    value={form.value}
                                    onChange={(e) => update("value", parseInt(e.target.value) || 0)}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label>Expected close date</Label>
                                <Input aria-label="Expected close date"
                                    type="date"
                                    value={form.expectedClose}
                                    onChange={(e) => update("expectedClose", e.target.value)}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label>Assigned to</Label>
                                <Input aria-label="Assigned to"
                                    value={form.assignedTo}
                                    onChange={(e) => update("assignedTo", e.target.value)}
                                    placeholder="Sales rep name"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4 border-t pt-4 mt-4">
                            <div className="space-y-2">
                                <Label>Pipeline stage</Label>
                                <Select value={form.stage} onValueChange={(v) => update("stage", v as DealStage)}>
                                    <SelectTrigger aria-label="Pipeline stage">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="PROSPECTING">Prospecting</SelectItem>
                                        <SelectItem value="QUALIFICATION">Qualification</SelectItem>
                                        <SelectItem value="PROPOSAL">Proposal</SelectItem>
                                        <SelectItem value="NEGOTIATION">Negotiation</SelectItem>
                                        <SelectItem value="CLOSED_WON">Closed won</SelectItem>
                                        <SelectItem value="CLOSED_LOST">Closed lost</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label>Probability (%)</Label>
                                <Input aria-label="Probability (%)"
                                    type="number"
                                    min="0"
                                    max="100"
                                    value={form.probability}
                                    onChange={(e) => update("probability", parseInt(e.target.value) || 0)}
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label>Notes</Label>
                            <Textarea aria-label="Notes"
                                value={form.notes}
                                onChange={(e) => update("notes", e.target.value)}
                                placeholder="Add deal requirements or details here..."
                                className="min-h-[100px]"
                            />
                        </div>
                    </div>
                </CardContent>
            </Card>
        </div>
    )
}
