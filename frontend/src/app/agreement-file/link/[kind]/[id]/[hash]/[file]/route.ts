import { fileUnavailable, proxyFile } from "@/lib/file-proxy";
import { recordId } from "@/lib/purchasing";

/** An attachment on the page behind an emailed link. The hash in the link is the only key. */
export async function GET(_: Request, { params }: { params: Promise<{ kind: string; id: string; hash: string; file: string }> }) {
  const { kind, id, hash, file } = await params;
  const record = recordId(id), item = recordId(file);
  return ["contract", "proposal"].includes(kind) && record !== null && item !== null && /^[A-Za-z0-9]{8,64}$/.test(hash) ? proxyFile(`/public/agreements/${kind}/${record}/${hash}/files/${item}`, false) : fileUnavailable();
}
