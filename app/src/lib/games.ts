/**
 * Our own games on the website (Super Admin → Website → Games). Pure rules:
 * what a game needs before it can say "Out now", and the starting text of its
 * privacy policy. Both stores need a public privacy policy page for each game
 * (App Review Guideline 5.1.1; Google Play User Data policy).
 */
import { OWNER_TODO } from "@/lib/legal-markdown"

export const GAME_STATUSES = ["In development", "Coming soon", "Out now"] as const
export const GAME_PLATFORMS = ["Android and iOS", "Android", "iOS"] as const
export const GAME_SCREENSHOTS = [1, 2, 3, 4, 5, 6].map((n) => `screenshot${n}`)

type GameData = Record<string, unknown>
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")

/** The policy is written, with no notes left for the owner: only then does its page exist. */
export function gamePrivacyReady(d: GameData): boolean {
    return !!str(d.privacy) && !str(d.privacy).includes(OWNER_TODO) && !!str(d.privacyDate)
}

const storeHost = (url: string, host: string) => {
    try {
        return new URL(url).hostname === host
    } catch {
        return false
    }
}

/** Why a game can't be saved or published as it is, or null. */
export function gameProblem(d: GameData, publishing: boolean): string | null {
    const play = str(d.playUrl), apple = str(d.appStoreUrl)
    if (play && !storeHost(play, "play.google.com")) return "Google Play link: it must start with https://play.google.com/"
    if (apple && !storeHost(apple, "apps.apple.com")) return "App Store link: it must start with https://apps.apple.com/"
    if (publishing && str(d.status) === "Out now") {
        if (!play && !apple) return "Add the Google Play or App Store link before showing the game as Out now."
        if (!gamePrivacyReady(d)) return "Finish the privacy policy and its date before showing the game as Out now. Both stores require it."
    }
    return null
}

/**
 * Starting text for a new game's privacy policy. It claims nothing about what
 * the game collects: those parts are notes to fill in from the finished game
 * and its SDKs, and the page stays hidden until none are left.
 */
export const GAME_PRIVACY_STARTER = `## Who we are {#who-we-are}
[OWNER: game name] is made by **{legalName}** ("Genesoft", "we"). This privacy policy explains what the game does with your information. You can reach us about privacy at {email} or {phone}, or write to {address}.

## What the game collects {#data-we-collect}
[OWNER: list everything the game and its SDKs collect, such as device or advertising ID, crash reports, gameplay analytics, scores, name or email, and why each is needed. If it collects nothing, say so plainly.]

## Ads, analytics and purchases {#third-parties}
[OWNER: name every outside service in the game, such as an ad network, analytics, crash reporting, sign-in or the stores' payments, what each receives, and link its privacy policy. Say so if there are none. Confirm that each protects your players' data as this policy describes.]

## How long we keep it {#retention}
[OWNER: how long each kind of information is kept, and what happens to it afterwards.]

## Delete your data {#delete-data}
To ask for your data to be deleted, or to withdraw consent you gave, email {email} with the name of the game.
[OWNER: say what is deleted, what must be kept and why, and how many days it takes. If players can create an account, also explain how to delete it inside the game.]

## How we protect it {#security}
[OWNER: how information is protected when it is sent and stored.]

## Children {#children}
[OWNER: the ages the game is made for, matching the age groups chosen in Google Play and the App Store. If children can play, say how a parent's consent is obtained and how a parent can see or delete their child's data.]

## Your rights {#your-rights}
You can ask us what information we hold about you, and ask us to correct or delete it, by emailing {email}. Depending on where you live, you may also have the right to complain to your data protection authority.

## Changes to this policy {#changes}
If we change this policy, we'll update this page and the date at the top.
`
