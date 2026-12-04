import "server-only";
import { cache } from "react";
import { crmApi } from "./api";
import { appearanceColorFields, appearanceColorPattern, appearanceDefaults, appearanceIdPattern, type Appearance } from "./appearance";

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

  return { ...fields, background_image: mediaPath(data.background_image), foreground_image: mediaPath(data.foreground_image) };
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
