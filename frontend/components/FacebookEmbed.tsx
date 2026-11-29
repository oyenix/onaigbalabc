"use client";
import { useEffect, useRef, useState } from "react";

/** Facebook's video player draws at a fixed pixel size, so we measure the card
 *  and pass its exact width/height. Re-measures when the card resizes. */
export default function FacebookEmbed({ src, title, className = "w-full h-full" }: {
  src: string; title: string; className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const w = Math.round(el.clientWidth), h = Math.round(el.clientHeight);
      if (w > 0 && h > 0) setSize(s => (s && s.w === w && s.h === h ? s : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={box} className={`${className} bg-black`}>
      {size && (
        <iframe
          key={`${size.w}x${size.h}`}
          src={`${src}&width=${size.w}&height=${size.h}`}
          width={size.w} height={size.h} title={title}
          className="block w-full h-full border-0" loading="lazy" allowFullScreen
          allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
        />
      )}
    </div>
  );
}
