// Base URL points to /api — all routes below are relative to this
const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api";

// ── Helpers ──────────────────────────────────────────────────

export function photoUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabase) return `${supabase}/storage/v1/object/public/member-photos/${path}`;
  return null;
}

export function videoEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  url = url.trim();

  // YouTube: watch?v=, youtu.be/, embed/, shorts/, live/ (also m. and music.)
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0`;

  // Vimeo: vimeo.com/123456789 or player.vimeo.com/video/123456789
  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`;

  // Facebook: /videos/, /watch, /reel/, /share/v/, /share/r/, fb.watch — all go through the video plugin
  if (/(^https?:\/\/)?([a-z]+\.)?(facebook\.com|fb\.watch)\//i.test(url)) {
    return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false`;
  }

  // Google Drive file (must be shared as "Anyone with the link")
  const drive = url.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/);
  if (drive) return `https://drive.google.com/file/d/${drive[1]}/preview`;

  return url;
}

/** True when the URL points at an uploaded video file (not YouTube etc.). */
export function isVideoFile(url: string | null | undefined): boolean {
  if (!url) return false;
  return /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(url) || url.includes("/church-videos/");
}

export function formatBirthday(iso: string | null): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
}

async function get<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    next: { revalidate: 300 },
    ...opts,
  });
  if (!res.ok) throw new Error(`API ${path} → ${res.status}`);
  return res.json();
}

/** Parse a JSON response and throw a readable error on 4xx/5xx
 *  (otherwise an error body would be treated as success). */
async function json(r: Response) {
  const body = await r.json().catch(() => null);
  if (!r.ok) {
    const d = body?.detail;
    const msg = typeof d === "string" ? d : Array.isArray(d) ? d.map((x: any) => x.msg).join(", ") : null;
    throw new Error(msg || `Request failed (${r.status})`);
  }
  return body;
}

// ── Public API ───────────────────────────────────────────────

