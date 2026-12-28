import Link from "@/platform/link";
import { AuthShell } from "@/components/sign-in-page";
import { ResetPasswordForm } from "@/components/account/password-forms";
export const metadata = { title: "Choose a new password" };
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string; email?: string }> }) {
  const { token, email } = await searchParams;
  const valid = typeof token === "string" && /^[A-Za-z0-9]{20,128}$/.test(token) && typeof email === "string" && email.length <= 254 && email.includes("@");
  return <AuthShell area="customer" title="Choose a new password" lede={valid ? "Pick a strong password you don't use anywhere else." : "This reset link is incomplete."}>
    {valid ? <ResetPasswordForm area="customer" token={token} email={email} />
      : <p className="notice error" role="alert">Open the link from your email again, or <Link href="/forgot-password">request a new one</Link>.</p>}
  </AuthShell>;
}
