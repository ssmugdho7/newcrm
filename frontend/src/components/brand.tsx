import { Check } from "lucide-react";
import { getAppearance } from "@/lib/appearance-server";
import { BrandText } from "./brand-text";

/** The brand name and tagline (on one line or two), or the uploaded logo (with its dark-mode version) when an administrator set one. */
export async function Brand() {
  const { brand_name, brand_tagline, brand_layout, logo_image, logo_dark_image } = await getAppearance();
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
  return <div className={brand_layout === "one_line" ? "brand one-line" : "brand"}>
    <span className="brand-mark" aria-hidden="true"><Check size={22} strokeWidth={3} /></span>
    <BrandText name={brand_name} tagline={brand_tagline} oneLine={brand_layout === "one_line"} />
  </div>;
}

