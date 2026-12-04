import { AuthShell } from "@/components/sign-in-page";
import { ForgotPasswordForm } from "@/components/account/password-forms";
export const metadata = { title: "Reset your password" };
export default function Page() {
  return <AuthShell area="customer" title="Forgot your password?" lede="Enter the email you sign in with and we'll send you a link to choose a new one.">
    <ForgotPasswordForm area="customer" />
  </AuthShell>;
}
