import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { MediaLibrary } from "@/components/media/media-library";
import { ApiError, crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { MediaListing } from "@/lib/media";

export const generateMetadata = translatedTitle("Media");

/** The staff media library (legacy Media). Folders say who can see them; files in public folders get a sign-in free link. */
export default async function MediaPage({ searchParams }: { searchParams: Promise<{ folder?: string; q?: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const params = await searchParams;
  const folder = /^\d{1,15}$/.test(params.folder ?? "") ? params.folder : undefined;
  const query = (params.q ?? "").trim().slice(0, 100);
  const search = new URLSearchParams();
  if (query) search.set("q", query);
  else if (folder) search.set("folder", folder);
  const listing = await crmApi<MediaListing>(`/media${search.size ? `?${search}` : ""}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const { trail } = listing.data;
  return <div className="delivery-stack">
    <div className="page-heading">
      <div>
        <nav aria-label={t("Folders")} className="media-trail">
          <ol>
            <li>{trail.length || query ? <Link href="/admin/media">{t("Media")}</Link> : <span aria-current="page">{t("Media")}</span>}</li>
            {trail.map((part, index) => <li key={part.id}>{index === trail.length - 1 ? <span aria-current="page">{part.name}</span> : <Link href={`/admin/media?folder=${part.id}`}>{part.name}</Link>}</li>)}
            {query && <li><span aria-current="page">{t("Search")}</span></li>}
          </ol>
        </nav>
        <h1>{query ? t("Files named like “{query}”", { query }) : listing.data.folder?.name ?? t("Media")}</h1>
        {!listing.data.folder && !query && <p>{t("Logos, product sheets, photos and documents the team uses again and again. Files outside a folder are yours alone.")}</p>}
      </div>
    </div>
    <MediaLibrary key={`${folder ?? "top"}-${query}`} listing={listing} query={query} />
  </div>;
}
