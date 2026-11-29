import { CHURCH } from "@/lib/church";

/** Mirrors the printed calendar: gold English panel beside a purple Yoruba panel,
 *  each with a red label tab on top. */
export default function GoldenVerses() {
  const { english, yoruba } = CHURCH.goldenVerses;

  const Panel = ({ v, gold }: { v: typeof english; gold?: boolean }) => (
    <div
      className={`relative rounded-md px-5 pb-6 pt-10 text-center shadow-sm ${
        gold
          ? "bg-gradient-to-br from-[#F7C948] via-gold to-[#E8A317] text-navy"
          : "bg-gradient-to-br from-[#3B2A8C] via-[#2B1F6E] to-[#1E1650] text-white"
      }`}
    >
      <span className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-md
                       bg-ember px-5 py-1.5 font-display text-base font-extrabold uppercase tracking-wide text-white
                       shadow md:text-lg">
        {v.label}
      </span>
      <p className="font-display text-base font-extrabold uppercase leading-snug md:text-lg">{v.text}</p>
      <p className="mt-2 font-display text-sm font-extrabold uppercase md:text-base">{v.ref}</p>
    </div>
  );

  return (
    <section aria-label="Golden verses" className="bg-white py-14">
      <div className="mx-auto grid max-w-5xl gap-10 px-4 md:grid-cols-2 md:gap-4">
        <Panel v={english} gold />
        <Panel v={yoruba} />
      </div>
    </section>
  );
}
