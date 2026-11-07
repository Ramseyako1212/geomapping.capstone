"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ShieldCheck,
  Loader2,
  AlertCircle,
  Lock,
  ArrowLeft,
  CheckCircle2,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import WashQueueLogo from "@/components/WashQueueLogo";
import { apiFetch, readApiJson } from "@/lib/api";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const { resetPassword } = useAuth();

  const [tokenValid, setTokenValid] = useState<boolean | null>(null);
  const [tokenError, setTokenError] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const validate = async () => {
      if (!token) {
        setTokenValid(false);
        setTokenError("Invalid reset link. Please request a new one.");
        return;
      }
      try {
        const res = await apiFetch(`/auth/reset-password/${encodeURIComponent(token)}`, {
          signal: AbortSignal.timeout(15000),
        });
        const data = await readApiJson(res);
        setTokenValid(!!data.valid);
        if (!data.valid) {
          setTokenError(data.error || "Reset link has expired or is invalid.");
        }
      } catch {
        setTokenValid(false);
        setTokenError("Could not validate reset link. Try again.");
      }
    };
    void validate();
  }, [token]);

  const passwordOk =
    newPassword.length >= 8 &&
    /[A-Z]/.test(newPassword) &&
    /[0-9]/.test(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!passwordOk) {
      setError("Password needs 8+ characters, 1 uppercase letter, and 1 number.");
      return;
    }
    if (!passwordsMatch) {
      setError("Passwords do not match.");
      return;
    }

    setError("");
    setIsSubmitting(true);
    try {
      await resetPassword(token, newPassword, confirmPassword);
      setSuccess(true);
    } catch (err: any) {
      setError(err.message || "Password reset failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (tokenValid === null) {
    return (
      <div className="glass-card p-10 flex flex-col items-center gap-4 bg-white border border-slate-200">
        <Loader2 className="w-8 h-8 animate-spin text-teal-700" />
        <p className="text-slate-500 text-sm">Validating reset link…</p>
      </div>
    );
  }

  if (!tokenValid) {
    return (
      <div className="glass-card p-8 md:p-10 space-y-6 bg-white border border-slate-200">
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Link expired</h2>
          <p className="text-slate-600 text-sm">{tokenError}</p>
        </div>
        <div className="space-y-2.5">
          <Link href="/forgot-password" className="btn-primary w-full flex items-center justify-center gap-2.5">
            Request new link
          </Link>
          <Link
            href="/"
            className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 text-center block transition-colors"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  if (success) {
    return (
      <div className="glass-card p-8 md:p-10 space-y-6 bg-white border border-slate-200">
        <div className="flex justify-center">
          <div className="w-14 h-14 rounded-full bg-teal-50 border border-teal-200 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-teal-700" />
          </div>
        </div>
        <div className="space-y-1.5 text-center">
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Password updated</h2>
          <p className="text-slate-600 text-sm">You can sign in with your new password.</p>
        </div>
        <Link href="/" className="btn-primary w-full flex items-center justify-center gap-2.5">
          <ShieldCheck className="w-4 h-4" />
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="glass-card p-8 md:p-10 space-y-6 bg-white border border-slate-200">
      <div className="space-y-1">
        <h2 className="text-xl font-bold tracking-tight text-slate-900">Set new password</h2>
        <p className="text-slate-500 text-xs font-medium">
          Min 8 chars · 1 uppercase · 1 number
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 ml-0.5">
            New password
          </label>
          <div className="relative group">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-teal-700 transition-colors" />
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-xl pl-10 pr-4 py-3 focus:outline-none transition-all font-medium text-sm text-slate-900"
              placeholder="••••••••"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 ml-0.5">
            Confirm password
          </label>
          <div className="relative group">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-teal-700 transition-colors" />
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-xl pl-10 pr-4 py-3 focus:outline-none transition-all font-medium text-sm text-slate-900"
              placeholder="••••••••"
            />
          </div>
          {confirmPassword && !passwordsMatch && (
            <p className="text-xs text-red-700 font-semibold">
              Passwords do not match
            </p>
          )}
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 p-3.5 rounded-xl flex items-center gap-3 text-red-700">
            <AlertCircle size={18} />
            <span className="text-xs font-semibold">{error}</span>
          </div>
        )}

        <button
          disabled={isSubmitting || !passwordOk || !passwordsMatch}
          type="submit"
          className="btn-primary w-full py-3 flex items-center justify-center gap-2.5 active:scale-98 disabled:opacity-50"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Saving…
            </>
          ) : (
            <>
              <ShieldCheck className="w-4 h-4" />
              Reset password
            </>
          )}
        </button>
      </form>

      <Link
        href="/"
        className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-500 hover:text-teal-700 transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to sign in
      </Link>
    </div>
  );
}

export default function AdminResetPasswordPage() {
  return (
    <main className="admin-app min-h-screen flex items-center justify-center p-6 relative overflow-hidden bg-[#f8fafc] text-slate-900">
      <div className="w-full max-w-md z-10 animate-in">
        <div className="flex flex-col items-center mb-8">
          <WashQueueLogo size={84} className="mb-4" />
          <h1 className="text-3xl font-extrabold tracking-tight uppercase text-slate-900 mb-1">WASHQUEUE</h1>
          <p className="text-teal-700 font-bold tracking-[0.25em] uppercase text-xs">
            Reset Password
          </p>
        </div>

        <Suspense
          fallback={
            <div className="glass-card p-10 flex flex-col items-center gap-4 bg-white border border-slate-200">
              <Loader2 className="w-8 h-8 animate-spin text-teal-700" />
              <p className="text-slate-500 text-sm">Loading…</p>
            </div>
          }
        >
          <ResetPasswordForm />
        </Suspense>
      </div>
    </main>
  );
}
