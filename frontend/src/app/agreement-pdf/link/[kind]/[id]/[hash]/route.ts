import { pdfUnavailable, proxyPdf } from "@/lib/pdf-proxy";

/** PDF for the sign-in free contract or proposal link in customer emails. The hash in the link is the only key. */
export async function GET(_: Request, { params }: { params: Promise<{ kind: string; id: string; hash: string }> }) {
  const { kind, id, hash } = await params;
  if (!["contract", "proposal"].includes(kind) || !/^\d{1,15}$/.test(id) || !/^[A-Za-z0-9]{8,64}$/.test(hash)) return pdfUnavailable();
  return proxyPdf(`/public/agreements/${kind}/${id}/${hash}/pdf`);
}
