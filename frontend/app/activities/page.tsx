"use client";

import { useState } from "react";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import PageHeader from "@/components/PageHeader";

// ── Static programme data ────────────────────────────────────

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

type WeeklyItem = { time: string; title: string; yoruba?: string; group?: string };
type WeeklyDay = { day: typeof DAYS[number]; items: WeeklyItem[] };

const WEEKLY_PROGRAMME: WeeklyDay[] = [
  {
    day: "Sunday",
    items: [
      { time: "9:00 AM",  title: "Sunday School",     yoruba: "Ile Eko Ojo Isinmi" },
      { time: "10:05 AM", title: "Morning Service",    yoruba: "Isin Owuro" },
      { time: "5:00 PM",  title: "House Fellowship",   yoruba: "Ipade ni Zone" },
    ],
  },
  {
    day: "Monday",
    items: [
      { time: "5:00 PM", title: "Glorious Youth Fellowship", yoruba: "Ipade Egbe Odo To L'ogo" },
    ],
  },
  {
    day: "Tuesday",
    items: [
      { time: "5:00 PM", title: "Drama Unit",                  yoruba: "Egbe Osere" },
      { time: "5:30 PM", title: "Women's Choir",               yoruba: "Egbe Akorin Obinrin Onihinrere" },
    ],
  },
  {
    day: "Wednesday",
    items: [
      { time: "5:00 PM", title: "Mid-week Bible Study & Prayer", yoruba: "Isin Aarin Ose" },
    ],
  },
  {
    day: "Thursday",
    items: [
      { time: "5:00 PM", title: "WMU",            yoruba: "Egbe Obinrin Onihinrere" },
      { time: "5:00 PM", title: "Girls Auxiliary", yoruba: "Egbe Wundia" },
      { time: "5:00 PM", title: "Sunbeam",         yoruba: "Egbe Irawo" },
      { time: "5:00 PM", title: "Lydia Circle",    yoruba: "Egbe Lydia" },
    ],
  },
  {
    day: "Friday",
    items: [
      { time: "5:00 PM", title: "R.A.",             yoruba: "Egbe Iko Oba Orun" },
      { time: "5:30 PM", title: "Men's Fellowship", yoruba: "Egbe Okunrin Onihinrere" },
      { time: "5:30 PM", title: "Choir",            yoruba: "Egbe Akorin Odo" },
    ],
  },
  {
    day: "Saturday",
    items: [
      { time: "4:00 PM", title: "Baptist Students' Fellowship", yoruba: "Egbe Akeeko" },
      { time: "5:00 PM", title: "Sunday School Preparation",    yoruba: "Ipalemo Ile-Eko Isinmi" },
      { time: "5:00 PM", title: "Children's Choir",             yoruba: "Egbe Akorin Omode" },
      { time: "5:30 PM", title: "Choir",                        yoruba: "Egbe Akorin Odo" },
    ],
  },
];

type MonthlyItem = { when: string; title: string; yoruba?: string };

const MONTHLY_PROGRAMME: MonthlyItem[] = [
  {
    when: "1st Sunday (after morning service)",
    title: "Special Glorious Youth Meeting",
    yoruba: "Ipade Odo To L'ogo",
  },
  {
    when: "1st Tuesday",
    title: "Ruth Fellowship",
    yoruba: "Ipade Egbe Ruth",
  },
  {
    when: "2nd Friday (Evening)",
    title: "Prayer Vigil / Overcomers' Night",
    yoruba: "Ale Asegun",
  },
  {
    when: "2nd Saturday",
    title: "Deacons' Fellowship",
    yoruba: "Ipejopo Awon Diakoni",
  },
  {
    when: "3rd Saturday",
    title: "Church Board (EC) Meeting",
    yoruba: "Ipade Igbimo Ijo",
  },
  {
    when: "Last Sunday (Evening)",
    title: "Celebration Service",
    yoruba: "Isin Asepo fun Ajoyo",
  },
];

type YearlyItem = { period: string; title: string; yoruba?: string; note?: string };

const YEARLY_PROGRAMME: YearlyItem[] = [
  {
    period: "January",
    title: "New Year Thanksgiving Service",
    yoruba: "Isin Ire fun Odun Tuntun",
  },
  {
    period: "March / April",
    title: "Easter / Resurrection Sunday Service",
    yoruba: "Isin Ajinde Kristi",
  },
  {
    period: "Twice yearly",
    title: "Family Enrichment Programme",
    yoruba: "Imudarasi Igbeyawo",
    note: "Dates announced via church bulletin",
  },
  {
    period: "August",
    title: "Annual Church Convention / Congress",
    yoruba: "Apero Ijo Odun",
  },
  {
    period: "October / November",
    title: "Harvest & Thanksgiving",
    yoruba: "Odun Ikore ati Ọpẹ",
  },
  {
    period: "December",
    title: "Carol Service / Christmas Celebration",
    yoruba: "Isin Keresimesi",
  },
  {
    period: "December 31",
    title: "Watch Night / Cross-over Service",
    yoruba: "Isin Oru Odun",
  },
];

