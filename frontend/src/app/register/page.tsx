import Link from "@/platform/link";
import { ArrowRight } from "lucide-react";
import { AuthShell } from "@/components/sign-in-page";
import { SignupForm } from "@/components/signup-form";
import { customerSignup } from "@/lib/customer-signup";

export const metadata = { title: "Create your account" };

export default async function Page() {
  const signup = await customerSignup();
  if (!signup.enabled) {
    return <AuthShell area="customer" title="Online sign-up is closed" lede="Contact us and we'll create your portal account, or sign in if you already have one.">
      <Link className="sign-in-switch" href="/sign-in"><span>Already have an account?<strong>Customer sign-in</strong></span><ArrowRight size={18} aria-hidden="true" /></Link>
    </AuthShell>;
  }
  return <AuthShell area="customer" title="Create your account" lede="Follow your projects, documents and support requests in one place." footer={<>
    <p className="sign-in-divider">or</p>
    <Link className="sign-in-switch" href="/sign-in"><span>Already have an account?<strong>Customer sign-in</strong></span><ArrowRight size={18} aria-hidden="true" /></Link>
  </>}>
    {signup.intro && <p className="notice">{signup.intro}</p>}
    <SignupForm />
  </AuthShell>;
}
