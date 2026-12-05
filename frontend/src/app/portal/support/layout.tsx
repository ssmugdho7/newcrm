import { requirePortal } from "@/lib/api";

export default async function SupportLayout({ children }: { children: React.ReactNode }) {
  await requirePortal("support");
  return children;
}
