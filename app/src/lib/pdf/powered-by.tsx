import path from "node:path"
import { Image, Text, View } from "@react-pdf/renderer"
import { PLATFORM } from "@/lib/constants/platform"

const MARK = path.join(process.cwd(), "src/lib/pdf/assets/genesoft-mark.png")

/** "Powered by [mark] Genesoft Infotech" at the foot of every page of every invoice PDF, with the page number */
export function PdfPoweredBy({ pageLabel = "number", inset = 28 }: { pageLabel?: "number" | "of"; inset?: number }) {
    return (
        <View fixed style={{ position: "absolute", bottom: 12, left: inset, right: inset, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Text style={{ fontSize: 6.5, color: "#666" }}>POWERED BY</Text>
                {/* eslint-disable-next-line jsx-a11y/alt-text */}
                <Image src={MARK} style={{ width: 9, height: 9, marginLeft: 4, marginRight: 3 }} />
                <Text style={{ fontSize: 7, color: "#444", fontWeight: "bold" }}>{PLATFORM.brandName}</Text>
            </View>
            <Text style={{ fontSize: 7, color: "#666" }} render={({ pageNumber, totalPages }) => (pageLabel === "of" ? `Page ${pageNumber} of ${totalPages}` : `${pageNumber}`)} />
        </View>
    )
}

/**
 * A slim line at the top of every page after the first: who and which document it continues, and
 * "Page 2 of 7". Sits in the page's top padding, so the page needs about 28pt of it.
 */
export function PdfContinuation({ seller, title, number, inset = 28, top = 10, pageNumbers = true }: { seller: string; title: string; number: string; inset?: number; top?: number; pageNumbers?: boolean }) {
    return (
        <View fixed style={{ position: "absolute", top, left: inset, right: inset, flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 7, color: "#444" }} render={({ pageNumber }) => (pageNumber > 1 ? `${seller} · ${title} ${number} (continued)` : "")} />
            {/* Off where the footer already says "Page 2 of 7" */}
            {pageNumbers ? <Text style={{ fontSize: 7, color: "#444" }} render={({ pageNumber, totalPages }) => (pageNumber > 1 ? `Page ${pageNumber} of ${totalPages}` : "")} /> : null}
        </View>
    )
}