export const api = {
  settings: () => get<import("./types").SiteSettings>("/public/settings"),

  todayCelebrants: () => get<import("./types").Celebrant[]>("/public/birthdays/today"),
  weekCelebrants:  () => get<import("./types").Celebrant[]>("/public/birthdays/week"),
  monthCelebrants: (year?: number, month?: number) =>
    get<import("./types").Celebrant[]>(
      `/public/birthdays/month${year ? `?year=${year}&month=${month}` : ""}`
    ),

  upcomingActivities: (limit = 6) =>
    get<import("./types").Activity[]>(`/public/activities/upcoming?limit=${limit}`),
  activities: (params: Record<string, string | number>) =>
    get<import("./types").Activity[]>(
      "/public/activities?" + new URLSearchParams(params as Record<string, string>)
    ),
  activityDetail: (id: string) => get<import("./types").Activity>(`/public/activities/${id}`),

  currentMonthlyWord: () =>
    get<import("./types").MonthlyWord | null>("/public/monthly-word/current"),
  monthlyWordArchive: () => get<import("./types").MonthlyWord[]>("/public/monthly-word"),
  monthlyWordByDate: (year: number, month: number) =>
    get<import("./types").MonthlyWord>(`/public/monthly-word/${year}/${month}`),

  sermons: (params?: Record<string, string>) =>
    get<import("./types").Sermon[]>(
      "/public/sermons" + (params ? "?" + new URLSearchParams(params) : "")
    ),
  sermonDetail: (id: string) => get<import("./types").Sermon>(`/public/sermons/${id}`),

  announcements: () => get<import("./types").Announcement[]>("/public/announcements"),

  gallery: (year?: number) =>
    get<import("./types").GalleryAlbum[]>(`/public/gallery${year ? `?year=${year}` : ""}`),
  albumMedia: (id: string) =>
    get<Array<{ id: string; file_path: string; media_type: string; caption: string | null; display_order: number }>>(
      `/public/gallery/${id}/media`
    ),

  /** Every published photo from all public albums, newest first */
  galleryPhotos: (limit = 60, offset = 0) =>
    get<import("./types").GalleryPhoto[]>(`/public/gallery/photos?limit=${limit}&offset=${offset}`),

  departments: () => get<import("./types").Department[]>("/public/departments"),

  submitVisitor: (data: {
    name: string; email?: string; phone?: string;
    service_attended?: string; message?: string; follow_up_permission: boolean;
  }) =>
    fetch(`${BASE}/public/visitors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }).then(json),
};

// ── Member Portal API (requires bearer token) ───────────────

export function memberApi(token: string) {
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const me = (path: string, init?: RequestInit) =>
    fetch(`${BASE}/me${path}`, { headers: h, ...init });

  return {
    /** Load the signed-in member's full profile + birthday preferences */
    me: () => me("").then(json),

    /** Update birthday display preferences */
    saveBirthdayPrefs: (prefs: object) =>
      me("/birthday-preferences", { method: "PUT", body: JSON.stringify(prefs) }).then(json),

    /** Get all edit requests submitted by this member */
    myEditRequests: () => me("/edit-requests").then(json),

    /** Submit a new profile-edit request for admin approval */
    submitEditRequest: (data: {
      full_name?: string;
      preferred_display_name?: string;
      phone?: string;
      email?: string;
      address?: string;
      date_of_birth?: string;
      request_notes?: string;
    }) =>
      me("/edit-request", { method: "POST", body: JSON.stringify(data) }).then(json),

    /** Get a one-time URL to upload a profile photo */
    signPhotoUpload: (filename: string) =>
      me("/photo-upload/sign", { method: "POST", body: JSON.stringify({ filename }) })
        .then(json) as Promise<{ bucket: string; path: string; token: string; public_url: string }>,

    /** Submit an uploaded profile photo for admin approval */
    submitPhoto: (file_path: string) =>
      me("/photo-submissions", { method: "POST", body: JSON.stringify({ file_path }) }).then(json),

    /** Replace the current (e.g. admin-generated) password */
    changePassword: (new_password: string) =>
      me("/change-password", { method: "POST", body: JSON.stringify({ new_password }) }).then(json),
  };
}

// ── Admin API (requires bearer token) ───────────────────────

export function adminApi(token: string) {
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const adm = (path: string, init?: RequestInit) =>
    fetch(`${BASE}/admin${path}`, { headers: h, ...init });

  return {
    overview: () => adm("/overview").then(json),

    // ── Members ──────────────────────────────────────────────

    members: (params?: Record<string, string>) =>
      adm("/members?" + new URLSearchParams(params ?? {})).then(json),

    getMember: (id: string) =>
      adm(`/members/${id}`).then(json),

    /** Birthday display consent for one member (404 → none recorded yet) */
    memberBirthdayPrefs: (id: string) =>
      adm(`/members/${id}/birthday-preferences`).then(r => (r.status === 404 ? null : json(r))),

    createMember: (data: {
      full_name: string;
      preferred_display_name?: string;
      email?: string;
      phone?: string;
      date_of_birth?: string;
      address?: string;
      date_joined?: string;
      membership_status?: string;
    }) =>
      adm("/members", { method: "POST", body: JSON.stringify(data) }).then(json),

    updateMember: (id: string, data: object) =>
      adm(`/members/${id}`, { method: "PATCH", body: JSON.stringify(data) }).then(json),

    /**
     * Invite a new member by email — creates the member record and sends a
     * Supabase magic-link / invite email so they can set up their login.
     */
    inviteMember: (data: {
      full_name: string;
      email: string;
      preferred_display_name?: string;
      phone?: string;
      role_name?: string;
    }) =>
      adm("/members/invite", { method: "POST", body: JSON.stringify(data) }).then(json),

    /**
     * Create a login for this member with a generated password (or reset it).
     * Returns { full_name, member_number, email, phone, password } — the
     * password is only shown this once.
     */
    createLogin: (memberId: string, role_name = "member") =>
      adm(`/members/${memberId}/login`, { method: "POST", body: JSON.stringify({ role_name }) }).then(json),

    // ── Roles ────────────────────────────────────────────────

    listRoles: () =>
      adm("/roles").then(json),

    assignRole: (memberId: string, roleName: string) =>
      adm(`/members/${memberId}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role_name: roleName }),
      }).then(json),

    // ── Birthdays ─────────────────────────────────────────────
    birthdayOverview: () => adm("/birthdays/overview").then(json),

    // ── Photo submissions ─────────────────────────────────────
    pendingPhotos: () =>
      fetch(`${BASE}/admin/photo-submissions?status=pending`, { headers: h }).then(json),
    reviewPhoto: (id: string, approve: boolean, notes?: string) =>
      adm(`/photo-submissions/${id}/review`, {
        method: "POST",
        body: JSON.stringify({ approve, notes: notes ?? null }),
      }).then(json),

    // ── Registrations ─────────────────────────────────────────
    pendingRegistrations: () =>
      fetch(`${BASE}/admin/registrations?status=pending`, { headers: h }).then(json),
    approveRegistration: (id: string) =>
      adm(`/registrations/${id}/approve`, { method: "POST" }).then(json),
    rejectRegistration: (id: string, reason?: string) =>
      adm(`/registrations/${id}/reject`, { method: "POST" }).then(json),

    // ── Activities ────────────────────────────────────────────
    activities: (params?: Record<string, string>) =>
      adm("/activities?" + new URLSearchParams(params ?? {})).then(json),
    createSeries: (data: object) =>
      adm("/activities/series", { method: "POST", body: JSON.stringify(data) }).then(json),
    createOccurrence: (data: object) =>
      adm("/activities/occurrences", { method: "POST", body: JSON.stringify(data) }).then(json),
    updateOccurrence: (id: string, data: object) =>
      adm(`/activities/occurrences/${id}`, { method: "PATCH", body: JSON.stringify(data) }).then(json),
    publishOccurrence: (id: string) =>
      adm(`/activities/occurrences/${id}/publish`, { method: "POST" }).then(json),
    submitReport: (id: string, data: object) =>
      adm(`/activities/occurrences/${id}/report`, { method: "POST", body: JSON.stringify(data) }).then(json),

    // ── Monthly Word ──────────────────────────────────────────
    monthlyWordList: () => adm("/monthly-word").then(json),
    createMonthlyWord: (data: object) =>
      adm("/monthly-word", { method: "POST", body: JSON.stringify(data) }).then(json),
    updateMonthlyWord: (id: string, data: object) =>
      adm(`/monthly-word/${id}`, { method: "PATCH", body: JSON.stringify(data) }).then(json),

    // ── Sermons ───────────────────────────────────────────────
    sermonList: () => adm("/sermons").then(json),
    createSermon: (data: object) =>
      adm("/sermons", { method: "POST", body: JSON.stringify(data) }).then(json),
    updateSermon: (id: string, data: object) =>
      adm(`/sermons/${id}`, { method: "PATCH", body: JSON.stringify(data) }).then(json),
    archiveSermon: (id: string) =>
      adm(`/sermons/${id}`, { method: "DELETE" }).then(json),

    // ── Announcements ─────────────────────────────────────────
    announcementList: () => adm("/announcements").then(json),
    createAnnouncement: (data: object) =>
      adm("/announcements", { method: "POST", body: JSON.stringify(data) }).then(json),
    updateAnnouncement: (id: string, data: object) =>
      adm(`/announcements/${id}`, { method: "PATCH", body: JSON.stringify(data) }).then(json),

    // ── Departments ───────────────────────────────────────────
    departmentList: () => adm("/departments").then(json),
    createDepartment: (name: string, description?: string, meeting_schedule?: string) =>
      adm(
        `/departments?name=${encodeURIComponent(name)}${description ? `&description=${encodeURIComponent(description)}` : ""}${meeting_schedule ? `&meeting_schedule=${encodeURIComponent(meeting_schedule)}` : ""}`,
        { method: "POST" }
      ).then(json),
    updateDepartment: (id: string, name: string, description?: string) =>
      adm(
        `/departments/${id}?` + new URLSearchParams({ name, ...(description ? { description } : {}) }),
        { method: "PATCH" }
      ).then(json),

    // ── Uploads & gallery ─────────────────────────────────────
    /** Ask the backend for a one-time signed URL to upload a file to Storage */
    signUpload: (kind: "gallery" | "thumbnail" | "video", filename: string) =>
      adm("/uploads/sign", { method: "POST", body: JSON.stringify({ kind, filename }) })
        .then(json) as Promise<{ bucket: string; path: string; token: string; public_url: string }>,
    galleryAlbums: () => adm("/gallery").then(json),
    createAlbum: (data: { title: string; description?: string | null; album_date?: string | null; visibility?: string }) =>
      adm("/gallery/albums", { method: "POST", body: JSON.stringify(data) }).then(json),
    galleryAlbumMedia: (albumId: string) => adm(`/gallery/albums/${albumId}/media`).then(json),
    addAlbumPhotos: (albumId: string, urls: string[], caption?: string) =>
      adm(`/gallery/albums/${albumId}/media/batch`, {
        method: "POST",
        body: JSON.stringify({ urls, caption: caption || null }),
      }).then(json),
    removeMedia: (mediaId: string) =>
      adm(`/gallery/media/${mediaId}`, { method: "DELETE" }).then(json),

    // ── Profile edit requests ─────────────────────────────────
    editRequests: (status?: string) =>
      adm(`/edit-requests${status ? `?status=${status}` : ""}`).then(json),
    reviewEditRequest: (id: string, approve: boolean, review_notes?: string) =>
      adm(`/edit-requests/${id}/review`, {
        method: "POST",
        body: JSON.stringify({ approve, review_notes: review_notes ?? null }),
      }).then(json),

    // ── Visitors ──────────────────────────────────────────────
    visitors: (status?: string) =>
      adm("/visitors" + (status ? `?status=${status}` : "")).then(json),
    updateVisitorStatus: (id: string, status: string) =>
      adm(`/visitors/${id}/status?follow_up_status=${status}`, { method: "PATCH" }).then(json),
  };
}