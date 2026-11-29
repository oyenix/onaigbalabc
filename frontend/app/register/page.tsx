"use client";
import { useState } from "react";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import PageHeader from "@/components/PageHeader";
import PasswordHint from "@/components/PasswordHint";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api";

/** Format a Pydantic v2 validation error into a readable string. */
function formatPydanticError(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((e: any) => {
        const field = Array.isArray(e.loc) ? e.loc.filter((x: any) => x !== "body").join(" → ") : "";
        return field ? `${field}: ${e.msg}` : e.msg;
      })
      .join("\n");
  }
  return JSON.stringify(detail);
}

/** Safely parse a date string from a <input type="date"> value. Returns null if empty/invalid. */
function parseDateInput(val: FormDataEntryValue | null): string | null {
  if (!val || typeof val !== "string" || val.trim() === "") return null;
  // date inputs always yield YYYY-MM-DD; validate the format before sending
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return null;
  return val.trim();
}

/** Safely parse a text input. Returns null if empty. */
function parseText(val: FormDataEntryValue | null): string | null {
  if (!val || typeof val !== "string" || val.trim() === "") return null;
  return val.trim();
}

export default function RegisterPage() {
  const [step, setStep] = useState<"form" | "sent">("form");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [pw, setPw] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr("");
    setLoading(true);

    const fd = new FormData(e.currentTarget);

    const password = (fd.get("password") as string) ?? "";
    if (password !== fd.get("confirm_password")) {
      setErr("The two passwords do not match.");
      setLoading(false);
      return;
    }

    // Build payload — send null for absent optional fields so Pydantic
    // doesn't have to infer anything; null is unambiguous for all str | None fields.
    const body: Record<string, unknown> = {
      full_name: (fd.get("full_name") as string).trim(),
      preferred_display_name: parseText(fd.get("preferred_display_name")),
      date_of_birth: parseDateInput(fd.get("date_of_birth")),
      phone: parseText(fd.get("phone")),
      email: parseText(fd.get("email")),
      allow_name: fd.get("allow_name") === "on",
      allow_photo: fd.get("allow_photo") === "on",
      allow_date: fd.get("allow_date") === "on",
      password,
    };

    try {
      const res = await fetch(`${BASE}/public/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        setStep("sent");
        return;
      }

      // Show the Pydantic error detail so it's clear which field is invalid
      const data = await res.json().catch(() => ({}));
      const msg = formatPydanticError(data?.detail) || `Submission failed (${res.status}). Please try again.`;
      setErr(msg);
    } catch {
      setErr("Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  const inp =
    "w-full rounded border border-rule px-3 py-2 text-sm focus:outline-none focus:border-steel";

  return (
    <>
      <SiteHeader name="Ona-Igbala Baptist Church" />

      <main className="bg-mist min-h-screen">
        <PageHeader
          title="Membership Registration"
          sub="Fill in the form below to apply for membership. An admin will review your application and get in touch."
          max="max-w-2xl"
        />

        <div className="mx-auto max-w-2xl px-4 py-10">
          {step === "sent" ? (
            <div className="bg-white rounded-lg border border-rule p-10 text-center shadow-sm">
              <p className="text-4xl mb-4">🙏</p>
              <h2 className="font-display text-2xl text-ink mb-2">Application Received!</h2>
              <p className="text-sm text-gray-500 max-w-xs mx-auto mb-6">
                Thank you for registering. Once an admin approves your application,
                sign in to the member portal with the email and password you just chose.
              </p>
              <Link
                href="/"
                className="inline-block rounded bg-ink text-white px-6 py-2 text-sm font-medium"
              >
                Back to Home
              </Link>
            </div>
          ) : (
            <div className="bg-white rounded-lg border border-rule p-8 shadow-sm">
              <h2 className="font-display text-xl text-ink mb-1">Personal Information</h2>
              <p className="text-sm text-gray-500 mb-6">
                Fields marked <span className="text-red-500">*</span> are required.
              </p>

              {err && (
                <div className="mb-5 rounded border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-3 whitespace-pre-line">
                  {err}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Name */}
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-ink mb-1">
                      Full Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      name="full_name"
                      required
                      minLength={2}
                      maxLength={150}
                      className={inp}
                      placeholder="e.g. Adebayo Okonkwo"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-ink mb-1">
                      Preferred Display Name
                    </label>
                    <input
                      name="preferred_display_name"
                      maxLength={80}
                      className={inp}
                      placeholder="How you'd like to be called"
                    />
                  </div>
                </div>

                {/* Contact */}
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-ink mb-1">
                      Email Address <span className="text-red-500">*</span>
                    </label>
                    <input
                      name="email"
                      type="email"
                      required
                      className={inp}
                      placeholder="you@example.com"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-ink mb-1">Phone Number</label>
                    <input
                      name="phone"
                      type="tel"
                      maxLength={30}
                      className={inp}
                      placeholder="+234 800 000 0000"
                    />
                  </div>
                </div>

                {/* Login */}
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-ink mb-1">
                      Create Password <span className="text-red-500">*</span>
                    </label>
                    <input
                      name="password"
                      type="password"
                      required
                      minLength={6}
                      maxLength={72}
                      autoComplete="new-password"
                      className={inp}
                      placeholder="At least 6 characters"
                      value={pw}
                      onChange={e => setPw(e.target.value)}
                    />
                    <PasswordHint password={pw} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-ink mb-1">
                      Confirm Password <span className="text-red-500">*</span>
                    </label>
                    <input
                      name="confirm_password"
                      type="password"
                      required
                      minLength={6}
                      maxLength={72}
                      autoComplete="new-password"
                      className={inp}
                    />
                  </div>
                </div>
                <p className="-mt-3 text-xs text-gray-500">
                  You'll use your email and this password to sign in to the member portal
                  after your application is approved.
                </p>

                {/* Date of birth */}
                <div className="sm:w-1/2">
                  <label className="block text-sm font-medium text-ink mb-1">Date of Birth</label>
                  <input name="date_of_birth" type="date" className={inp} />
                </div>

                {/* Birthday consent */}
                <fieldset className="rounded border border-rule p-4 space-y-2">
                  <legend className="text-sm font-semibold text-ink px-1">
                    Birthday Celebration Preferences
                  </legend>
                  <p className="text-xs text-gray-500 mb-3">
                    Allow us to celebrate you publicly on your birthday. You can change
                    these at any time after registration.
                  </p>

                  <label className="flex items-start gap-3 cursor-pointer text-sm text-gray-700">
                    <input name="allow_name" type="checkbox" className="mt-0.5 accent-ink" />
                    <span>
                      <strong>Display my name</strong> on the church birthday board
                    </span>
                  </label>

                  <label className="flex items-start gap-3 cursor-pointer text-sm text-gray-700">
                    <input name="allow_photo" type="checkbox" className="mt-0.5 accent-ink" />
                    <span>
                      <strong>Display my photo</strong> alongside birthday announcements
                    </span>
                  </label>

                  <label className="flex items-start gap-3 cursor-pointer text-sm text-gray-700">
                    <input name="allow_date" type="checkbox" className="mt-0.5 accent-ink" />
                    <span>
                      <strong>Show my birthday date</strong> (day and month) publicly
                    </span>
                  </label>
                </fieldset>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded bg-ink text-white py-2.5 text-sm font-medium disabled:opacity-60"
                >
                  {loading ? "Submitting…" : "Submit Application"}
                </button>

                <p className="text-xs text-center text-gray-400">
                  Already a member?{" "}
                  <Link href="/member" className="underline text-gray-600">
                    Sign in to your portal
                  </Link>
                </p>
              </form>
            </div>
          )}
        </div>
      </main>

      <SiteFooter s={{ church_name: "Ona-Igbala Baptist Church" }} />
    </>
  );
}
