import { ProfileForms } from "@/components/account/profile-forms";
import { requireUser } from "@/lib/api";

export const metadata = { title: "Your profile" };

export default async function ProfilePage() {
  const user = await requireUser("staff");
  return <>
    <div className="page-heading"><div><h1>Your profile</h1><p>Update your name, email alerts, password and two-step sign-in.</p></div></div>
    <ProfileForms area="staff" name={user.name} email={user.email} role={user.role} emailNotifications={user.email_notifications ?? true} twoFactor={user.two_factor_enabled ?? false} />
  </>;
}
