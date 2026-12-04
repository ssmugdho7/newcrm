import { requireUser } from "@/lib/api";

export default async function SupportLayout({ children }: { children: React.ReactNode }) {
  await requireUser("customer");
  return children;
}
