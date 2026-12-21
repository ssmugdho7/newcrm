import { ProfileForms } from "@/components/account/profile-forms";
import { PersonalDetailsForm } from "@/components/account/personal-details-form";
import { crmApi, requireUser } from "@/lib/api";
import { activeTime } from "@/lib/team";
import type { PersonalDetails } from "@/lib/personal-details";

export const metadata = { title: "Your profile" };

export default async function ProfilePage() {
  const user = await requireUser("staff");
  const [{ data: details }, { data: active }] = await Promise.all([
    crmApi<{ data: PersonalDetails | null }>("/profile/personal-details"),
    crmApi<{ data: { today: number; week: number; month: number } }>("/profile/staff-activity"),
  ]);
  return <>
    <div className="page-heading"><div><h1>Your profile</h1><p>Update your name, email alerts, password, two-step sign-in and personal details.</p></div></div>
    <ProfileForms area="staff" name={user.name} email={user.email} role={user.role} emailNotifications={user.email_notifications ?? true} twoFactor={user.two_factor_enabled ?? false} />
    <PersonalDetailsForm member={null} details={details} own />
    <p className="field-hint">Your active time in the CRM: {activeTime(active.today)} today, {activeTime(active.week)} this week, {activeTime(active.month)} this month. The CRM counts time while you are using it, and team managers can see these totals.</p>
  </>;
}
