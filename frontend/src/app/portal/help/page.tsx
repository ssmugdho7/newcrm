import { KbHomePage } from "@/components/knowledge-base/pages";
import { BookGrid, portalPaths } from "@/components/training/views";
import { crmApi, early, getT, translatedTitle } from "@/lib/api";
import type { TrainingIndex } from "@/lib/training";

export const generateMetadata = translatedTitle("Help");

export default async function HelpHome({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  // Guides are a bonus on this page: if they can't load, the help articles still show.
  early("/training", (await searchParams).q ? null : "/public/knowledge-base");
  const t = await getT();
  const guides = await crmApi<TrainingIndex>("/training").then((index) => index.data).catch(() => []);
  return <>
    <KbHomePage base="/portal/help" searchParams={searchParams} />
    {guides.length > 0 && <section aria-labelledby="guides-title" className="training-guides">
      <h2 className="kb-section-title" id="guides-title">{t("Guides for your project")}</h2>
      <BookGrid books={guides} paths={portalPaths} empty="" />
    </section>}
  </>;
}
