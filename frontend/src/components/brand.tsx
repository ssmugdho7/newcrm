import { Check } from "lucide-react";
import { getAppearance } from "@/lib/appearance-server";

export async function Brand() {
  const { brand_name } = await getAppearance();
  return <div className="brand">
    <span className="brand-mark" aria-hidden="true"><Check size={22} strokeWidth={3} /></span>
    <span><strong>{brand_name}</strong><small>Contractors USA</small></span>
  </div>;
}
