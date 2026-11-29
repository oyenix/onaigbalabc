import { Suspense } from "react";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import Hero from "@/components/Hero";
import WatchwordBand from "@/components/WatchwordBand";
import GoldenVerses from "@/components/GoldenVerses";
import TodayCelebrants from "@/components/TodayCelebrants";
import BirthdayCarousel from "@/components/BirthdayCarousel";
import MonthlyBirthdays from "@/components/MonthlyBirthdays";
import UpcomingActivities from "@/components/UpcomingActivities";
import MonthlyWordSection from "@/components/MonthlyWordSection";
import AnnouncementsSection from "@/components/AnnouncementsSection";
import { api } from "@/lib/api";
import type { SiteSettings } from "@/lib/types";

export const revalidate = 300;

// ── Async section components ──────────────────────────────────
// Each component fetches its own data so Next.js can stream them
// independently. The page shell renders immediately; sections pop
// in as their API calls resolve instead of the whole page waiting
// for the slowest one.

async function HeroSection() {
  const s = await api.settings().catch((): SiteSettings => ({ church_name: "Ona-Igbala Baptist Church" }));
  return <Hero s={s} />;
}

async function TodayCelebrantsSection() {
  const today = await api.todayCelebrants().catch(() => []);
  return <TodayCelebrants people={today} />;
}

async function MonthlyWordSectionAsync() {
  const mwp = await api.currentMonthlyWord().catch(() => null);
  if (!mwp) return null;
  return <MonthlyWordSection mwp={mwp} />;
}

async function UpcomingActivitiesSection() {
  const upcoming = await api.upcomingActivities(6).catch(() => []);
  return <UpcomingActivities activities={upcoming} />;
}

async function AnnouncementsSectionAsync() {
  const announcements = await api.announcements().catch(() => []);
  return <AnnouncementsSection announcements={announcements} />;
}

async function BirthdayCarouselSection() {
  const week = await api.weekCelebrants().catch(() => []);
  return <BirthdayCarousel people={week} />;
}

async function MonthlyBirthdaysSection() {
  const now = new Date();
  const month = await api.monthCelebrants().catch(() => []);
  return (
    <MonthlyBirthdays
      people={month}
      year={now.getFullYear()}
      month={now.getMonth() + 1}
    />
  );
}

async function FooterSection() {
  const s = await api.settings().catch((): SiteSettings => ({ church_name: "Ona-Igbala Baptist Church" }));
  return <SiteFooter s={s} />;
}

// ── Skeleton placeholders ─────────────────────────────────────

function SectionSkeleton({ h = "h-32" }: { h?: string }) {
  return <div className={`w-full ${h} bg-gray-100 animate-pulse`} />;
}

// ── Page ──────────────────────────────────────────────────────

export default function HomePage() {
  return (
    <>
      {/*
        SiteHeader has no async data — render it immediately so the user sees
        the navigation without waiting for any API call.
      */}
      <SiteHeader />

      <main>
        {/* Hero — fetches settings; shows skeleton height until ready */}
        <Suspense fallback={<SectionSkeleton h="h-[420px]" />}>
          <HeroSection />
        </Suspense>

        {/* WatchwordBand is static — renders immediately */}
        <WatchwordBand />

        {/* Golden verses (English + Yoruba), static */}
        <GoldenVerses />

        {/* Today's celebrants */}
        <Suspense fallback={<SectionSkeleton h="h-20" />}>
          <TodayCelebrantsSection />
        </Suspense>

        {/* Monthly word (404-safe — renders nothing on missing data) */}
        <Suspense fallback={null}>
          <MonthlyWordSectionAsync />
        </Suspense>

        {/* Upcoming activities */}
        <Suspense fallback={<SectionSkeleton h="h-48" />}>
          <UpcomingActivitiesSection />
        </Suspense>

        {/* Announcements */}
        <Suspense fallback={<SectionSkeleton h="h-24" />}>
          <AnnouncementsSectionAsync />
        </Suspense>

        {/* Birthday carousel (week) */}
        <Suspense fallback={<SectionSkeleton h="h-40" />}>
          <BirthdayCarouselSection />
        </Suspense>

        {/* Monthly birthdays */}
        <Suspense fallback={<SectionSkeleton h="h-40" />}>
          <MonthlyBirthdaysSection />
        </Suspense>

        {/* Static CTA — no data dependency, renders immediately */}
        <section className="mt-20 bg-navy py-20 text-white">
          <div className="mx-auto max-w-3xl px-4 text-center">
            <h2 className="stretch-wide font-display text-3xl font-black md:text-4xl">
              You are welcome here
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-white/75">
              Whether you are new to faith or have walked with the Lord for years,
              there is a place for you in our church family.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
              <Link
                href="/visit"
                className="inline-block rounded-lg bg-ember px-8 py-3.5 font-bold text-white"
              >
                Plan your visit
              </Link>
              <Link
                href="/register"
                className="inline-block rounded-lg border border-white/40 px-8 py-3.5 font-bold text-white hover:bg-white/10 transition-colors"
              >
                Apply for membership
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Suspense fallback={null}>
        <FooterSection />
      </Suspense>
    </>
  );
}
