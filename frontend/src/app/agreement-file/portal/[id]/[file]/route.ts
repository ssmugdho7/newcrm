import { fileUnavailable, proxyFile } from "@/lib/file-proxy";
import { recordId } from "@/lib/purchasing";

/** An attachment of a contract or proposal, for the signed-in customer reading it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const route = await params;
  const record = recordId(route.id), id = recordId(route.file);
  return record !== null && id !== null ? proxyFile(`/portal/agreements/${record}/files/${id}`, true) : fileUnavailable();
}
