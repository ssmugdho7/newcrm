import "server-only";
import { cache } from "@/platform/cache";
import { crmApi } from "./api";
import { defaultUploadTypes, type UploadTypes } from "./upload-types";

const typePattern = /^[a-z0-9]{2,5}$/;

export const getUploadTypes = cache(async (): Promise<UploadTypes> => {
  try {
    const { data } = await crmApi<{ data: UploadTypes }>("/settings/upload-types");
    const types = Array.isArray(data.types) ? data.types.filter((type) => typeof type === "string" && typePattern.test(type)) : [];
    return {
      types: types.length ? types : defaultUploadTypes.types,
      max_kb: Number.isInteger(data.max_kb) ? data.max_kb : defaultUploadTypes.max_kb,
      ...(Array.isArray(data.catalogue) ? { catalogue: data.catalogue } : {}),
    };
  } catch {
    return defaultUploadTypes;
  }
});
