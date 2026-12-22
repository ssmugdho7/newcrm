import { ProfileForms } from "@/components/account/profile-forms";
import { PersonalDetailsForm } from "@/components/account/personal-details-form";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { activeTime } from "@/lib/team";
import type { PersonalDetails } from "@/lib/personal-details";

export const generateMetadata = translatedTitle("Your profile");

export default async function ProfilePage() {
  const t = await getT();
  const user = await requireUser("staff");
  const [{ data: details }, { data: active }] = await Promise.all([
    crmApi<{ data: PersonalDetails | null }>("/profile/personal-details"),
    crmApi<{ data: { today: number; week: number; month: number } }>("/profile/staff-activity"),
  ]);
  return <>
    <div className="page-heading"><div><h1>{t("Your profile")}</h1><p>{t("Update your name, language, email alerts, password, two-step sign-in and personal details.")}</p></div></div>
    <ProfileForms area="staff" name={user.name} email={user.email} role={user.role} emailNotifications={user.email_notifications ?? true} twoFactor={user.two_factor_enabled ?? false} locale={user.locale === "es" ? "es" : "en"} />
    <PersonalDetailsForm member={null} details={details} own />
    <p className="field-hint">{t("Your active time in the CRM: {time} today, {time2} this week, {time3} this month. The CRM counts time while you are using it, and team managers can see these totals.", { time: activeTime(active.today), time2: activeTime(active.week), time3: activeTime(active.month) })}</p>
  </>;
}