// ── Day colour strip ─────────────────────────────────────────
const DAY_COLORS: Record<string, string> = {
  Sunday:    "bg-royal text-white",
  Monday:    "bg-navy text-white",
  Tuesday:   "bg-steel text-white",
  Wednesday: "bg-ember text-white",
  Thursday:  "bg-green-700 text-white",
  Friday:    "bg-purple-700 text-white",
  Saturday:  "bg-amber-600 text-white",
};

// ── Tab component ────────────────────────────────────────────

type Tab = "weekly" | "monthly" | "yearly";

export default function ActivitiesPage() {
  const [tab, setTab] = useState<Tab>("weekly");

  const tabCls = (t: Tab) =>
    `px-6 py-2.5 text-sm font-semibold rounded-full transition-colors ${
      tab === t
        ? "bg-navy text-white shadow"
        : "text-gray-600 hover:bg-gray-100"
    }`;

  return (
    <>
      <SiteHeader />

      <main className="bg-mist min-h-screen">
        <PageHeader
          title="Church Programme"
          sub="Our regular weekly and monthly activities. All are welcome."
          max="max-w-4xl"
        />

        <div className="mx-auto max-w-4xl px-4 py-8">
          {/* Tabs */}
          <div className="flex gap-2 bg-white border border-rule rounded-full p-1 w-fit mb-8 shadow-sm flex-wrap">
            <button className={tabCls("weekly")}  onClick={() => setTab("weekly")}>Weekly Programme</button>
            <button className={tabCls("monthly")} onClick={() => setTab("monthly")}>Monthly Programme</button>
            <button className={tabCls("yearly")}  onClick={() => setTab("yearly")}>Yearly Events</button>
          </div>

          {/* ── Weekly tab ── */}
          {tab === "weekly" && (
            <div className="space-y-4">
              {WEEKLY_PROGRAMME.map(({ day, items }) => (
                <div key={day} className="bg-white rounded-xl border border-rule overflow-hidden shadow-sm">
                  {/* Day header */}
                  <div className={`px-5 py-3 font-bold text-sm tracking-wide uppercase ${DAY_COLORS[day]}`}>
                    {day}
                  </div>
                  {/* Activity rows */}
                  <div className="divide-y divide-rule">
                    {items.map((item, i) => (
                      <div key={i} className="flex items-center gap-4 px-5 py-3.5">
                        <span className="shrink-0 w-20 text-sm font-mono text-gray-400">{item.time}</span>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-ink text-sm">{item.title}</p>
                          {item.yoruba && (
                            <p className="text-xs text-gray-400 italic mt-0.5">{item.yoruba}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ── Monthly tab ── */}
          {tab === "monthly" && (
            <div className="space-y-3">
              {MONTHLY_PROGRAMME.map((item, i) => (
                <div
                  key={i}
                  className="bg-white rounded-xl border border-rule px-5 py-4 flex gap-4 items-center shadow-sm"
                >
                  {/* Accent bar */}
                  <div className="shrink-0 w-1 self-stretch rounded-full bg-royal" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-steel uppercase tracking-wide mb-0.5">
                      {item.when}
                    </p>
                    <p className="font-semibold text-ink">{item.title}</p>
                    {item.yoruba && (
                      <p className="text-xs text-gray-400 italic mt-0.5">{item.yoruba}</p>
                    )}
                  </div>
                </div>
              ))}

              <p className="text-xs text-center text-gray-400 pt-4">
                Dates for special programmes are announced via the church bulletin and noticeboard.
              </p>
            </div>
          )}

          {/* ── Yearly tab ── */}
          {tab === "yearly" && (
            <div className="space-y-3">
              {YEARLY_PROGRAMME.map((item, i) => (
                <div
                  key={i}
                  className="bg-white rounded-xl border border-rule px-5 py-4 flex gap-4 items-center shadow-sm"
                >
                  <div className="shrink-0 w-1 self-stretch rounded-full bg-ember" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-ember uppercase tracking-wide mb-0.5">
                      {item.period}
                    </p>
                    <p className="font-semibold text-ink">{item.title}</p>
                    {item.yoruba && (
                      <p className="text-xs text-gray-400 italic mt-0.5">{item.yoruba}</p>
                    )}
                    {item.note && (
                      <p className="text-xs text-gray-400 mt-1">{item.note}</p>
                    )}
                  </div>
                </div>
              ))}

              <p className="text-xs text-center text-gray-400 pt-4">
                Exact dates are confirmed and announced at the start of each year.
              </p>
            </div>
          )}
        </div>
      </main>

      <SiteFooter s={{ church_name: "Ona-Igbala Baptist Church" }} />
    </>
  );
}