import type { NextConfig } from "next";

/**
 * Content-Security-Policy: what a page may load and where it may send data.
 * Scripts only from this site, Razorpay checkout and Cloudflare Turnstile
 * ('unsafe-inline' is needed for Next.js's own inline scripts; 'unsafe-eval'
 * only in local development). Connections only to this site, Supabase and the
 * same two services. No plugins, no <base> tricks, forms post only here.
 */
const isDev = process.env.NODE_ENV !== "production"
const supabase = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "").origin
  } catch {
    return "https://*.supabase.co"
  }
})()
// Google Analytics on the public website, only when it is set up (src/components/marketing/analytics.tsx)
const ga = process.env.NEXT_PUBLIC_GA_ID
  ? { script: " https://www.googletagmanager.com", connect: " https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com" }
  : { script: "", connect: "" }
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://checkout.razorpay.com https://*.razorpay.com https://challenges.cloudflare.com${ga.script}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${supabase} ${supabase.replace("https://", "wss://")} https://*.razorpay.com https://challenges.cloudflare.com${ga.connect}`,
  "frame-src 'self' https://*.razorpay.com https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ")

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // Camera stays allowed for the in-app barcode scanner
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Invoice PDF fonts (Noto Sans + Noto Sans Arabic, read from disk by src/lib/pdf/fonts.ts) and the
  // "Powered by" Genesoft mark: any server function may email an invoice PDF, so every function carries them (~490 KB)
  outputFileTracingIncludes: { "/**": ["./src/lib/pdf/fonts/*.ttf", "./src/lib/pdf/assets/*.png"] },
  // CVs (careers form, HR → Recruitment) are up to 4 MB: server actions accept 1 MB unless told otherwise,
  // and Vercel refuses request bodies over 4.5 MB
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  // The ERP product pages moved under /erp when the company website took over "/",
  // and the old static genesoftinfotech.com pages (*.html) point to their new homes
  async redirects() {
    return [
      { source: "/pricing", destination: "/erp/pricing", permanent: true },
      { source: "/index.html", destination: "/", permanent: true },
      { source: "/about.html", destination: "/about", permanent: true },
      { source: "/services.html", destination: "/services", permanent: true },
      { source: "/contact.html", destination: "/contact", permanent: true },
      { source: "/careers.html", destination: "/careers", permanent: true },
      // Companies became business customers in the one Customers list (2026-11-29)
      { source: "/crm/companies", destination: "/crm/contacts?type=COMPANY", permanent: true },
      { source: "/crm/companies/:path*", destination: "/crm/contacts?type=COMPANY", permanent: true },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Everything except the public web forms (which customers embed in iframes) refuses framing
      {
        source: "/:path((?!forms/).*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: `${csp}; frame-ancestors 'self'` },
        ],
      },
    ];
  },
};

export default nextConfig;
