import { ProfileForms } from "@/components/account/profile-forms";
import { requireUser } from "@/lib/api";

export const metadata = { title: "Your profile" };

export default async function ProfilePage() {
  const user = await requireUser("customer");
  return <>
    <div className="page-heading"><div><h1>Your profile</h1><p>Update your name, email alerts and password.</p></div></div>
    <ProfileForms area="customer" name={user.name} email={user.email} role={user.role} emailNotifications={user.email_notifications ?? true} />
  </>;
}
