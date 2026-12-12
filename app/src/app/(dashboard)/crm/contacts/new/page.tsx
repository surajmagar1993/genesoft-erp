import { ContactForm } from "@/components/crm/contact-form"
import { getTenantId } from "@/lib/get-tenant-id"
import { getTenantTaxContext } from "@/lib/tenant-tax"
import { COUNTRIES } from "@/lib/constants/countries"

export const metadata = { title: "New customer | Genesoft ERP" }
export const dynamic = "force-dynamic"

export default async function NewContactPage() {
    // A new customer starts in the business's own country and currency, already on the first paint
    const ctx = await getTenantTaxContext(await getTenantId("crm"))
    const home = COUNTRIES.find((c) => c.code === ctx.regime.countryCode)
    const defaults = home
        ? { countryCode: home.code, currencyCode: ctx.currency, phoneDialCode: home.dialCode, mobileDialCode: home.dialCode, billingCountry: home.name }
        : { currencyCode: ctx.currency }
    return <ContactForm mode="create" initialData={defaults} />
}
