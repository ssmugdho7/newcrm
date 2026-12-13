import { ProfileForms } from "@/components/account/profile-forms";
import { PersonalDetailsForm } from "@/components/account/personal-details-form";
import { crmApi, requireUser } from "@/lib/api";
import type { PersonalDetails } from "@/lib/personal-details";

export const metadata = { title: "Your profile" };

export default async function ProfilePage() {
  const user = await requireUser("staff");
  const { data: details } = await crmApi<{ data: PersonalDetails | null }>("/profile/personal-details");
  return <>
    <div className="page-heading"><div><h1>Your profile</h1><p>Update your name, email alerts, password, two-step sign-in and personal details.</p></div></div>
    <ProfileForms area="staff" name={user.name} email={user.email} role={user.role} emailNotifications={user.email_notifications ?? true} twoFactor={user.two_factor_enabled ?? false} />
    <PersonalDetailsForm member={null} details={details} own />
  </>;
}
