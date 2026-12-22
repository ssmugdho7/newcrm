import { AppearanceEditor } from "@/components/appearance/appearance-editor";
import { getEditableAppearance } from "@/lib/appearance-server";
import { getT, requireAdmin, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Appearance");

export default async function AppearancePage() {
  const t = await getT();
  await requireAdmin();
  const appearance = await getEditableAppearance();

  return <>
    <header className="page-heading">
      <div>
        <p className="eyebrow">{t("Administration")}</p>
        <h1>{t("Appearance")}</h1>
        <p>{t("Update the CRM theme, brand text, and sign-in images.")}</p>
      </div>
    </header>
    <AppearanceEditor appearance={appearance} />
  </>;
}
