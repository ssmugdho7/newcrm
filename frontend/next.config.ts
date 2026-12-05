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

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
  async headers() {
    return [
      { source: "/((?!forms/).*)", headers: securityHeaders },
      {
        source: "/forms/:path*",
        headers: securityHeaders.filter((header) => header.key !== "X-Frame-Options")
          .map((header) => header.key === "Content-Security-Policy" ? { ...header, value: embeddablePolicy } : header),
      },
    ];
  },
};
export default nextConfig;
