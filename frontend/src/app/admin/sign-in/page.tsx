import { SignInPage } from "@/components/sign-in-page";
export const metadata = { title: "Staff sign-in" };
export default async function Page({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const { reset } = await searchParams;
  return <SignInPage area="staff" notice={reset === "1" ? "Password changed. Sign in with your new password." : undefined} />;
}
