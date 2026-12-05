import { KbHomePage } from "@/components/knowledge-base/pages";

export const metadata = { title: "Help" };

export default function HelpHome({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  return <KbHomePage base="/portal/help" searchParams={searchParams} />;
}
