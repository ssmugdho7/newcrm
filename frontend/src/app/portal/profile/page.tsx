import { ProfileForms } from "@/components/account/profile-forms";
import { getT, requireUser, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Your profile");

export default async function ProfilePage() {
  const user = await requireUser("customer");
  const t = await getT();
  return <>
    <div className="page-heading"><div><h1>{t("Your profile")}</h1><p>{t("Update your name, language, email alerts and password.")}</p></div></div>
    <ProfileForms area="customer" name={user.name} email={user.email} role={user.role} emailNotifications={user.email_notifications ?? true} locale={user.locale === "es" ? "es" : "en"} />
  </>;
}
