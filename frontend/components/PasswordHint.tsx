/** Friendly, non-blocking password strength note. Weak passwords are still allowed. */

const COMMON = ["123456", "password", "qwerty", "111111", "abc123", "iloveyou", "jesus", "god",
                "church", "blessed", "000000", "123123", "admin", "welcome"];

export function passwordIssues(pw: string): string[] {
  const issues: string[] = [];
  if (pw.length < 8) issues.push("use at least 8 characters");
  if (!/[a-z]/i.test(pw) || !/\d/.test(pw)) issues.push("mix letters and numbers");
  if (!/[A-Z]/.test(pw) || !/[a-z]/.test(pw)) issues.push("add a capital letter");
  if (COMMON.some(c => pw.toLowerCase().includes(c))) issues.push("avoid common words like “password” or “123456”");
  return issues;
}

export default function PasswordHint({ password }: { password: string }) {
  if (!password) return null;
  const issues = passwordIssues(password);
  if (issues.length === 0) {
    return <p className="mt-1 text-xs text-green-700">✓ Strong password</p>;
  }
  return (
    <p className="mt-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1.5">
      ⚠ This password is weak. You can still use it, but to keep your account safe we recommend you{" "}
      {issues.join(", ")}.
    </p>
  );
}
