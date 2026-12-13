import { Check } from "lucide-react";
import { getAppearance } from "@/lib/appearance-server";

/** The brand name, or the uploaded logo (with its dark-mode version) when an administrator set one. */
export async function Brand() {
  const { brand_name, logo_image, logo_dark_image } = await getAppearance();
  const logo = logo_image ?? logo_dark_image;
  if (logo) {
    const dark = logo_dark_image ?? logo;
    return <div className="brand has-logo">
      <span className="brand-mark" aria-hidden="true"><Check size={22} strokeWidth={3} /></span>
      <span className="brand-logo">
        {/* eslint-disable-next-line @next/next/no-img-element -- small uploaded logo served from this site */}
        <img src={logo} alt="" className={dark !== logo ? "brand-logo-light" : undefined} />
        {/* eslint-disable-next-line @next/next/no-img-element -- small uploaded logo served from this site */}
        {dark !== logo && <img src={dark} alt="" className="brand-logo-dark" />}
        <span className="visually-hidden">{brand_name}</span>
      </span>
    </div>;
  }
  return <div className="brand">
    <span className="brand-mark" aria-hidden="true"><Check size={22} strokeWidth={3} /></span>
    <span><strong>{brand_name}</strong><small>Contractors USA</small></span>
  </div>;
}
