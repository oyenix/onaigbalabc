import { isVideoFile, videoEmbedUrl } from "@/lib/api";

/** Plays an uploaded video file with <video>, or embeds a YouTube/other link in an iframe. */
export default function VideoPlayer({ url, title, poster, className = "w-full h-full" }: {
  url: string; title: string; poster?: string | null; className?: string;
}) {
  if (isVideoFile(url)) {
    return <video src={url} controls preload="metadata" poster={poster ?? undefined} className={`${className} bg-black`} />;
  }
  return (
    <iframe src={videoEmbedUrl(url) ?? url} title={title} className={className} loading="lazy" allowFullScreen
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin" />
  );
}