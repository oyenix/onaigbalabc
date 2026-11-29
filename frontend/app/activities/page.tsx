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

// 2027 church calendar (from the printed calendar). Update each year.
const CALENDAR_YEAR = 2027;
type CalendarItem = { date: string; title: string; venue?: string };
type CalendarMonth = { month: string; items: CalendarItem[] };

const YEARLY_CALENDAR: CalendarMonth[] = [
  { month: "January", items: [
    { date: "01", title: "New Year Celebration" },
    { date: "02", title: "New Year Thanksgiving" },
    { date: "04–07", title: "Beginning the New Year Prayer & Fasting" },
    { date: "08", title: "7-Hour of Glorification (IPL)" },
    { date: "09", title: "Redeemers Association Meeting" },
    { date: "20–21", title: "NBC General Workers Conference", venue: "Beulah" },
    { date: "24", title: "WMU Focus Week" },
    { date: "27", title: "Month End Prayer and Fasting" },
    { date: "29–30", title: "OBC General Workers Retreat", venue: "Beulah" },
  ]},
  { month: "February", items: [
    { date: "01", title: "Beginning the Month with the Lord Prayer" },
    { date: "13", title: "OIBC Workers' Retreat" },
    { date: "14", title: "MMU Emphasis Sunday / Lord's Prayer (Evening)" },
    { date: "21", title: "Ruth Society Anniversary / OBC Mission Offering" },
    { date: "23 Feb – 03 Mar", title: "S/S Annual Bible Study" },
  ]},
  { month: "March", items: [
    { date: "01", title: "Beginning the Month with the Lord Prayer" },
    { date: "06", title: "OIBC Ushers' Retreat" },
    { date: "12", title: "OBC Wakati Iselogo (2:00pm – 5:00pm)", venue: "Beulah" },
    { date: "14", title: "Home Mission Emphasis Sunday" },
    { date: "21", title: "Church in Conference" },
    { date: "26", title: "Good Friday" },
    { date: "28", title: "Easter Sunday" },
    { date: "29", title: "Easter Monday (Galilee)", venue: "Beulah" },
  ]},
  { month: "April", items: [
    { date: "01", title: "Beginning the Month with the Lord Prayer" },
    { date: "11–14", title: "Sunbeam Week / Revival" },
    { date: "16–23", title: "NBC Annual Convention", venue: "BICC, Lagos" },
    { date: "18", title: "Convention Sunday" },
    { date: "25", title: "White Sunday" },
    { date: "28", title: "Month End Prayer & Fasting" },
  ]},
  { month: "May", items: [
    { date: "01", title: "Beginning the Month with the Lord Prayer" },
    { date: "02", title: "MMU A-Day Prayer" },
    { date: "09", title: "Mother's Day" },
    { date: "09–12", title: "Christian Home Week" },
    { date: "17–20", title: "OBC Pastors' Annual Retreat", venue: "Ede" },
    { date: "23", title: "CED Emphasis Sunday / Lord's Supper (Evening)" },
    { date: "26", title: "Month End Prayer & Fasting" },
  ]},
  { month: "June", items: [
    { date: "01", title: "Beginning the Month with the Lord Prayer" },
    { date: "06–12", title: "Youth Week" },
    { date: "11", title: "OBC Wakati Iselogo (2:00pm – 5:00pm)", venue: "Beulah" },
    { date: "14–16", title: "Special Family Revival" },
    { date: "20", title: "Father's Day" },
    { date: "27–30", title: "Mid-Year Prayer Revival" },
  ]},
  { month: "July", items: [
    { date: "01", title: "Beginning the Month with the Lord Prayer" },
    { date: "03", title: "Redeemers Association Meeting" },
    { date: "04", title: "R.A. Week" },
    { date: "07–09", title: "OIBC 25th Anniversary (Praise Prayer)" },
    { date: "11", title: "OIBC 25th Anniversary Thanksgiving" },
    { date: "18", title: "Health Week" },
    { date: "25", title: "Lydia Week" },
    { date: "28", title: "Month End Prayer & Fasting" },
  ]},
  { month: "August", items: [
    { date: "01", title: "Beginning the Month with the Lord Prayer" },
    { date: "08", title: "Special Renewal Service" },
    { date: "10–14", title: "Church Pastor's Retirement Programme" },
    { date: "15", title: "BSF Week" },
    { date: "16–20", title: "MMU National Congress" },
    { date: "21–25", title: "OBC Annual Conference-in-Session" },
  ]},
  { month: "September", items: [
    { date: "01", title: "Beginning the Month with the Lord Prayer" },
    { date: "05–08", title: "OIBCC Drama Week" },
    { date: "10", title: "Wakati Iselogo (2:00pm – 5:00pm)", venue: "Beulah" },
    { date: "12", title: "G.A. Coronation" },
    { date: "13–16", title: "NBTS Ministers' Conference" },
    { date: "19", title: "OIBC Songs of Service (Combined Choir)" },
    { date: "22", title: "Month End Prayer and Fasting" },
  ]},
  { month: "October", items: [
    { date: "01", title: "Beginning the Month with the Lord Prayer / National Day Service" },
    { date: "02", title: "Redeemers Association Meeting" },
    { date: "03", title: "Association Sunday" },
    { date: "10", title: "Children Harvest Thanksgiving" },
    { date: "18–23", title: "OBC Annual Stakeholders' Meeting", venue: "Different Zones" },
    { date: "27", title: "Month End Prayer & Fasting" },
  ]},
  { month: "November", items: [
    { date: "01", title: "Beginning the Month with the Lord Prayer" },
    { date: "07", title: "Adult Harvest Thanksgiving" },
    { date: "11–13", title: "Believers Conference", venue: "Beulah" },
    { date: "14", title: "Spiritual Revival Service" },
    { date: "21", title: "Fasting Enrichment Service" },
    { date: "24", title: "Month End Prayer & Fasting" },
  ]},
  { month: "December", items: [
    { date: "01", title: "Beginning the Month with the Lord Prayer" },
    { date: "05", title: "OBC Carol (Evening)", venue: "Beulah" },
    { date: "19", title: "OIBC Carol (Evening)" },
    { date: "24", title: "Christmas Eve" },
    { date: "25", title: "Christmas Day Celebration" },
    { date: "27–30", title: "End of the Year Prayer & Fasting" },
    { date: "31", title: "New Year's Eve" },
  ]},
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
          sub="Our weekly and monthly activities and the yearly church calendar. All are welcome."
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
            <div className="space-y-4">
              <h2 className="font-display text-xl text-ink">{CALENDAR_YEAR} Church Calendar</h2>
              {YEARLY_CALENDAR.map(({ month, items }) => (
                <div key={month} className="bg-white rounded-xl border border-rule overflow-hidden shadow-sm">
                  <div className="px-5 py-3 font-bold text-sm tracking-wide uppercase bg-ember text-white">
                    {month}
                  </div>
                  <div className="divide-y divide-rule">
                    {items.map((item, i) => (
                      <div key={i} className="flex items-center gap-4 px-5 py-3.5">
                        <span className="shrink-0 w-28 text-sm font-mono text-gray-400">{item.date}</span>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-ink text-sm">{item.title}</p>
                          {item.venue && (
                            <p className="text-xs text-gray-400 italic mt-0.5">@ {item.venue}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      <SiteFooter s={{ church_name: "Ona-Igbala Baptist Church" }} />
    </>
  );
}