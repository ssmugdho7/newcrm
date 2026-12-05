import { SignInPage } from "@/components/sign-in-page";
export const metadata = { title: "Customer sign-in" };
export default async function Page({ searchParams }: { searchParams: Promise<{ reset?: string; google?: string; two_step?: string }> }) {
  const { reset, google, two_step: twoStep } = await searchParams;
  return <SignInPage area="customer" notice={reset === "1" ? "Password changed. Sign in with your new password." : undefined} googleError={google} twoStep={twoStep === "1"} />;
}
