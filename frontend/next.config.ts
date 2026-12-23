import type { NextConfig } from "next";

// Next.js streams inline bootstrap scripts, so scripts allow 'unsafe-inline' (no nonces on static pages);
// everything else is locked to this origin. Dev mode also needs eval for fast refresh.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// Invoice pages load Square's card form: its script, its iframe, and the calls it makes (sandbox and live).
const squareHosts = "https://sandbox.web.squarecdn.com https://web.squarecdn.com";
const paymentPolicy = contentSecurityPolicy
  .replace("script-src 'self'", `script-src 'self' ${squareHosts}`)
  .replace("style-src 'self' 'unsafe-inline'", `style-src 'self' 'unsafe-inline' ${squareHosts}`)
  .replace("font-src 'self' data:", "font-src 'self' data: https://square-fonts-production-f.squarecdn.com https://d1g145x70srn7h.cloudfront.net")
  .replace("connect-src 'self'", `connect-src 'self' ${squareHosts} https://pci-connect.squareupsandbox.com https://pci-connect.squareup.com`)
  .replace("object-src 'none'", `frame-src ${squareHosts}; object-src 'none'`);

// Help articles may show images from other https sites and YouTube or Vimeo players (the API allows nothing else).
const articlePolicy = contentSecurityPolicy
  .replace("img-src 'self' data: blob:", "img-src 'self' data: blob: https:")
  .replace("object-src 'none'", "frame-src https://www.youtube.com https://youtube.com https://www.youtube-nocookie.com https://player.vimeo.com; object-src 'none'");
const articlePaths = ["/knowledge-base/:path*", "/portal/help/:path*", "/admin/knowledge-base/:path*"];

// Formatted contracts and proposals may show images from other https sites (logos in pasted contracts). No embeds.
const agreementPolicy = contentSecurityPolicy.replace("img-src 'self' data: blob:", "img-src 'self' data: blob: https:");
const agreementPaths = ["/admin/agreements/:path*", "/admin/contracts/:path*", "/admin/proposals/:path*", "/portal/agreements/:path*", "/contract/:path*", "/proposal/:path*"];

// Public lead forms may be embedded on the company's own websites in an iframe.
const embeddablePolicy = contentSecurityPolicy.replace("frame-ancestors 'none'", "frame-ancestors *");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

// Only staff workspace pages can use the microphone and Twilio signaling/audio.
function browserPhoneHeaders(policy: string) {
  const voicePolicy = policy.replace("connect-src 'self'", "connect-src 'self' https://*.twilio.com wss://*.twilio.com")
    + "; media-src 'self' blob: https://sdk.twilio.com; worker-src 'self' blob:";
  return securityHeaders.map((header) => header.key === "Content-Security-Policy" ? { ...header, value: voicePolicy }
    : header.key === "Permissions-Policy" ? { ...header, value: "camera=(), microphone=(self), geolocation=(), payment=()" } : header);
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
  // The legacy booking page addresses (Appointly) and each booking's private link.
  async redirects() {
    const bookingPaths = ["/book", "/booking-link", "/smart-choice-booking", "/book-appointment", "/schedule-appointment", "/appointments",
      "/appointly/public-booking", "/appointly/appointments", "/appointly/book-appointment"];
    return [
      ...bookingPaths.map((source) => ({ source, destination: "/forms/booking", permanent: false })),
      { source: "/appointly/appointment/:key", destination: "/booking/:key", permanent: false },
      // Old Solar Pro links (the import keeps report and proposal tokens).
      { source: "/solar_pro/estimate", destination: "/forms/solar", permanent: false },
      { source: "/solar_pro/portal/:token", destination: "/solar/report/:token", permanent: false },
      { source: "/solar_pro/proposal/:token", destination: "/solar/proposal/:token", permanent: false },
      // The old job application form.
      { source: "/recruitment/forms/application", destination: "/forms/job-application", permanent: false },
      // The old online store pages.
      { source: "/products/client", destination: "/store", permanent: false },
      { source: "/products/client/:path*", destination: "/store", permanent: false },
      // Staff bookmarks of the old contract and proposal pages. Records have new numbers here, so theirs open the list.
      { source: "/admin/contracts/contract", destination: "/admin/contracts/new", permanent: false },
      { source: "/admin/contracts/contract/:id(\\d+)", destination: "/admin/contracts", permanent: false },
      { source: "/admin/proposals/proposal", destination: "/admin/proposals/new", permanent: false },
      { source: "/admin/proposals/proposal/:id(\\d+)", destination: "/admin/proposals", permanent: false },
      { source: "/admin/proposals/list_proposals/:id(\\d+)", destination: "/admin/proposals", permanent: false },
      // The old customer sign-up page.
      { source: "/authentication/register", destination: "/register", permanent: false },
    ];
  },
  async headers() {
    return [
      { source: "/((?!forms/|invoice/|portal/documents/|knowledge-base|portal/help|admin/knowledge-base|admin/agreements|admin/contracts|admin/proposals|portal/agreements|contract/|proposal/).*)", headers: securityHeaders },
      { source: "/admin/:path*", headers: browserPhoneHeaders(contentSecurityPolicy) },
      ...agreementPaths.map((source) => ({
        source,
        headers: source.startsWith("/admin/") ? browserPhoneHeaders(agreementPolicy) : securityHeaders.map((header) => header.key === "Content-Security-Policy" ? { ...header, value: agreementPolicy } : header),
      })),
      ...articlePaths.map((source) => ({
        source,
        headers: source.startsWith("/admin/") ? browserPhoneHeaders(articlePolicy) : securityHeaders.map((header) => header.key === "Content-Security-Policy" ? { ...header, value: articlePolicy } : header),
      })),
      ...["/invoice/:path*", "/portal/documents/:path*"].map((source) => ({
        source,
        headers: securityHeaders.map((header) => header.key === "Content-Security-Policy" ? { ...header, value: paymentPolicy } : header),
      })),
      {
        source: "/forms/:path*",
        headers: securityHeaders.filter((header) => header.key !== "X-Frame-Options")
          .map((header) => header.key === "Content-Security-Policy" ? { ...header, value: embeddablePolicy } : header),
      },
    ];
  },
};
export default nextConfig;
