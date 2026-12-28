import Link from "@/platform/link";
import { ArrowRight, CalendarCheck2, FileCheck2, FolderKanban, Headphones, LockKeyhole, Sparkles, UsersRound, type LucideIcon } from "lucide-react";
import { Brand } from "./brand";
import { SignInForm } from "./sign-in-form";
import { googleClientId } from "@/lib/google-auth";
import { customerSignup } from "@/lib/customer-signup";
import { ThemeToggle } from "./shell/theme-toggle";
import { AppearanceImage } from "@/components/appearance/appearance-image";
import { getAppearance } from "@/lib/appearance-server";
import { currentTheme } from "@/lib/theme-server";
import type { ReactNode } from "react";
import type { Area } from "@/lib/crm";

const copy: Record<Area, { badge: string; title: string; lede: string; points: [LucideIcon, string][]; switchLabel: string; switchTitle: string; switchHref: string }> = {
  staff: {
    badge: "Staff workspace",
    title: "Welcome back",
    lede: "Sign in to manage leads, projects and customers.",
    points: [[UsersRound, "Every lead and customer in one place"], [FolderKanban, "Projects, tasks and milestones on track"], [Headphones, "Support and sales without switching tools"]],
    switchLabel: "Here for your project?", switchTitle: "Customer sign-in", switchHref: "/sign-in",
  },
  customer: {
    badge: "Customer portal",
    title: "Sign in to your portal",
    lede: "Follow your project, documents and support requests.",
    points: [[CalendarCheck2, "See milestones as your project moves"], [FileCheck2, "Estimates, invoices and files in one place"], [Headphones, "Reach our team whenever you need help"]],
    switchLabel: "Part of the Smart Choice team?", switchTitle: "Staff sign-in", switchHref: "/admin/sign-in",
  },
};

/** "Powered by SmartChoice" under the form, set in Appearance. No name hides it; only an https address becomes a link. */
function PoweredBy({ name, url }: { name: string; url: string }) {
  const label = name.trim();
  if (!label) return null;
  const href = /^https:\/\/[^\s"<>]+$/.test(url.trim()) ? url.trim() : null;
  return <p className="sign-in-powered">Powered by {href ? <a href={href} target="_blank" rel="noopener noreferrer">{label}<span className="visually-hidden"> (opens in a new tab)</span></a> : <strong>{label}</strong>}</p>;
}

export async function AuthShell({ area, title, lede, children, footer }: { area: Area; title: string; lede: string; children: ReactNode; footer?: ReactNode }) {
  const [appearance, theme] = await Promise.all([getAppearance(), currentTheme()]);
  const text = copy[area];
  const headline = area === "staff" ? appearance.staff_headline : appearance.customer_headline;
  return <main className="sign-in-page" id="main-content">
    <aside className={`sign-in-aside${appearance.background_image ? " has-appearance-image" : ""}`}>
      <div className="aurora" aria-hidden="true"><span /><span /><span /></div>
      <div className="sign-in-grid" aria-hidden="true" />
      <Brand />
      <div className="sign-in-story">
        <p className="sign-in-badge"><Sparkles size={15} /> {text.badge}</p>
        <h2>{headline}</h2>
        <ul className="sign-in-points">
          {text.points.map(([Icon, point]) => <li key={point}><Icon aria-hidden="true" />{point}</li>)}
        </ul>
      </div>
      <p className="sign-in-footer"><span>© {new Date().getFullYear()} {appearance.brand_name}</span>{appearance.brand_tagline.trim() && <span>{appearance.brand_tagline}</span>}</p>
    </aside>
    <div className="sign-in-content">
      <div className="sign-in-tools"><ThemeToggle initial={theme} /></div>
      <div className="sign-in-card">
        <div className="mobile-brand"><Brand /></div>
        {appearance.foreground_image && <div className="sign-in-foreground">
          <AppearanceImage src={appearance.foreground_image} alt={appearance.foreground_alt} />
        </div>}
        <p className="eyebrow">{text.badge}</p>
        <h1>{title}</h1>
        <p className="sign-in-lede">{lede}</p>
        {children}
        {footer}
        <p className="sign-in-secure"><LockKeyhole size={13} aria-hidden="true" /> Encrypted connection. Sessions end after 8 hours unless you choose to stay signed in.</p>
        <PoweredBy name={appearance.powered_by} url={appearance.powered_by_url} />
      </div>
    </div>
  </main>;
}

export async function SignInPage({ area, notice, googleError, twoStep }: { area: Area; notice?: string; googleError?: string; twoStep?: boolean }) {
  const text = copy[area];
  return <AuthShell area={area} title={text.title} lede={text.lede} footer={<>
    <p className="sign-in-divider">or</p>
    {/* A plain link: the staff side has its own browser rules (microphone, phone), and they only start with a full page load. */}
    <a className="sign-in-switch" href={text.switchHref}>
      <span>{text.switchLabel}<strong>{text.switchTitle}</strong></span>
      <ArrowRight size={18} aria-hidden="true" />
    </a>
  </>}>
    {notice && <p className="notice success" role="status">{notice}</p>}
    {googleError && <p className="notice error" role="alert">{googleError === "no-account"
      ? `No ${area === "staff" ? "staff" : "customer"} account uses that Google address. Sign in with your email and password, or use the Google account with the same email.`
      : "Google sign-in didn't finish. Try again, or sign in with your email and password."}</p>}
    <SignInForm area={area} google={Boolean(await googleClientId())} twoStep={twoStep} />
    {area === "customer" && (await customerSignup()).enabled && <p className="sign-in-register">New here? <Link href="/register">Create an account</Link></p>}
  </AuthShell>;
}
