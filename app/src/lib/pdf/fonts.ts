import path from "node:path"
import { Font } from "@react-pdf/renderer"

/**
 * Noto Sans (Latin, subset) and Noto Sans Arabic for the Standard invoice PDF, under the SIL Open Font
 * License (fonts/OFL.txt). Text uses ["NotoSans", "NotoSansArabic"], so Arabic letters fall back per glyph.
 */
const dir = path.join(process.cwd(), "src/lib/pdf/fonts")
let registered = false

export const PDF_FONT = ["NotoSans", "NotoSansArabic"]

export function registerPdfFonts() {
    if (registered) return
    registered = true
    Font.register({
        family: "NotoSans",
        fonts: [
            { src: path.join(dir, "NotoSans-Regular.ttf") },
            { src: path.join(dir, "NotoSans-Bold.ttf"), fontWeight: "bold" },
            { src: path.join(dir, "NotoSans-BoldItalic.ttf"), fontWeight: "bold", fontStyle: "italic" },
            // No plain italic is shipped: italic text uses the upright face
            { src: path.join(dir, "NotoSans-Regular.ttf"), fontStyle: "italic" },
        ],
    })
    Font.register({
        family: "NotoSansArabic",
        fonts: [
            { src: path.join(dir, "NotoSansArabic-Regular.ttf") },
            { src: path.join(dir, "NotoSansArabic-Bold.ttf"), fontWeight: "bold" },
            // Arabic has no italic: the same faces stand in when the Latin text is italic
            { src: path.join(dir, "NotoSansArabic-Regular.ttf"), fontStyle: "italic" },
            { src: path.join(dir, "NotoSansArabic-Bold.ttf"), fontWeight: "bold", fontStyle: "italic" },
        ],
    })
    // Long words in item descriptions wrap instead of being hyphenated
    Font.registerHyphenationCallback((word) => [word])
}
