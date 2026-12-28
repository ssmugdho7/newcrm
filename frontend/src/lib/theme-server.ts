import "server-only";
import { cookies } from "@/platform/cookies";
import { parseTheme, sidebarCookie, themeCookie } from "./theme";

export async function currentTheme() {
  return parseTheme((await cookies()).get(themeCookie)?.value);
}

export async function sidebarCollapsed() {
  return (await cookies()).get(sidebarCookie)?.value === "1";
}
