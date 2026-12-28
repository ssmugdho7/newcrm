/** Which part of the CRM a page belongs to: "customers", "sales", "portal". Its pages are one file, so going around in it asks for nothing new. */
export function sectionOf(id: string): string | null {
  const parts = /\/src\/app\/(.+)\/(?:page|layout)\.tsx/.exec(id)?.[1].split("/");
  if (!parts) return null;
  const [top, second, third] = parts;
  if (top === "admin" && second === "(workspace)") return third && !third.startsWith("(") ? `admin-${third}` : "admin";
  if (/^(sign-in|register|forgot-password|reset-password)$/.test(top === "admin" ? second : top)) return "sign-in";
  return top;
}
