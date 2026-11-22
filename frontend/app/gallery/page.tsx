import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import PageHeader from "@/components/PageHeader";
import Link from "next/link";
import { api } from "@/lib/api";
import type { SiteSettings } from "@/lib/types";

export const revalidate = 600;

export default async function GalleryPage({
  searchParams,
}: { searchParams: { year?: string; view?: string } }) {
  const year = searchParams.year ? Number(searchParams.year) : undefined;
  const showAll = searchParams.view === "photos";   // every photo, not grouped by album

  const [s, allAlbums, photos] = await Promise.all([
    api.settings().catch((): SiteSettings => ({ church_name: "Ona-Igbala Baptist Church" })),
    api.gallery().catch(() => []),
    showAll ? api.galleryPhotos(200).catch(() => []) : Promise.resolve([]),
  ]);

  const albums = year
    ? allAlbums.filter((a) => a.album_date && new Date(a.album_date).getFullYear() === year)
    : allAlbums;

  const years = Array.from(new Set(
    allAlbums.map((a) => a.album_date ? new Date(a.album_date).getFullYear() : null).filter(Boolean)
  )).sort((a, b) => (b as number) - (a as number));

  return (
    <>
      <SiteHeader name={s.church_name} />
      <main className="bg-mist min-h-screen">
        <PageHeader title="Church Gallery" max="max-w-5xl" />
        <div className="mx-auto max-w-5xl px-4 py-8">
          <div className="flex gap-2 flex-wrap mb-8">
            <Link href="/gallery?view=photos"
              className={`rounded-full px-4 py-1.5 text-sm font-medium border ${showAll ? "bg-navy text-white border-navy" : "bg-white border-rule text-steel hover:border-navy"}`}>
              All photos
            </Link>
            <Link href="/gallery"
              className={`rounded-full px-4 py-1.5 text-sm font-medium border ${!year && !showAll ? "bg-navy text-white border-navy" : "bg-white border-rule text-steel hover:border-navy"}`}>
              All albums
            </Link>
            {years.map((y) => (
              <Link key={y} href={`/gallery?year=${y}`}
                className={`rounded-full px-4 py-1.5 text-sm font-medium border ${year === y ? "bg-navy text-white border-navy" : "bg-white border-rule text-steel hover:border-navy"}`}>
                {y}
              </Link>
            ))}
          </div>
          {showAll && (
            <>
              {photos.length === 0 && <p className="text-center py-12 text-gray-400">No photos yet.</p>}
              <div className="columns-2 md:columns-3 gap-3 space-y-3">
                {photos.map((p) => (
                  <Link key={p.id} href={`/gallery/${p.album_id}`} className="block break-inside-avoid group">
                    <img src={p.file_path} alt={p.caption ?? p.album_title} loading="lazy" className="w-full rounded" />
                    <p className="text-xs text-gray-500 mt-1 px-1 group-hover:underline">{p.caption ?? p.album_title}</p>
                  </Link>
                ))}
              </div>
            </>
          )}
          {!showAll && albums.length === 0 && <p className="text-center py-12 text-gray-400">No albums yet.</p>}
          {!showAll && <div className="grid gap-6 sm:grid-cols-2 md:grid-cols-3">
            {albums.map((a) => (
              <Link key={a.id} href={`/gallery/${a.id}`}
                className="bg-white rounded-lg border border-rule overflow-hidden hover:shadow-md transition-shadow group">
                <div className="aspect-video bg-steel overflow-hidden">
                  {a.cover_image_path ? (
                    <img src={a.cover_image_path} alt={a.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  ) : (
                    <div className="w-full h-full grid place-items-center text-white/30 text-4xl">📷</div>
                  )}
                </div>
                <div className="p-4">
                  <h2 className="font-semibold text-ink line-clamp-1">{a.title}</h2>
                  {a.description && <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">{a.description}</p>}
                  {a.album_date && (
                    <p className="text-xs text-gray-500 mt-1">
                      {new Date(a.album_date).toLocaleDateString("en-NG", { day:"numeric", month:"long", year:"numeric" })}
                    </p>
                  )}
                  <p className="text-xs text-steel mt-1">{a.media_count} photo{a.media_count !== 1 ? "s" : ""}</p>
                </div>
              </Link>
            ))}
          </div>}
        </div>
      </main>
      <SiteFooter s={s} />
    </>
  );
}