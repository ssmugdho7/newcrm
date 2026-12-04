import { AppearanceEditor } from "@/components/appearance/appearance-editor";
import { getEditableAppearance } from "@/lib/appearance-server";
import { requireAdmin } from "@/lib/api";

export const metadata = { title: "Appearance" };

export default async function AppearancePage() {
  await requireAdmin();
  const appearance = await getEditableAppearance();

  return <>
    <header className="page-heading">
      <div>
        <p className="eyebrow">Administration</p>
        <h1>Appearance</h1>
        <p>Update the CRM theme, brand text, and sign-in images.</p>
      </div>
    </header>
    <AppearanceEditor appearance={appearance} />
  </>;
}
