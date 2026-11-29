import { isVideoFile, videoEmbedUrl } from "@/lib/api";
import FacebookEmbed from "./FacebookEmbed";

/** Plays an uploaded video file with <video>, or embeds a YouTube/Vimeo/Facebook/Drive link
 *  in an iframe. Links from other sites can't be embedded, so they get a "Watch video" button.
 *  Always fills its parent (the card sets the 16:9 shape); fullscreen enlarges it. */
export default function VideoPlayer({ url, title, poster, className = "w-full h-full" }: {
  url: string; title: string; poster?: string | null; className?: string;
}) {
  if (isVideoFile(url)) {
    return <video src={url} controls preload="metadata" poster={poster ?? undefined}
                  className={`${className} bg-black object-contain`} />;
  }

  const embed = videoEmbedUrl(url);
  if (!embed || embed === url.trim()) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer"
         className={`${className} flex flex-col items-center justify-center gap-3 bg-black text-white bg-cover bg-center`}
         style={poster ? { backgroundImage: `linear-gradient(rgba(0,0,0,.55),rgba(0,0,0,.55)), url(${poster})` } : undefined}>
        <span className="grid place-items-center w-16 h-16 rounded-full bg-white/20 text-3xl">▶</span>
        <span className="text-sm font-medium underline">Watch video</span>
      </a>
    );
  }

  if (embed.includes("facebook.com/plugins/video.php")) {
    return <FacebookEmbed src={embed} title={title} className={className} />;
  }

  return (
    <iframe src={embed} title={title} className={`${className} block border-0`} loading="lazy" allowFullScreen
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      referrerPolicy="strict-origin-when-cross-origin" />
  );
}
