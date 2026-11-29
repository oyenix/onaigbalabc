"use client";
import { useState, useEffect } from "react";
import type { Activity, MonthlyWord, Sermon, Announcement, Department, Member, AdminOverview } from "@/lib/types";
import { supabase, signIn, signOut, getToken, getTokenSync } from "@/lib/auth";
import { adminApi, isVideoFile } from "@/lib/api";
import { uploadFile } from "@/lib/upload";
import VideoPlayer from "@/components/VideoPlayer";

// ── Shared helpers ────────────────────────────────────────────

function Badge({ label, colour }: { label: string; colour: string }) {
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${colour}`}>
      {label}
    </span>
  );
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-ink mb-1">{label}</label>
      {children}
    </div>
  );
}

const inp = "w-full rounded border border-rule px-3 py-2 text-sm";
const btn = {
  primary: "rounded bg-ink text-white px-4 py-2 text-sm font-medium disabled:opacity-60",
  ghost:   "rounded border border-rule px-4 py-2 text-sm",
  green:   "rounded bg-green-600 text-white text-xs px-3 py-1.5",
  red:     "rounded bg-red-100 text-red-700 text-xs px-3 py-1.5",
  yellow:  "rounded bg-yellow-100 text-yellow-800 text-xs px-3 py-1.5",
  blue:    "rounded bg-blue-100 text-blue-800 text-xs px-3 py-1.5",
};

function Toast({ msg, onDone }: { msg: string; onDone: () => void }) {
  useEffect(() => { const t = setTimeout(onDone, 2200); return () => clearTimeout(t); }, []);
  return (
    <div className="fixed bottom-6 right-6 z-50 bg-ink text-white text-sm px-5 py-3 rounded-lg shadow-lg">
      {msg}
    </div>
  );
}

/** Safely coerce an API result to an array — guards against error objects on 4xx/5xx. */
function toArray<T>(v: unknown): T[] {
  return Array.isArray(v) ? v : [];
}

// ── Overview ──────────────────────────────────────────────────

function OverviewPanel({ token }: { token: string }) {
  const api = adminApi(token);
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.overview().then(setData).catch((e) => setErr(e.message ?? "Failed to load"));
  }, []);

  if (err) return <p className="text-red-500 text-center py-12">{err}</p>;
  if (!data) return <p className="text-gray-400 text-center py-12">Loading…</p>;

  const cards: [string, number, string][] = [
    ["Active Members",        data.total_active_members,  "text-navy"],
    ["Pending Registrations", data.pending_registrations, "text-ember"],
    ["Pending Photo Reviews", data.pending_photos,        "text-amber-600"],
    ["Upcoming Activities",   data.upcoming_activities,   "text-royal"],
    ["Birthdays Today",       data.today_birthday_count,  "text-gold"],
  ];
  return (
    <div>
      <h2 className="font-display text-2xl text-ink mb-6">Overview</h2>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {cards.map(([label, val, col]) => (
          <div key={label} className="bg-white rounded-lg border border-rule p-5">
            <p className={`text-3xl font-extrabold ${col}`}>{val ?? "—"}</p>
            <p className="text-sm text-gray-500 mt-1">{label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Login credentials popup ───────────────────────────────────

type Creds = { full_name: string; member_number: string; email: string; phone: string | null; password: string };

function CredentialsModal({ creds, onClose }: { creds: Creds; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const loginUrl = typeof window !== "undefined" ? `${window.location.origin}/member` : "/member";
  const message =
    `Hello ${creds.full_name},\n\nYour church member portal login:\n` +
    `Link: ${loginUrl}\nEmail: ${creds.email}\nTemporary password: ${creds.password}\n\n` +
    `You will be asked to set your own password the first time you sign in.`;
  // WhatsApp needs international format: 0803… → 234803…
  const waPhone = (creds.phone ?? "").replace(/\D/g, "").replace(/^0/, "234");

  async function copy() {
    await navigator.clipboard.writeText(message);
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
        <h3 className="font-display text-lg text-ink mb-1">Login details for {creds.full_name}</h3>
        <p className="text-xs text-amber-700 mb-4">This password is shown only once. Send it now.</p>
        <div className="rounded border border-rule bg-mist p-4 text-sm space-y-1 font-mono">
          <p><span className="text-gray-500">Email:</span> {creds.email}</p>
          <p><span className="text-gray-500">Password:</span> <b>{creds.password}</b></p>
          <p><span className="text-gray-500">Login:</span> {loginUrl}</p>
        </div>
        <div className="flex flex-wrap gap-2 mt-5">
          <button className={btn.primary} onClick={copy}>{copied ? "Copied ✓" : "Copy message"}</button>
          {waPhone && (
            <a className={btn.ghost} target="_blank" rel="noopener noreferrer"
              href={`https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`}>WhatsApp</a>
          )}
          <a className={btn.ghost}
            href={`mailto:${creds.email}?subject=${encodeURIComponent("Your church portal login")}&body=${encodeURIComponent(message)}`}>Email</a>
          <button className={`${btn.ghost} ml-auto`} onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

// ── Member details popup ──────────────────────────────────────

const PREF_LABELS: [string, string][] = [
  ["public_birthday_name_allowed", "Name on birthday board"],
  ["public_photo_allowed", "Photo on birthday displays"],
  ["public_birthday_date_allowed", "Birthday date shown publicly"],
  ["announcement_design_allowed", "Birthday announcement design"],
  ["gallery_photo_allowed", "Included in gallery birthday boards"],
];

function fmtDate(d: string | null | undefined, withYear = true) {
  if (!d) return "—";
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, day).toLocaleDateString("en-GB",
    withYear ? { day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "long" });
}

function MemberDetailModal({ token, memberId, onClose, onEdit, onLogin }: {
  token: string; memberId: string; onClose: () => void;
  onEdit: (m: any) => void; onLogin: (m: any) => void;
}) {
  const api = adminApi(token);
  const [m, setM] = useState<any | null>(null);
  const [prefs, setPrefs] = useState<any | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [member, p] = await Promise.all([api.getMember(memberId), api.memberBirthdayPrefs(memberId).catch(() => null)]);
        setM(member); setPrefs(p);
      } catch (e: any) { setErr(e.message ?? "Could not load member."); }
    })();
  }, [memberId]);

  const Row = ({ label, value }: { label: string; value: React.ReactNode }) => (
    <div>
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="text-sm text-ink font-medium break-words">{value || "—"}</dd>
    </div>
  );

  return (
    <div className="fixed inset-0 z-40 bg-black/40 grid place-items-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        {!m ? (
          <p className="p-10 text-center text-gray-400">{err || "Loading…"}</p>
        ) : (
          <>
            <div className="flex gap-5 items-center p-6 border-b border-rule">
              {m.profile_photo_path
                ? <a href={m.profile_photo_path} target="_blank" rel="noopener noreferrer">
                    <img src={m.profile_photo_path} alt="" className="w-24 h-24 rounded-full object-cover border border-rule" />
                  </a>
                : <div className="w-24 h-24 rounded-full bg-mist border border-rule grid place-items-center text-3xl font-display text-gray-400">
                    {(m.preferred_display_name ?? m.full_name).charAt(0)}
                  </div>}
              <div className="flex-1 min-w-0">
                <p className="font-display text-2xl text-ink">{m.full_name}</p>
                {m.preferred_display_name && <p className="text-sm text-gray-500">“{m.preferred_display_name}”</p>}
                <p className="text-xs text-gray-400 font-mono mt-1">{m.member_number}</p>
              </div>
              <button onClick={onClose} className="self-start text-gray-400 hover:text-ink text-xl leading-none">×</button>
            </div>

            <div className="p-6 space-y-6">
              <section>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-3">Personal</h4>
                <dl className="grid sm:grid-cols-2 gap-4">
                  <Row label="Email" value={m.email} />
                  <Row label="Phone" value={m.phone} />
                  <Row label="Date of birth" value={fmtDate(m.date_of_birth)} />
                  <Row label="Address" value={m.address} />
                </dl>
              </section>

              <section>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-3">Membership</h4>
                <dl className="grid sm:grid-cols-2 gap-4">
                  <Row label="Status" value={m.membership_status} />
                  <Row label="Date joined" value={fmtDate(m.date_joined)} />
                  <Row label="Departments" value={m.departments?.length ? m.departments.join(", ") : null} />
                  <Row label="Profile photo" value={m.profile_photo_status} />
                  <Row label="Record created" value={fmtDate(m.created_at)} />
                </dl>
              </section>

              <section>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-3">Login</h4>
                <dl className="grid sm:grid-cols-2 gap-4">
                  <Row label="Has login" value={m.has_login ? "Yes" : "No"} />
                  <Row label="Role" value={m.has_login ? m.role : null} />
                  <Row label="Account" value={m.has_login ? m.account_status : null} />
                </dl>
              </section>

              <section>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-3">Birthday preferences</h4>
                {prefs ? (
                  <ul className="grid sm:grid-cols-2 gap-2 text-sm">
                    {PREF_LABELS.map(([k, label]) => (
                      <li key={k} className="flex items-center gap-2">
                        <span className={prefs[k] ? "text-green-600" : "text-gray-300"}>{prefs[k] ? "✓" : "✗"}</span>
                        <span className={prefs[k] ? "text-ink" : "text-gray-400"}>{label}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-gray-400">No consent recorded yet.</p>}
              </section>

              {m.admin_notes && (
                <section>
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">Admin notes</h4>
                  <p className="text-sm text-ink whitespace-pre-line">{m.admin_notes}</p>
                </section>
              )}
            </div>

            <div className="flex justify-end gap-3 px-6 py-4 border-t border-rule bg-mist/40">
              <button className={btn.ghost} onClick={() => onLogin(m)}>{m.has_login ? "Reset password" : "Create login"}</button>
              <button className={btn.primary} onClick={() => onEdit(m)}>Edit</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Members ───────────────────────────────────────────────────

function MembersPanel({ token }: { token: string }) {
  const api = adminApi(token);
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<any | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [form, setForm] = useState<any>({});
  const [toast, setToast] = useState("");
  const [tab, setTab] = useState<"list" | "add">("list");
  const [addForm, setAddForm] = useState({ full_name: "", preferred_display_name: "", email: "", phone: "", date_of_birth: "", date_joined: "", membership_status: "active" });
  const [addErr, setAddErr] = useState("");
  const [addWithLogin, setAddWithLogin] = useState(true);
  const [creds, setCreds] = useState<Creds | null>(null);
  const [loginBusy, setLoginBusy] = useState<string | null>(null);
  const [inviteForm, setInviteForm] = useState({ full_name: "", email: "", preferred_display_name: "", phone: "" });
  const [inviteErr, setInviteErr] = useState("");
  const [inviteDone, setInviteDone] = useState<string | false>(false);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    try { setMembers(toArray(await api.members(q ? { q } : {}))); }
    catch { setMembers([]); } finally { setLoading(false); }
  }

  const filtered = members.filter(m =>
    m.full_name?.toLowerCase().includes(q.toLowerCase()) ||
    m.member_number?.includes(q) ||
    (q.replace(/\D/g, "").replace(/^0+/, "") !== "" &&
      m.phone?.replace(/\D/g, "").includes(q.replace(/\D/g, "").replace(/^0+/, "")))
  );

  async function openEdit(m: any) {
    setViewing(null);
    let full = m;
    try { full = await api.getMember(m.id); } catch { /* fall back to list row */ }
    setEditing(full);
    setForm({ ...full, date_of_birth: full.date_of_birth ?? "", date_joined: full.date_joined ?? "" });
  }

  async function save() {
    const clean = (v: any) => (typeof v === "string" && v.trim() === "" ? null : v);
    try {
      await api.updateMember(editing.id, {
        full_name: form.full_name,
        preferred_display_name: clean(form.preferred_display_name),
        membership_status: form.membership_status,
        phone: clean(form.phone),
        email: clean(form.email),
        address: clean(form.address),
        date_of_birth: clean(form.date_of_birth),
        date_joined: clean(form.date_joined),
        admin_notes: clean(form.admin_notes),
      });
      setEditing(null); setToast("Member updated."); load();
    } catch (err: any) { setToast(err.message ?? "Failed to update."); }
  }

  /** Create (or reset) a login with a generated password and show it to the admin. */
  async function makeLogin(m: any) {
    if (m.has_login && !confirm(`Reset ${m.full_name}'s password? Their current password will stop working.`)) return;
    setLoginBusy(m.id);
    try { setCreds(await api.createLogin(m.id)); load(); }
    catch (err: any) { setToast(err.message ?? "Could not create login."); }
    finally { setLoginBusy(null); }
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault(); setAddErr("");
    if (!addForm.full_name.trim()) { setAddErr("Full name is required."); return; }
    if (addWithLogin && !addForm.email.trim()) { setAddErr("An email is needed to generate login details."); return; }
    // Backend expects null, not "", for empty optional fields
    const payload = Object.fromEntries(Object.entries(addForm).map(([k, v]) => [k, v === "" ? undefined : v])) as typeof addForm;
    try {
      const member = await api.createMember(payload);
      if (addWithLogin) {
        try { setCreds(await api.createLogin(member.id)); }
        catch (err: any) { setToast(`Member added, but login failed: ${err.message}`); }
      } else setToast("Member added.");
      setAddForm({ full_name: "", preferred_display_name: "", email: "", phone: "", date_of_birth: "", date_joined: "", membership_status: "active" });
      setTab("list"); load();
    } catch (err: any) { setAddErr(err.message ?? "Failed to add member."); }
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault(); setInviteErr(""); setInviteDone(false);
    if (!inviteForm.full_name.trim() || !inviteForm.email.trim()) {
      setInviteErr("Full name and email are required."); return;
    }
    try {
      const res = await api.inviteMember({ ...inviteForm });
      setInviteDone(res.invite_sent ? "✓ Invite sent! Member was added." : `Member was added, but no email was sent: ${res.note ?? res.email_error ?? "unknown error"}`);
      setInviteForm({ full_name: "", email: "", preferred_display_name: "", phone: "" });
      load();
    } catch (err: any) { setInviteErr(err.message ?? "Failed to send invite."); }
  }

  const STATUS_BADGE: Record<string, string> = {
    active: "bg-green-100 text-green-800", pending: "bg-yellow-100 text-yellow-800",
    inactive: "bg-gray-100 text-gray-500", transferred: "bg-blue-100 text-blue-800",
    deceased: "bg-red-100 text-red-700",
  };

  return (
    <div>
      {toast && <Toast msg={toast} onDone={() => setToast("")} />}
      {creds && <CredentialsModal creds={creds} onClose={() => setCreds(null)} />}
      {viewing && (
        <MemberDetailModal token={token} memberId={viewing} onClose={() => setViewing(null)}
          onEdit={openEdit} onLogin={m => { setViewing(null); makeLogin(m); }} />
      )}
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display text-2xl text-ink">Members</h2>
        {tab === "list" && <span className="text-sm text-gray-400">{members.length} records</span>}
      </div>
      <div className="flex gap-1 mb-6 border-b border-rule">
        {(["list", "add"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium rounded-t transition-colors ${tab === t ? "bg-white border border-b-white border-rule -mb-px text-ink" : "text-gray-500 hover:text-ink"}`}>
            {t === "list" ? "Members" : "Add / Invite"}
          </button>
        ))}
      </div>

      {tab === "list" && (
        <>
          <div className="flex gap-2 mb-4">
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name, member number or phone…" className={`${inp} flex-1`} />
            <button onClick={load} className={btn.primary}>Search</button>
          </div>
          {editing && (
            <div className="fixed inset-0 z-40 bg-black/40 grid place-items-center p-4">
              <div className="bg-white rounded-xl shadow-xl w-full max-w-xl p-6 max-h-[90vh] overflow-y-auto">
                <h3 className="font-display text-lg text-ink mb-4">Edit Member</h3>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2"><FormField label="Full Name *"><input className={inp} value={form.full_name ?? ""} onChange={e => setForm({...form, full_name: e.target.value})} /></FormField></div>
                  <FormField label="Display Name"><input className={inp} value={form.preferred_display_name ?? ""} onChange={e => setForm({...form, preferred_display_name: e.target.value})} /></FormField>
                  <FormField label="Status">
                    <select className={`${inp} bg-white`} value={form.membership_status ?? "active"} onChange={e => setForm({...form, membership_status: e.target.value})}>
                      {["active","pending","inactive","transferred","deceased"].map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </FormField>
                  <FormField label="Phone"><input type="tel" className={inp} value={form.phone ?? ""} onChange={e => setForm({...form, phone: e.target.value})} /></FormField>
                  <FormField label="Email"><input type="email" className={inp} value={form.email ?? ""} onChange={e => setForm({...form, email: e.target.value})} /></FormField>
                  <FormField label="Date of Birth"><input type="date" className={inp} value={form.date_of_birth ?? ""} onChange={e => setForm({...form, date_of_birth: e.target.value})} /></FormField>
                  <FormField label="Date Joined"><input type="date" className={inp} value={form.date_joined ?? ""} onChange={e => setForm({...form, date_joined: e.target.value})} /></FormField>
                  <div className="sm:col-span-2"><FormField label="Address"><input className={inp} value={form.address ?? ""} onChange={e => setForm({...form, address: e.target.value})} /></FormField></div>
                  <div className="sm:col-span-2"><FormField label="Admin Notes (private)"><textarea rows={3} className={inp} value={form.admin_notes ?? ""} onChange={e => setForm({...form, admin_notes: e.target.value})} /></FormField></div>
                </div>
                <div className="flex justify-end gap-3 mt-5">
                  <button className={btn.ghost} onClick={() => setEditing(null)}>Cancel</button>
                  <button className={btn.primary} onClick={save}>Save Changes</button>
                </div>
              </div>
            </div>
          )}
          {loading ? <p className="text-gray-400 text-center py-12">Loading…</p> : (
            <div className="bg-white rounded-lg border border-rule overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-mist text-xs text-gray-500 uppercase">
                  <tr>
                    <th className="px-4 py-3 text-left">Member #</th>
                    <th className="px-4 py-3 text-left">Name</th>
                    <th className="px-4 py-3 text-left hidden md:table-cell">Phone</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-left"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {filtered.map(m => (
                    <tr key={m.id} className="hover:bg-mist/50 cursor-pointer" onClick={() => setViewing(m.id)} title="View details">
                      <td className="px-4 py-3 font-mono text-xs text-gray-500">{m.member_number}</td>
                      <td className="px-4 py-3 font-medium text-ink">
                        <div className="flex items-center gap-2">
                          {m.profile_photo_path
                            ? <img src={m.profile_photo_path} alt="" className="w-7 h-7 rounded-full object-cover" />
                            : <div className="w-7 h-7 rounded-full bg-rule grid place-items-center text-gray-400 text-xs">?</div>}
                          {m.full_name}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-gray-600 hidden md:table-cell whitespace-nowrap">{m.phone ?? "—"}</td>
                      <td className="px-4 py-3"><Badge label={m.membership_status} colour={STATUS_BADGE[m.membership_status] ?? "bg-gray-100 text-gray-500"} /></td>
                      <td className="px-4 py-3 whitespace-nowrap" onClick={e => e.stopPropagation()}>
                        <button onClick={() => openEdit(m)} className="text-xs text-royal hover:underline mr-3">Edit</button>
                        <button onClick={() => makeLogin(m)} disabled={loginBusy === m.id} className="text-xs text-ember hover:underline disabled:opacity-50">
                          {loginBusy === m.id ? "…" : m.has_login ? "Reset password" : "Create login"}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && <tr><td colSpan={5} className="text-center py-8 text-gray-400">No members found.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === "add" && (
        <div className="space-y-8">
          <section className="bg-white border border-rule rounded-lg p-6">
            <h3 className="font-display text-lg text-ink mb-1">Invite a Member by Email</h3>
            <p className="text-sm text-gray-500 mb-5">Creates the member record and sends an invite email with a login link.</p>
            {inviteDone && <div className="mb-4 rounded border border-green-200 bg-green-50 text-green-800 text-sm px-4 py-3">{inviteDone}</div>}
            {inviteErr && <div className="mb-4 rounded border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-3">{inviteErr}</div>}
            <form onSubmit={handleInvite} className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2"><FormField label="Full Name *"><input required className={inp} value={inviteForm.full_name} onChange={e => { setInviteDone(false); setInviteForm({...inviteForm, full_name: e.target.value}); }} /></FormField></div>
              <FormField label="Email Address *"><input required type="email" className={inp} value={inviteForm.email} onChange={e => { setInviteDone(false); setInviteForm({...inviteForm, email: e.target.value}); }} /></FormField>
              <FormField label="Display Name"><input className={inp} value={inviteForm.preferred_display_name} onChange={e => setInviteForm({...inviteForm, preferred_display_name: e.target.value})} /></FormField>
              <FormField label="Phone"><input className={inp} value={inviteForm.phone} onChange={e => setInviteForm({...inviteForm, phone: e.target.value})} /></FormField>
              <div className="sm:col-span-2 flex justify-end"><button type="submit" className={btn.primary}>Send Invite Email</button></div>
            </form>
          </section>
          <section className="bg-white border border-rule rounded-lg p-6">
            <h3 className="font-display text-lg text-ink mb-1">Add Member Manually</h3>
            <p className="text-sm text-gray-500 mb-5">Creates a member record. Tick the box to also generate a login you can send them yourself (WhatsApp, email or copy).</p>
            {addErr && <div className="mb-4 rounded border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-3">{addErr}</div>}
            <form onSubmit={handleAdd} className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2"><FormField label="Full Name *"><input required className={inp} value={addForm.full_name} onChange={e => { setAddErr(""); setAddForm({...addForm, full_name: e.target.value}); }} /></FormField></div>
              <FormField label="Display Name"><input className={inp} value={addForm.preferred_display_name} onChange={e => setAddForm({...addForm, preferred_display_name: e.target.value})} /></FormField>
              <FormField label="Status">
                <select className={`${inp} bg-white`} value={addForm.membership_status} onChange={e => setAddForm({...addForm, membership_status: e.target.value})}>
                  {["active","pending","inactive","transferred","deceased"].map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </FormField>
              <FormField label="Email"><input type="email" className={inp} value={addForm.email} onChange={e => setAddForm({...addForm, email: e.target.value})} /></FormField>
              <FormField label="Phone"><input className={inp} value={addForm.phone} onChange={e => setAddForm({...addForm, phone: e.target.value})} /></FormField>
              <FormField label="Date of Birth"><input type="date" className={inp} value={addForm.date_of_birth} onChange={e => setAddForm({...addForm, date_of_birth: e.target.value})} /></FormField>
              <FormField label="Date Joined"><input type="date" className={inp} value={addForm.date_joined} onChange={e => setAddForm({...addForm, date_joined: e.target.value})} /></FormField>
              <label className="sm:col-span-2 flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={addWithLogin} onChange={e => setAddWithLogin(e.target.checked)} />
                Generate login details (email + temporary password)
              </label>
              <div className="sm:col-span-2 flex justify-end gap-3">
                <button type="button" className={btn.ghost} onClick={() => setAddForm({ full_name: "", preferred_display_name: "", email: "", phone: "", date_of_birth: "", date_joined: "", membership_status: "active" })}>Clear</button>
                <button type="submit" className={btn.primary}>Add Member</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

// ── Birthdays ─────────────────────────────────────────────────

function BirthdaysPanel({ token }: { token: string }) {
  const api = adminApi(token);
  const [data, setData] = useState<any>(null);

  useEffect(() => { api.birthdayOverview().then(setData).catch(() => {}); }, []);

  if (!data) return <p className="text-gray-400 text-center py-12">Loading…</p>;

  const celebrants = [...toArray(data.today), ...toArray(data.this_month)];
  return (
    <div>
      <h2 className="font-display text-2xl text-ink mb-4">Birthdays — This Month</h2>
      {data.today?.length > 0 && (
        <div className="mb-4 rounded border border-gold/40 bg-gold/10 text-yellow-800 text-sm px-4 py-3">
          🎂 {data.today.length} birthday{data.today.length > 1 ? "s" : ""} today!
        </div>
      )}
      <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
        {celebrants.map((c: any) => (
          <div key={c.id} className="bg-white rounded-lg border border-rule p-3 flex items-center gap-3">
            {c.photo_path
              ? <img src={c.photo_path} alt="" className="w-10 h-10 rounded-full object-cover shrink-0" />
              : <div className="w-10 h-10 rounded-full bg-rule grid place-items-center text-gray-400 shrink-0">?</div>}
            <div className="min-w-0">
              <p className="font-medium text-ink text-sm truncate">{c.display_name}</p>
              {c.department && <p className="text-xs text-gray-500 truncate">{c.department}</p>}
              {c.date && <p className="text-xs text-royal">{new Date(c.date + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</p>}
              {c.is_today && <span className="text-xs bg-gold/20 text-yellow-800 px-1.5 py-0.5 rounded-full">🎂 Today</span>}
            </div>
          </div>
        ))}
        {celebrants.length === 0 && <p className="text-gray-400 sm:col-span-3 text-center py-8">No birthdays this month.</p>}
      </div>
      {data.missing_birth_date?.length > 0 && (
        <div className="mt-6">
          <p className="text-sm font-semibold text-gray-500 mb-2">{data.missing_birth_date.length} active members missing date of birth</p>
        </div>
      )}
    </div>
  );
}

// ── Registrations ─────────────────────────────────────────────

function RegistrationsPanel({ token }: { token: string }) {
  const api = adminApi(token);
  const [regs, setRegs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");

  useEffect(() => { load(); }, []);
  async function load() {
    setLoading(true);
    try { setRegs(toArray(await api.pendingRegistrations())); }
    catch { setRegs([]); } finally { setLoading(false); }
  }

  async function approve(id: string) { await api.approveRegistration(id); setToast("Registration approved."); load(); }
  async function reject(id: string) { await api.rejectRegistration(id); setToast("Registration rejected."); load(); }

  return (
    <div>
      {toast && <Toast msg={toast} onDone={() => setToast("")} />}
      <h2 className="font-display text-2xl text-ink mb-4">Pending Registrations</h2>
      {loading ? <p className="text-gray-400 text-center py-12">Loading…</p> : (
        <>
          {regs.length === 0 && <div className="text-center py-12 text-gray-400">No pending registrations.</div>}
          <div className="space-y-3">
            {regs.map((r: any) => {
              const p = r.payload ?? r;
              return (
                <div key={r.id} className="bg-white rounded-lg border border-rule p-4 flex flex-col sm:flex-row justify-between gap-4">
                  <div>
                    <p className="font-medium text-ink">{p.full_name}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{p.email ?? "—"} · {p.phone ?? "—"}</p>
                    <p className="text-xs text-gray-400 mt-1">{new Date(r.created_at).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}</p>
                  </div>
                  <div className="flex gap-2 shrink-0 items-start">
                    <button className={btn.green} onClick={() => approve(r.id)}>Approve</button>
                    <button className={btn.red} onClick={() => reject(r.id)}>Reject</button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// ── Photo Approvals ───────────────────────────────────────────

function PhotosPanel({ token }: { token: string }) {
  const api = adminApi(token);
  const [photos, setPhotos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");

  useEffect(() => { load(); }, []);
  async function load() {
    setLoading(true);
    try { setPhotos(toArray(await api.pendingPhotos())); }
    catch { setPhotos([]); } finally { setLoading(false); }
  }

  async function approve(id: string) { await api.reviewPhoto(id, true); setToast("Photo approved."); load(); }
  async function reject(id: string) { await api.reviewPhoto(id, false); setToast("Photo rejected."); load(); }

  return (
    <div>
      {toast && <Toast msg={toast} onDone={() => setToast("")} />}
      <h2 className="font-display text-2xl text-ink mb-4">Photo Submissions</h2>
      {loading ? <p className="text-gray-400 text-center py-12">Loading…</p> : (
        <>
          {photos.length === 0 && <div className="text-center py-12 text-gray-400">No pending photos.</div>}
          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
            {photos.map((p: any) => (
              <div key={p.id} className="bg-white rounded-lg border border-rule overflow-hidden">
                <img src={p.file_path} alt="" className="w-full aspect-square object-cover" />
                <div className="p-3">
                  <p className="font-medium text-ink text-sm">{p.full_name}</p>
                  <p className="text-xs text-gray-400 mt-1">{new Date(p.submitted_at).toLocaleDateString("en-NG")}</p>
                  <div className="flex gap-2 mt-2">
                    <button className={`flex-1 ${btn.green}`} onClick={() => approve(p.id)}>Approve</button>
                    <button className={`flex-1 ${btn.red}`} onClick={() => reject(p.id)}>Reject</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ── Activities ────────────────────────────────────────────────

const ACT_STATUS_BADGE: Record<string, string> = {
  published: "bg-green-100 text-green-800", scheduled: "bg-blue-100 text-blue-800",
  draft: "bg-gray-100 text-gray-500", completed: "bg-gray-200 text-gray-600",
  cancelled: "bg-red-100 text-red-700",
};

function ActivitiesPanel({ token }: { token: string }) {
  const api = adminApi(token);
  const [acts, setActs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<any>({});
  const [toast, setToast] = useState("");

  const BLANK = { activity_title: "", start_at: "", end_at: "", venue: "", description: "", occurrence_status: "scheduled", registration_required: false, registration_deadline: "" };

  useEffect(() => { load(); }, []);
  async function load() {
    setLoading(true);
    try { setActs(toArray(await api.activities())); }
    catch { setActs([]); } finally { setLoading(false); }
  }

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((f: any) => ({ ...f, [k]: e.target.value }));

  function openNew() { setEditing(null); setForm({ ...BLANK }); setShowForm(true); }
  function openEdit(a: any) {
    setEditing(a);
    setForm({ activity_title: a.activity_title, start_at: a.start_at?.slice(0, 16), end_at: a.end_at?.slice(0, 16) ?? "", venue: a.venue ?? "", description: a.description ?? "", occurrence_status: a.occurrence_status, registration_required: a.registration_required, registration_deadline: a.registration_deadline?.slice(0, 16) ?? "" });
    setShowForm(true);
  }

  async function save() {
    try {
      if (editing) {
        await api.updateOccurrence(editing.id, { title: form.activity_title, start_at: form.start_at, end_at: form.end_at || null, venue: form.venue || null, description: form.description || null, occurrence_status: form.occurrence_status, registration_required: form.registration_required, registration_deadline: form.registration_deadline || null });
        setToast("Activity updated.");
      } else {
        const series = await api.createSeries({ title: form.activity_title, description: form.description || null });
        await api.createOccurrence({ activity_id: series.id, title: null, start_at: form.start_at, end_at: form.end_at || null, venue: form.venue || null, description: form.description || null, occurrence_status: form.occurrence_status, registration_required: form.registration_required, registration_deadline: form.registration_deadline || null });
        setToast("Activity created.");
      }
      setShowForm(false); setEditing(null); load();
    } catch { setToast("Failed to save."); }
  }

  async function publish(id: string) { await api.publishOccurrence(id); setToast("Published."); load(); }
  async function changeStatus(id: string, status: string) { await api.updateOccurrence(id, { occurrence_status: status }); setToast(`Marked as ${status}.`); load(); }

  return (
    <div>
      {toast && <Toast msg={toast} onDone={() => setToast("")} />}
      <div className="flex items-center justify-between mb-6">
        <h2 className="font-display text-2xl text-ink">Activities</h2>
        <button className={btn.primary} onClick={openNew}>+ New Activity</button>
      </div>
      {showForm && (
        <div className="fixed inset-0 z-40 bg-black/40 overflow-y-auto p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg mx-auto p-6 my-8">
            <h3 className="font-display text-lg text-ink mb-4">{editing ? "Edit Activity" : "New Activity"}</h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2"><FormField label="Title *"><input className={inp} value={form.activity_title} onChange={set("activity_title")} /></FormField></div>
              <FormField label="Start *"><input type="datetime-local" className={inp} value={form.start_at} onChange={set("start_at")} /></FormField>
              <FormField label="End"><input type="datetime-local" className={inp} value={form.end_at} onChange={set("end_at")} /></FormField>
              <FormField label="Venue"><input className={inp} value={form.venue} onChange={set("venue")} /></FormField>
              <FormField label="Status">
                <select className={`${inp} bg-white`} value={form.occurrence_status} onChange={set("occurrence_status")}>
                  <option value="draft">Draft</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="published">Published</option>
                </select>
              </FormField>
              <div className="sm:col-span-2"><FormField label="Description"><textarea className={`${inp} resize-none`} rows={3} value={form.description} onChange={set("description")} /></FormField></div>
            </div>
            <div className="flex justify-end gap-3 mt-5">
              <button className={btn.ghost} onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</button>
              <button className={btn.primary} onClick={save}>{editing ? "Save" : "Create"}</button>
            </div>
          </div>
        </div>
      )}
      {loading ? <p className="text-gray-400 text-center py-12">Loading…</p> : (
        <div className="space-y-3">
          {acts.map((a: any) => (
            <div key={a.id} className="bg-white border border-rule rounded-lg p-4 flex flex-col sm:flex-row gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-medium text-ink">{a.activity_title}</p>
                  <Badge label={a.occurrence_status} colour={ACT_STATUS_BADGE[a.occurrence_status] ?? "bg-gray-100 text-gray-500"} />
                </div>
                <p className="text-xs text-gray-500 mt-1">{new Date(a.start_at).toLocaleString("en-NG", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}{a.venue && ` · ${a.venue}`}</p>
              </div>
              <div className="flex gap-2 shrink-0 flex-wrap items-start">
                <button className={`${btn.ghost} !text-xs !px-3 !py-1.5`} onClick={() => openEdit(a)}>Edit</button>
                {a.occurrence_status !== "published" && <button className={btn.green} onClick={() => publish(a.id)}>Publish</button>}
                {a.occurrence_status === "published" && <button className={btn.yellow} onClick={() => changeStatus(a.id, "draft")}>Unpublish</button>}
                {a.occurrence_status !== "cancelled" && <button className={btn.red} onClick={() => changeStatus(a.id, "cancelled")}>Cancel</button>}
              </div>
            </div>
          ))}
          {acts.length === 0 && <div className="text-center py-12 text-gray-400">No activities yet.</div>}
        </div>
      )}
    </div>
  );
}

// ── Video + thumbnail upload (Monthly Word & Prayer, Sermons) ──

/** Upload fields for a video and its thumbnail. Files go straight to Supabase
 *  Storage; the resulting public URLs are written into form.video_url / form.thumbnail_path. */
function MediaFields({ token, form, setForm, onBusy, onError }: {
  token: string; form: any; setForm: (fn: (f: any) => any) => void;
  onBusy: (busy: boolean) => void; onError: (msg: string) => void;
}) {
  const [progress, setProgress] = useState<{ video_url?: number | null; thumbnail_path?: number | null }>({});
  const busy = progress.video_url != null || progress.thumbnail_path != null;

  async function upload(field: "video_url" | "thumbnail_path", file: File | undefined) {
    if (!file) return;
    setProgress(p => ({ ...p, [field]: 0 })); onBusy(true);
    try {
      const url = await uploadFile(token, field === "video_url" ? "video" : "thumbnail", file,
        pct => setProgress(p => ({ ...p, [field]: pct })));
      setForm((f: any) => ({ ...f, [field]: url }));
    } catch (err: any) { onError(err.message ?? "Upload failed."); }
    finally { setProgress(p => ({ ...p, [field]: null })); onBusy(false); }
  }

  return (
    <>
      <div className="sm:col-span-2">
        <FormField label="Video">
          {form.video_url && (
            <div className="mb-2">
              <div className="aspect-video w-full max-w-md rounded overflow-hidden bg-black">
                <VideoPlayer url={form.video_url} title="Preview" />
              </div>
              <button type="button" className="text-xs text-red-500 hover:underline mt-1" onClick={() => setForm((f: any) => ({ ...f, video_url: "" }))}>Remove video</button>
            </div>
          )}
          <input
            type="url"
            disabled={busy}
            placeholder="Paste a YouTube, Vimeo, Facebook or Google Drive link"
            className="w-full rounded border border-rule px-3 py-2 text-sm mb-2"
            value={isVideoFile(form.video_url) ? "" : (form.video_url ?? "")}
            onChange={e => setForm((f: any) => ({ ...f, video_url: e.target.value.trim() }))}
          />
          <p className="text-xs text-gray-500 mb-1">…or upload a video file:</p>
          <input type="file" accept="video/*" disabled={busy} className="text-sm" onChange={e => upload("video_url", e.target.files?.[0])} />
          {progress.video_url != null && <p className="text-xs text-royal mt-1">Uploading… {progress.video_url}%</p>}
        </FormField>
      </div>
      <div className="sm:col-span-2">
        <FormField label="Thumbnail Image">
          {form.thumbnail_path && <img src={form.thumbnail_path} alt="" className="w-32 aspect-video object-cover rounded mb-2" />}
          <input type="file" accept="image/*" disabled={busy} className="text-sm" onChange={e => upload("thumbnail_path", e.target.files?.[0])} />
          {progress.thumbnail_path != null && <p className="text-xs text-royal mt-1">Uploading… {progress.thumbnail_path}%</p>}
        </FormField>
      </div>
    </>
  );
}

// ── Monthly Word ──────────────────────────────────────────────

function MonthlyWordPanel({ token }: { token: string }) {
  const api = adminApi(token);
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<any>({});
  const [toast, setToast] = useState("");
  const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const BLANK = { title: "", pastor_name: "", month: "", year: "", video_url: "", thumbnail_path: "", scripture_reference: "", message_description: "", prayer_focus: "", prayer_points: "" };
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((f: any) => ({ ...f, [k]: e.target.value }));
  const [uploading, setUploading] = useState(false);

  useEffect(() => { load(); }, []);
  async function load() {
    setLoading(true);
    try { setList(toArray(await api.monthlyWordList())); }
    catch { setList([]); } finally { setLoading(false); }
  }

  function openNew() { setEditing(null); setForm({ ...BLANK }); setShowForm(true); }
  function openEdit(m: any) {
    setEditing(m);
    setForm({ title: m.title, pastor_name: m.pastor_name ?? "", month: String(m.month), year: String(m.year), video_url: m.video_url ?? "", thumbnail_path: m.thumbnail_path ?? "", scripture_reference: m.scripture_reference ?? "", message_description: m.message_description ?? "", prayer_focus: m.prayer_focus ?? "", prayer_points: (m.prayer_points ?? []).join("\n") });
    setShowForm(true);
  }

  async function save() {
    // When editing, send "" (not null) for a removed video/thumbnail: the backend skips nulls on update.
    const clear = editing ? "" : null;
    const payload = { title: form.title, pastor_name: form.pastor_name || null, month: parseInt(form.month), year: parseInt(form.year), video_url: form.video_url || clear, thumbnail_path: form.thumbnail_path || clear, scripture_reference: form.scripture_reference || null, message_description: form.message_description || null, prayer_focus: form.prayer_focus || null, prayer_points: form.prayer_points ? form.prayer_points.split("\n").filter(Boolean) : [], publication_status: "published" };
    try {
      if (editing) { await api.updateMonthlyWord(editing.id, payload); setToast("Updated."); }
      else { await api.createMonthlyWord(payload); setToast("Created."); }
      setShowForm(false); setEditing(null); load();
    } catch { setToast("Failed to save."); }
  }

  return (
    <div>
      {toast && <Toast msg={toast} onDone={() => setToast("")} />}
      <div className="flex items-center justify-between mb-6">
        <h2 className="font-display text-2xl text-ink">Monthly Word</h2>
        <button className={btn.primary} onClick={openNew}>+ New Entry</button>
      </div>
      {showForm && (
        <div className="fixed inset-0 z-40 bg-black/40 overflow-y-auto p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg mx-auto p-6 my-8">
            <h3 className="font-display text-lg text-ink mb-4">{editing ? "Edit Monthly Word" : "New Monthly Word"}</h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2"><FormField label="Title *"><input className={inp} value={form.title} onChange={set("title")} /></FormField></div>
              <FormField label="Pastor"><input className={inp} value={form.pastor_name} onChange={set("pastor_name")} /></FormField>
              <FormField label="Month *">
                <select className={`${inp} bg-white`} value={form.month} onChange={set("month")}>
                  <option value="">Select…</option>
                  {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
              </FormField>
              <FormField label="Year *"><input type="number" className={inp} placeholder="2026" value={form.year} onChange={set("year")} /></FormField>
              <div className="sm:col-span-2"><FormField label="Scripture Reference"><input className={inp} value={form.scripture_reference} onChange={set("scripture_reference")} /></FormField></div>
              <MediaFields token={token} form={form} setForm={setForm} onBusy={setUploading} onError={setToast} />
              <div className="sm:col-span-2"><FormField label="Message Description"><textarea className={`${inp} resize-none`} rows={4} value={form.message_description} onChange={set("message_description")} /></FormField></div>
              <div className="sm:col-span-2"><FormField label="Prayer Focus"><textarea className={`${inp} resize-none`} rows={2} value={form.prayer_focus} onChange={set("prayer_focus")} /></FormField></div>
              <div className="sm:col-span-2"><FormField label="Prayer Points (one per line)"><textarea className={`${inp} resize-none`} rows={4} value={form.prayer_points} onChange={set("prayer_points")} /></FormField></div>
            </div>
            <div className="flex justify-end gap-3 mt-5">
              <button className={btn.ghost} onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</button>
              <button className={btn.primary} onClick={save} disabled={uploading}>{uploading ? "Uploading…" : editing ? "Save" : "Create"}</button>
            </div>
          </div>
        </div>
      )}
      {loading ? <p className="text-gray-400 text-center py-12">Loading…</p> : (
        <div className="space-y-3">
          {list.map((m: any) => (
            <div key={m.id} className="bg-white rounded-lg border border-rule p-4 flex items-start gap-4">
              {m.thumbnail_path && <img src={m.thumbnail_path} alt="" className="w-20 aspect-video object-cover rounded shrink-0 hidden sm:block" />}
              <div className="flex-1 min-w-0">
                <p className="font-medium text-ink">{m.title}</p>
                <p className="text-xs text-gray-500 mt-0.5">{MONTHS[(m.month ?? 1) - 1]} {m.year} · {m.pastor_name ?? "—"}</p>
                {m.scripture_reference && <p className="text-xs text-royal mt-0.5">{m.scripture_reference}</p>}
              </div>
              <button className="text-xs text-royal hover:underline shrink-0" onClick={() => openEdit(m)}>Edit</button>
            </div>
          ))}
          {list.length === 0 && <div className="text-center py-12 text-gray-400">No entries yet.</div>}
        </div>
      )}
    </div>
  );
}

// ── Sermons ───────────────────────────────────────────────────

const SER_STATUS_BADGE: Record<string, string> = {
  published: "bg-green-100 text-green-800", draft: "bg-gray-100 text-gray-500", archived: "bg-gray-200 text-gray-600",
};

function SermonsPanel({ token }: { token: string }) {
  const api = adminApi(token);
  const [sermons, setSermons] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<any>({});
  const [toast, setToast] = useState("");
  const BLANK = { title: "", preacher_name: "", sermon_date: "", scripture_reference: "", category: "", description: "", video_url: "", audio_url: "", thumbnail_path: "", publication_status: "draft" };
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((f: any) => ({ ...f, [k]: e.target.value }));
  const [uploading, setUploading] = useState(false);

  useEffect(() => { load(); }, []);
  async function load() {
    setLoading(true);
    try { setSermons(toArray(await api.sermonList())); }
    catch { setSermons([]); } finally { setLoading(false); }
  }

  function openNew() { setEditing(null); setForm({ ...BLANK }); setShowForm(true); }
  function openEdit(s: any) { setEditing(s); setForm({ title: s.title, preacher_name: s.preacher_name ?? "", sermon_date: s.sermon_date ?? "", scripture_reference: s.scripture_reference ?? "", category: s.category ?? "", description: s.description ?? "", video_url: s.video_url ?? "", audio_url: s.audio_url ?? "", thumbnail_path: s.thumbnail_path ?? "", publication_status: s.publication_status }); setShowForm(true); }

  async function save() {
    // When editing, send "" (not null) for a removed video/thumbnail: the backend skips nulls on update.
    const clear = editing ? "" : null;
    const payload = { ...form, preacher_name: form.preacher_name || null, sermon_date: form.sermon_date || null, scripture_reference: form.scripture_reference || null, category: form.category || null, description: form.description || null, video_url: form.video_url || clear, audio_url: form.audio_url || null, thumbnail_path: form.thumbnail_path || clear };
    try {
      if (editing) { await api.updateSermon(editing.id, payload); setToast("Sermon updated."); }
      else { await api.createSermon(payload); setToast("Sermon created."); }
      setShowForm(false); setEditing(null); load();
    } catch { setToast("Failed to save."); }
  }

  async function archive(id: string) { await api.archiveSermon(id); setToast("Archived."); load(); }

  return (
    <div>
      {toast && <Toast msg={toast} onDone={() => setToast("")} />}
      <div className="flex items-center justify-between mb-6">
        <h2 className="font-display text-2xl text-ink">Sermons</h2>
        <button className={btn.primary} onClick={openNew}>+ New Sermon</button>
      </div>
      {showForm && (
        <div className="fixed inset-0 z-40 bg-black/40 overflow-y-auto p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg mx-auto p-6 my-8">
            <h3 className="font-display text-lg text-ink mb-4">{editing ? "Edit Sermon" : "New Sermon"}</h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2"><FormField label="Title *"><input className={inp} value={form.title} onChange={set("title")} /></FormField></div>
              <FormField label="Preacher"><input className={inp} value={form.preacher_name} onChange={set("preacher_name")} /></FormField>
              <FormField label="Date"><input type="date" className={inp} value={form.sermon_date} onChange={set("sermon_date")} /></FormField>
              <div className="sm:col-span-2"><FormField label="Scripture Reference"><input className={inp} value={form.scripture_reference} onChange={set("scripture_reference")} /></FormField></div>
              <FormField label="Category"><input className={inp} value={form.category} onChange={set("category")} /></FormField>
              <FormField label="Status">
                <select className={`${inp} bg-white`} value={form.publication_status} onChange={set("publication_status")}>
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </FormField>
              <MediaFields token={token} form={form} setForm={setForm} onBusy={setUploading} onError={setToast} />
              <div className="sm:col-span-2"><FormField label="Audio URL"><input className={inp} value={form.audio_url} onChange={set("audio_url")} /></FormField></div>
              <div className="sm:col-span-2"><FormField label="Description"><textarea className={`${inp} resize-none`} rows={3} value={form.description} onChange={set("description")} /></FormField></div>
            </div>
            <div className="flex justify-end gap-3 mt-5">
              <button className={btn.ghost} onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</button>
              <button className={btn.primary} onClick={save} disabled={uploading}>{uploading ? "Uploading…" : editing ? "Save" : "Create"}</button>
            </div>
          </div>
        </div>
      )}
      {loading ? <p className="text-gray-400 text-center py-12">Loading…</p> : (
        <div className="space-y-3">
          {sermons.map((s: any) => (
            <div key={s.id} className="bg-white border border-rule rounded-lg p-4 flex gap-4 items-start">
              {s.thumbnail_path && <img src={s.thumbnail_path} alt="" className="w-20 aspect-video object-cover rounded shrink-0 hidden sm:block" />}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-medium text-ink">{s.title}</p>
                  <Badge label={s.publication_status} colour={SER_STATUS_BADGE[s.publication_status] ?? "bg-gray-100 text-gray-500"} />
                </div>
                <p className="text-xs text-gray-500 mt-0.5">{s.preacher_name ?? "—"} · {s.sermon_date ?? "—"}</p>
                {s.scripture_reference && <p className="text-xs text-royal mt-0.5">{s.scripture_reference}</p>}
              </div>
              <div className="flex gap-2 shrink-0">
                <button className="text-xs text-royal hover:underline" onClick={() => openEdit(s)}>Edit</button>
                {s.publication_status !== "archived" && <button className="text-xs text-red-500 hover:underline" onClick={() => archive(s.id)}>Archive</button>}
              </div>
            </div>
          ))}
          {sermons.length === 0 && <div className="text-center py-12 text-gray-400">No sermons yet.</div>}
        </div>
      )}
    </div>
  );
}

// ── Gallery ───────────────────────────────────────────────────

function GalleryPanel({ token }: { token: string }) {
  const api = adminApi(token);
  const [albums, setAlbums] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<any | null>(null);     // album being viewed
  const [photos, setPhotos] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", album_date: new Date().toISOString().slice(0, 10), description: "" });
  const [status, setStatus] = useState("");                // upload progress text
  const [toast, setToast] = useState("");

  useEffect(() => { load(); }, []);
  async function load() {
    setLoading(true);
    try { setAlbums(toArray(await api.galleryAlbums())); }
    catch { setAlbums([]); } finally { setLoading(false); }
  }
  async function openAlbum(a: any) {
    setOpen(a); setPhotos([]);
    try { setPhotos(toArray(await api.galleryAlbumMedia(a.id))); } catch { setPhotos([]); }
  }

  async function createAlbum() {
    if (!form.title.trim()) { setToast("Album title is required."); return; }
    try {
      const { id } = await api.createAlbum({ title: form.title, album_date: form.album_date || null, description: form.description || null });
      setShowForm(false); setForm({ ...form, title: "", description: "" });
      await load();
      openAlbum({ id, title: form.title });
    } catch (err: any) { setToast(err.message ?? "Could not create album."); }
  }

  /** Upload every picked image to Storage, then save them all to the album. */
  async function uploadPhotos(files: FileList | null) {
    if (!files?.length || !open) return;
    const list = Array.from(files);
    const urls: string[] = [];
    try {
      for (let i = 0; i < list.length; i++) {
        setStatus(`Uploading ${i + 1} of ${list.length}…`);
        urls.push(await uploadFile(token, "gallery", list[i]));
      }
    } catch (err: any) {
      setToast(`${err.message ?? "Upload failed"} — saving the ${urls.length} that uploaded.`);
    }
    if (urls.length) {
      try { await api.addAlbumPhotos(open.id, urls); setToast(`${urls.length} photo(s) added.`); }
      catch (err: any) { setToast(err.message ?? "Could not save photos."); }
    }
    setStatus(""); openAlbum(open); load();
  }

  async function remove(id: string) {
    if (!confirm("Remove this photo from the gallery?")) return;
    try { await api.removeMedia(id); setPhotos(ps => ps.filter(p => p.id !== id)); load(); }
    catch (err: any) { setToast(err.message ?? "Could not remove."); }
  }

  return (
    <div>
      {toast && <Toast msg={toast} onDone={() => setToast("")} />}
      <div className="flex items-center justify-between mb-6">
        <h2 className="font-display text-2xl text-ink">
          {open ? <><button className="text-royal hover:underline mr-2" onClick={() => setOpen(null)}>Gallery</button>/ {open.title}</> : "Gallery"}
        </h2>
        {!open && <button className={btn.primary} onClick={() => setShowForm(true)}>+ New Album</button>}
        {open && (
          <label className={`${btn.primary} cursor-pointer ${status ? "opacity-60 pointer-events-none" : ""}`}>
            {status || "+ Upload Photos"}
            <input type="file" accept="image/*" multiple hidden onChange={e => { uploadPhotos(e.target.files); e.target.value = ""; }} />
          </label>
        )}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-40 bg-black/40 grid place-items-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
            <h3 className="font-display text-lg text-ink mb-4">New Album</h3>
            <div className="grid gap-4">
              <FormField label="Title *"><input className={inp} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></FormField>
              <FormField label="Date"><input type="date" className={inp} value={form.album_date} onChange={e => setForm({ ...form, album_date: e.target.value })} /></FormField>
              <FormField label="Description"><textarea className={`${inp} resize-none`} rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></FormField>
            </div>
            <div className="flex justify-end gap-3 mt-5">
              <button className={btn.ghost} onClick={() => setShowForm(false)}>Cancel</button>
              <button className={btn.primary} onClick={createAlbum}>Create</button>
            </div>
          </div>
        </div>
      )}

      {open ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {photos.map(p => (
            <div key={p.id} className="relative group">
              <img src={p.file_path} alt={p.caption ?? ""} className="w-full aspect-square object-cover rounded" />
              <button onClick={() => remove(p.id)}
                className="absolute top-1 right-1 bg-white/90 text-red-600 text-xs rounded px-2 py-0.5 opacity-0 group-hover:opacity-100">Remove</button>
            </div>
          ))}
          {photos.length === 0 && <p className="col-span-full text-center py-12 text-gray-400">No photos yet. Use “Upload Photos”.</p>}
        </div>
      ) : loading ? <p className="text-gray-400 text-center py-12">Loading…</p> : (
        <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
          {albums.map(a => (
            <button key={a.id} onClick={() => openAlbum(a)} className="text-left bg-white rounded-lg border border-rule overflow-hidden hover:shadow">
              <div className="aspect-video bg-mist">
                {a.cover_image_path
                  ? <img src={a.cover_image_path} alt="" className="w-full h-full object-cover" />
                  : <div className="w-full h-full grid place-items-center text-3xl text-gray-300">📷</div>}
              </div>
              <div className="p-3">
                <p className="font-medium text-ink line-clamp-1">{a.title}</p>
                <p className="text-xs text-gray-500">{a.album_date ?? "—"} · {a.media_count} photo{a.media_count !== 1 ? "s" : ""}</p>
              </div>
            </button>
          ))}
          {albums.length === 0 && <p className="sm:col-span-3 text-center py-12 text-gray-400">No albums yet.</p>}
        </div>
      )}
    </div>
  );
}

// ── Announcements ─────────────────────────────────────────────

const ANN_STATUS_BADGE: Record<string, string> = {
  published: "bg-green-100 text-green-800", draft: "bg-yellow-100 text-yellow-800", expired: "bg-gray-100 text-gray-500",
};

function AnnouncementsPanel({ token }: { token: string }) {
  const api = adminApi(token);
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<any>({});
  const [toast, setToast] = useState("");
  const BLANK = { title: "", body: "", image_path: "", expires_at: "", target_audience: "public", status: "draft" };
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((f: any) => ({ ...f, [k]: e.target.value }));

  useEffect(() => { load(); }, []);
  async function load() {
    setLoading(true);
    try { setList(toArray(await api.announcementList())); }
    catch { setList([]); } finally { setLoading(false); }
  }

  function openNew() { setEditing(null); setForm({ ...BLANK }); setShowForm(true); }
  function openEdit(a: any) { setEditing(a); setForm({ title: a.title, body: a.body, image_path: a.image_path ?? "", expires_at: a.expires_at ? a.expires_at.slice(0, 10) : "", target_audience: a.target_audience ?? "public", status: a.status }); setShowForm(true); }

  async function save() {
    const payload = { ...form, image_path: form.image_path || null, expires_at: form.expires_at || null };
    try {
      if (editing) { await api.updateAnnouncement(editing.id, payload); setToast("Updated."); }
      else { await api.createAnnouncement(payload); setToast("Created."); }
      setShowForm(false); setEditing(null); load();
    } catch { setToast("Failed to save."); }
  }

  async function toggle(a: any) {
    const newStatus = a.status === "published" ? "draft" : "published";
    await api.updateAnnouncement(a.id, { status: newStatus });
    setToast(newStatus === "published" ? "Published." : "Unpublished."); load();
  }

  return (
    <div>
      {toast && <Toast msg={toast} onDone={() => setToast("")} />}
      <div className="flex items-center justify-between mb-6">
        <h2 className="font-display text-2xl text-ink">Announcements</h2>
        <button className={btn.primary} onClick={openNew}>+ New Announcement</button>
      </div>
      {showForm && (
        <div className="fixed inset-0 z-40 bg-black/40 overflow-y-auto p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg mx-auto p-6 my-8">
            <h3 className="font-display text-lg text-ink mb-4">{editing ? "Edit Announcement" : "New Announcement"}</h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2"><FormField label="Title *"><input className={inp} value={form.title} onChange={set("title")} /></FormField></div>
              <div className="sm:col-span-2"><FormField label="Body *"><textarea className={`${inp} resize-none`} rows={5} value={form.body} onChange={set("body")} /></FormField></div>
              <div className="sm:col-span-2"><FormField label="Image URL (optional)"><input className={inp} value={form.image_path} onChange={set("image_path")} /></FormField></div>
              <FormField label="Audience">
                <select className={`${inp} bg-white`} value={form.target_audience} onChange={set("target_audience")}>
                  <option value="public">Public</option>
                  <option value="members">Members</option>
                  <option value="leadership">Leadership</option>
                </select>
              </FormField>
              <FormField label="Status">
                <select className={`${inp} bg-white`} value={form.status} onChange={set("status")}>
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </FormField>
              <div className="sm:col-span-2"><FormField label="Expires (optional)"><input type="date" className={inp} value={form.expires_at} onChange={set("expires_at")} /></FormField></div>
            </div>
            <div className="flex justify-end gap-3 mt-5">
              <button className={btn.ghost} onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</button>
              <button className={btn.primary} onClick={save}>{editing ? "Save" : "Create"}</button>
            </div>
          </div>
        </div>
      )}
      {loading ? <p className="text-gray-400 text-center py-12">Loading…</p> : (
        <div className="space-y-3">
          {list.map((a: any) => (
            <div key={a.id} className="bg-white border border-rule rounded-lg p-4 flex gap-3 items-start">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-medium text-ink">{a.title}</p>
                  <Badge label={a.status} colour={ANN_STATUS_BADGE[a.status] ?? "bg-gray-100 text-gray-500"} />
                  <span className="text-xs text-gray-400">{a.target_audience}</span>
                </div>
                <p className="text-sm text-gray-600 mt-1 line-clamp-2">{a.body}</p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button className="text-xs text-royal hover:underline" onClick={() => openEdit(a)}>Edit</button>
                <button className={`text-xs rounded px-3 py-1.5 ${a.status === "published" ? "bg-yellow-100 text-yellow-800" : "bg-green-100 text-green-800"}`} onClick={() => toggle(a)}>
                  {a.status === "published" ? "Unpublish" : "Publish"}
                </button>
              </div>
            </div>
          ))}
          {list.length === 0 && <div className="text-center py-12 text-gray-400">No announcements yet.</div>}
        </div>
      )}
    </div>
  );
}

// ── Visitors ──────────────────────────────────────────────────

function VisitorsPanel({ token }: { token: string }) {
  const api = adminApi(token);
  const [visitors, setVisitors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");

  useEffect(() => { load(); }, []);
  async function load() {
    setLoading(true);
    try { setVisitors(toArray(await api.visitors())); }
    catch { setVisitors([]); } finally { setLoading(false); }
  }

  async function updateStatus(id: string, status: string) {
    await api.updateVisitorStatus(id, status); setToast("Status updated."); load();
  }

  const STATUS_BADGE: Record<string, string> = { new: "bg-yellow-100 text-yellow-800", contacted: "bg-green-100 text-green-800", no_response: "bg-gray-100 text-gray-500", converted: "bg-blue-100 text-blue-800", closed: "bg-gray-200 text-gray-600" };

  return (
    <div>
      {toast && <Toast msg={toast} onDone={() => setToast("")} />}
      <h2 className="font-display text-2xl text-ink mb-4">Visitor Log</h2>
      {loading ? <p className="text-gray-400 text-center py-12">Loading…</p> : (
        <div className="space-y-3">
          {visitors.map((v: any) => (
            <div key={v.id} className="bg-white rounded-lg border border-rule p-4">
              <div className="flex flex-col sm:flex-row justify-between gap-3">
                <div>
                  <p className="font-medium text-ink">{v.name}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{v.email ?? "—"} · {v.phone ?? "—"}</p>
                  <p className="text-xs text-gray-500">{v.service_attended}</p>
                  <p className="text-xs text-gray-400 mt-1">{new Date(v.created_at).toLocaleDateString("en-NG")}</p>
                </div>
                <div className="flex flex-col gap-2 shrink-0 items-start sm:items-end">
                  <Badge label={(v.follow_up_status ?? "new").replace("_", " ")} colour={STATUS_BADGE[v.follow_up_status] ?? "bg-gray-100 text-gray-500"} />
                  {v.follow_up_permission && v.follow_up_status === "new" && (
                    <button className={btn.green} onClick={() => updateStatus(v.id, "contacted")}>Mark Contacted</button>
                  )}
                </div>
              </div>
            </div>
          ))}
          {visitors.length === 0 && <div className="text-center py-12 text-gray-400">No visitors yet.</div>}
        </div>
      )}
    </div>
  );
}

// ── Departments ───────────────────────────────────────────────

function DepartmentsPanel({ token }: { token: string }) {
  const api = adminApi(token);
  const [depts, setDepts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState({ name: "", description: "" });
  const [toast, setToast] = useState("");
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm(f => ({ ...f, [k]: e.target.value }));

  useEffect(() => { load(); }, []);
  async function load() {
    setLoading(true);
    try { setDepts(toArray(await api.departmentList())); }
    catch { setDepts([]); } finally { setLoading(false); }
  }

  function openNew() { setEditing(null); setForm({ name: "", description: "" }); setShowForm(true); }
  function openEdit(d: any) { setEditing(d); setForm({ name: d.name, description: d.description ?? "" }); setShowForm(true); }

  async function save() {
    try {
      if (editing) {
        await api.updateDepartment(editing.id, form.name, form.description || undefined);
        setToast("Updated.");
      } else {
        await api.createDepartment(form.name, form.description || undefined);
        setToast("Created.");
      }
      setShowForm(false); setEditing(null); load();
    } catch { setToast("Failed to save."); }
  }

  return (
    <div>
      {toast && <Toast msg={toast} onDone={() => setToast("")} />}
      <div className="flex items-center justify-between mb-6">
        <h2 className="font-display text-2xl text-ink">Departments</h2>
        <button className={btn.primary} onClick={openNew}>+ New Department</button>
      </div>
      {showForm && (
        <div className="fixed inset-0 z-40 bg-black/40 grid place-items-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
            <h3 className="font-display text-lg text-ink mb-4">{editing ? "Edit Department" : "New Department"}</h3>
            <div className="grid gap-4">
              <FormField label="Name *"><input className={inp} value={form.name} onChange={set("name")} /></FormField>
              <FormField label="Description"><textarea className={`${inp} resize-none`} rows={3} value={form.description} onChange={set("description")} /></FormField>
            </div>
            <div className="flex justify-end gap-3 mt-5">
              <button className={btn.ghost} onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</button>
              <button className={btn.primary} onClick={save}>{editing ? "Save" : "Create"}</button>
            </div>
          </div>
        </div>
      )}
      {loading ? <p className="text-gray-400 text-center py-12">Loading…</p> : (
        <div className="grid sm:grid-cols-2 gap-4">
          {depts.map((d: any) => (
            <div key={d.id} className="bg-white rounded-lg border border-rule p-4">
              <div className="flex justify-between items-start gap-2">
                <div>
                  <p className="font-semibold text-ink">{d.name}</p>
                  {d.leader_name && <p className="text-xs text-royal mt-0.5">Leader: {d.leader_name}</p>}
                  {d.description && <p className="text-sm text-gray-600 mt-2">{d.description}</p>}
                  {d.member_count != null && <p className="text-xs text-gray-400 mt-1">{d.member_count} members</p>}
                </div>
                <button className="text-xs text-royal hover:underline shrink-0" onClick={() => openEdit(d)}>Edit</button>
              </div>
            </div>
          ))}
          {depts.length === 0 && <div className="text-center py-12 text-gray-400 sm:col-span-2">No departments yet.</div>}
        </div>
      )}
    </div>
  );
}

// ── Edit Requests ─────────────────────────────────────────────

function EditRequestsPanel({ token }: { token: string }) {
  const api = adminApi(token);
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");
  const [statusFilter, setStatusFilter] = useState("pending");

  useEffect(() => { load(); }, [statusFilter]);

  async function load() {
    setLoading(true);
    try { setRequests(toArray(await api.editRequests(statusFilter))); }
    catch { setRequests([]); } finally { setLoading(false); }
  }

  async function review(id: string, approve: boolean) {
    const notes = approve ? null : (window.prompt("Reason for rejection (optional):") ?? "");
    try {
      await api.reviewEditRequest(id, approve, notes ?? undefined);
      setToast(approve ? "Changes applied to member record." : "Request rejected."); load();
    } catch (e: any) { setToast("Error: " + e.message); }
  }

  const FIELDS: [string, string][] = [
    ["full_name", "Full Name"], ["preferred_display_name", "Display Name"],
    ["phone", "Phone"], ["email", "Email"], ["address", "Address"], ["date_of_birth", "Date of Birth"],
  ];
  const STATUS_COLOUR: Record<string, string> = { pending: "bg-yellow-100 text-yellow-800", approved: "bg-green-100 text-green-800", rejected: "bg-red-100 text-red-700" };

  return (
    <div>
      {toast && <Toast msg={toast} onDone={() => setToast("")} />}
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display text-2xl text-ink">Profile Edit Requests</h2>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="text-sm rounded border border-rule px-3 py-1.5 bg-white">
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>
      <p className="text-sm text-gray-500 mb-5">Members submit these when they want to update their own record. Approving writes the new values directly to their member profile.</p>
      {loading ? <p className="text-gray-400 text-center py-12">Loading…</p> : requests.length === 0 ? (
        <div className="bg-white border border-rule rounded-lg p-10 text-center text-gray-400">No {statusFilter} requests.</div>
      ) : (
        <div className="space-y-4">
          {requests.map((r: any) => (
            <div key={r.id} className="bg-white border border-rule rounded-lg p-5">
              <div className="flex items-start justify-between gap-4 mb-3">
                <div>
                  <p className="font-medium text-ink">{r.current_full_name}</p>
                  <p className="text-xs text-gray-400 font-mono">{r.member_number}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOUR[r.status] ?? ""}`}>{r.status}</span>
                  <span className="text-xs text-gray-400">{new Date(r.created_at).toLocaleDateString("en-NG", { day:"numeric", month:"short", year:"numeric" })}</span>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-2 mb-3">
                {FIELDS.filter(([k]) => r[k] != null).map(([k, label]) => (
                  <div key={k} className="bg-mist rounded p-2 text-xs">
                    <span className="text-gray-500 block">{label}</span>
                    <span className="font-medium text-ink">{String(r[k])}</span>
                  </div>
                ))}
              </div>
              {r.request_notes && <p className="text-xs text-gray-500 italic mb-3">Note: {r.request_notes}</p>}
              {r.review_notes && <p className="text-xs text-gray-500 mb-3">Review note: {r.review_notes}</p>}
              {r.status === "pending" && (
                <div className="flex gap-2">
                  <button onClick={() => review(r.id, true)} className="rounded bg-green-600 text-white text-sm px-4 py-1.5 font-medium">Approve Changes</button>
                  <button onClick={() => review(r.id, false)} className="rounded bg-red-100 text-red-700 text-sm px-4 py-1.5 font-medium">Reject</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Admin login form ──────────────────────────────────────────

function AdminLogin({ onAuth }: { onAuth: (token: string) => void }) {
  const [email, setEmail]     = useState("");
  const [pass, setPass]       = useState("");
  const [err, setErr]         = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setLoading(true);
    const { data, error } = await signIn(email, pass);
    if (error || !data.session) {
      setErr(error?.message ?? "Sign-in failed. Check your credentials.");
      setLoading(false); return;
    }
    localStorage.setItem("admin_session", JSON.stringify(data.session));
    onAuth(data.session.access_token);
    setLoading(false);
  }

  return (
    <div className="min-h-screen bg-mist grid place-items-center">
      <div className="bg-white border border-rule rounded-xl shadow p-8 w-full max-w-sm">
        <p className="font-display text-2xl text-ink mb-1">Church Admin</p>
        <p className="text-sm text-gray-500 mb-6">Sign in with your admin account.</p>
        {err && <div className="mb-4 rounded border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-3">{err}</div>}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Email</label>
            <input required type="email" value={email} onChange={e => setEmail(e.target.value)} className="w-full rounded border border-rule px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Password</label>
            <input required type="password" value={pass} onChange={e => setPass(e.target.value)} className="w-full rounded border border-rule px-3 py-2 text-sm" />
          </div>
          <button type="submit" disabled={loading} className="w-full rounded bg-ink text-white py-2 text-sm font-medium disabled:opacity-60">
            {loading ? "Signing in…" : "Sign In"}
          </button>
        </form>
      </div>
    </div>
  );
}

// ── Nav ───────────────────────────────────────────────────────

const NAV = [
  { key: "overview",       label: "Overview" },
  { key: "members",        label: "Members" },
  { key: "edit-requests",  label: "Edit Requests" },
  { key: "birthdays",      label: "Birthdays" },
  { key: "registrations",  label: "Registrations" },
  { key: "photos",         label: "Photo Approvals" },
  { key: "activities",     label: "Activities" },
  { key: "monthly-word",   label: "Monthly Word" },
  { key: "sermons",        label: "Sermons" },
  { key: "gallery",        label: "Gallery" },
  { key: "announcements",  label: "Announcements" },
  { key: "visitors",       label: "Visitors" },
  { key: "departments",    label: "Departments" },
];

// ── Root ──────────────────────────────────────────────────────

export default function AdminPage() {
  const [panel, setPanel]   = useState("overview");
  // Optimistically read localStorage synchronously so we skip the "Loading…" flash.
  // getTokenSync() checks expiry; if stale it returns null and we fall back to login.
  const syncToken = getTokenSync();
  const [authState, setAuthState] = useState<"loading" | "login" | "ok">(
    syncToken ? "ok" : "loading"
  );
  const [token, setToken]   = useState<string | null>(syncToken);

  useEffect(() => {
    // Verify the token against Supabase in the background, and correct state if needed.
    (async () => {
      const t = await getToken();
      if (t) { setToken(t); setAuthState("ok"); }
      else { setToken(null); setAuthState("login"); }
    })();
  }, []);

  // Keep token fresh when Supabase refreshes it
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        setAuthState("login"); setToken(null); return;
      }
      if (session) setToken(session.access_token);
    });
    return () => subscription.unsubscribe();
  }, []);

  function handleAuth(t: string) {
    setToken(t); setAuthState("ok");
  }

  async function handleSignOut() {
    await signOut();
    setToken(null); setAuthState("login");
  }

  if (authState === "loading") return <div className="min-h-screen bg-mist grid place-items-center"><p className="text-gray-400">Loading…</p></div>;
  if (authState === "login") return <AdminLogin onAuth={handleAuth} />;

  const renderPanel = () => {
    switch (panel) {
      case "overview":      return <OverviewPanel token={token!} />;
      case "members":       return <MembersPanel token={token!} />;
      case "edit-requests": return <EditRequestsPanel token={token!} />;
      case "birthdays":     return <BirthdaysPanel token={token!} />;
      case "registrations": return <RegistrationsPanel token={token!} />;
      case "photos":        return <PhotosPanel token={token!} />;
      case "activities":    return <ActivitiesPanel token={token!} />;
      case "monthly-word":  return <MonthlyWordPanel token={token!} />;
      case "sermons":       return <SermonsPanel token={token!} />;
      case "gallery":       return <GalleryPanel token={token!} />;
      case "announcements": return <AnnouncementsPanel token={token!} />;
      case "visitors":      return <VisitorsPanel token={token!} />;
      case "departments":   return <DepartmentsPanel token={token!} />;
      default: return null;
    }
  };

  return (
    <div className="min-h-screen bg-mist flex">
      <aside className="hidden md:flex flex-col w-56 bg-ink text-white shrink-0">
        <div className="px-4 py-5 border-b border-white/10">
          <p className="font-display text-lg">Church Admin</p>
        </div>
        <nav className="flex-1 overflow-y-auto py-2">
          {NAV.map(n => (
            <button key={n.key} onClick={() => setPanel(n.key)}
              className={`w-full text-left px-4 py-2.5 text-sm transition-colors ${panel === n.key ? "bg-white/15 font-semibold text-white" : "hover:bg-white/5 text-white/70"}`}>
              {n.label}
            </button>
          ))}
        </nav>
        <div className="p-4 border-t border-white/10">
          <button onClick={handleSignOut} className="text-white/60 hover:text-white text-xs underline">Sign out</button>
        </div>
      </aside>

      <div className="flex flex-col flex-1 min-w-0">
        <div className="md:hidden bg-ink text-white px-4 py-3 flex items-center gap-3">
          <p className="font-display text-base flex-1">Church Admin</p>
          <select value={panel} onChange={e => setPanel(e.target.value)} className="bg-white/10 text-white text-sm rounded px-2 py-1">
            {NAV.map(n => <option key={n.key} value={n.key}>{n.label}</option>)}
          </select>
          <button onClick={handleSignOut} className="text-white/60 text-xs hover:text-white">Out</button>
        </div>
        <main className="flex-1 overflow-y-auto p-6 md:p-8 max-w-4xl">
          {renderPanel()}
        </main>
      </div>
    </div>
  );
}