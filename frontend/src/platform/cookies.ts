import "server-only";
import { revalidatePath } from "./cache";

type Options = { path?: string; maxAge?: number; sameSite?: "lax" | "strict"; secure?: boolean };

const read = (name: string) => {
  for (const part of document.cookie.split("; ")) {
    const at = part.indexOf("=");
    if (part.slice(0, at) !== name) continue;
    try { return { name, value: decodeURIComponent(part.slice(at + 1)) }; } catch { return undefined; }
  }
};

const write = (name: string, value: string, { path = "/", maxAge, sameSite = "lax", secure = location.protocol === "https:" }: Options) => {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=${path}${maxAge === undefined ? "" : `; max-age=${maxAge}`}; samesite=${sameSite}${secure ? "; secure" : ""}`;
};

const jar = {
  get: read,
  has: (name: string) => read(name) !== undefined,
  set: (name: string, value: string, options: Options = {}) => { write(name, value, options); revalidatePath("/"); },
  delete: (name: string) => { write(name, "", { maxAge: 0 }); revalidatePath("/"); },
};

/** The cookies this page may read: how a list is sorted, the colors. The one that signs people in is not among them; only Laravel reads that. */
export const cookies = async () => jar;
