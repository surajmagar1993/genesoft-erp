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
