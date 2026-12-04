import Link from "next/link";
import { Building2, HardHat } from "lucide-react";
import { Brand } from "./brand";
import { SignInForm } from "./sign-in-form";
import { AppearanceImage } from "@/components/appearance/appearance-image";
import { getAppearance } from "@/lib/appearance-server";
import type { Area } from "@/lib/crm";

export async function SignInPage({ area }: { area: Area }) {
  const staff = area === "staff";
  const appearance = await getAppearance();
  return <main className="sign-in-page" id="main-content">
    <aside className={`sign-in-aside${appearance.background_image ? " has-appearance-image" : ""}`}>
      <Brand />
      <div className="sign-in-story">
        {staff ? <Building2 size={36} /> : <HardHat size={36} />}
        <h2>{staff ? appearance.staff_headline : appearance.customer_headline}</h2>
      </div>
      <p className="sign-in-footer">{appearance.brand_name}</p>
    </aside>
    <div className="sign-in-content"><div className="sign-in-card">
      <div className="mobile-brand"><Brand /></div>
      {appearance.foreground_image && <div className="sign-in-foreground">
        <AppearanceImage src={appearance.foreground_image} alt={appearance.foreground_alt} />
      </div>}
      <p className="eyebrow">{staff ? "Staff workspace" : "Customer portal"}</p>
      <h1>{staff ? "Staff sign-in" : "Customer sign-in"}</h1>
      <SignInForm area={area} />
      <p className="sign-in-switch">{staff ? "Here for your project?" : "Part of the Smart Choice team?"} <Link href={staff ? "/sign-in" : "/admin/sign-in"}>{staff ? "Customer sign-in" : "Staff sign-in"}</Link></p>
    </div></div>
  </main>;
}
