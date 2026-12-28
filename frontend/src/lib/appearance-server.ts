import "server-only";
import { cache } from "@/platform/cache";
import { crmApi } from "./api";
import { appearanceColorFields, appearanceColorPattern, appearanceDefaults, appearanceIdPattern, appearanceSlots, type Appearance } from "./appearance";

function mediaPath(value: unknown) {
  return typeof value === "string" && appearanceIdPattern.test(value) ? `/appearance-media/${value}` : null;
}

function fromApi(data: Partial<Appearance>): Appearance {
  const fields = { ...appearanceDefaults };
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    const value = data[key];
    if (typeof value === "string") fields[key] = value;
  }
  for (const [key] of appearanceColorFields) {
    if (!appearanceColorPattern.test(fields[key])) fields[key] = appearanceDefaults[key];
  }

  const images = Object.fromEntries(appearanceSlots.map((slot) => [`${slot}_image`, mediaPath(data[`${slot}_image`])])) as Pick<Appearance, `${(typeof appearanceSlots)[number]}_image`>;
  return { ...fields, ...images };
}

export const getAppearance = cache(async (): Promise<Appearance> => {
  try {
    const result = await crmApi<{ data: Appearance }>("/public/appearance", { authenticated: false });
    return fromApi(result.data);
  } catch {
    return fromApi({});
  }
});

export async function getEditableAppearance(): Promise<Appearance> {
  const result = await crmApi<{ data: Appearance }>("/appearance");
  return fromApi(result.data);
}
