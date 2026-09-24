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
      <div className="glass-card p-10 flex flex-col items-center gap-4">
        <Loader2 className="w-10 h-10 animate-spin text-teal-400" />
        <p className="text-white/50 text-sm">Validating reset link…</p>
      </div>
    );
  }

  if (!tokenValid) {
    return (
      <div className="glass-card p-10 space-y-6">
        <div className="space-y-2">
          <h2 className="text-xl font-bold uppercase tracking-tight">Link expired</h2>
          <p className="text-white/50 text-sm">{tokenError}</p>
        </div>
        <div className="space-y-3">
          <Link href="/forgot-password" className="btn-primary w-full flex items-center justify-center gap-3">
            Request new link
          </Link>
          <Link
            href="/"
            className="w-full py-3 bg-white/10 rounded-2xl text-[10px] font-black tracking-widest uppercase text-center block"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  if (success) {
    return (
      <div className="glass-card p-10 space-y-6">
        <div className="flex justify-center">
          <div className="w-16 h-16 rounded-full bg-teal-500/20 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8 text-teal-400" />
          </div>
        </div>
        <div className="space-y-2 text-center">
          <h2 className="text-xl font-bold uppercase tracking-tight">Password updated</h2>
          <p className="text-white/50 text-sm">You can sign in with your new password.</p>
        </div>
        <Link href="/" className="btn-primary w-full flex items-center justify-center gap-3">
          <ShieldCheck className="w-5 h-5" />
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="glass-card p-10 space-y-8">
      <div className="space-y-2">
        <h2 className="text-xl font-bold uppercase tracking-tight">Set new password</h2>
        <p className="text-white/40 text-xs font-bold uppercase tracking-widest">
          Min 8 chars · 1 uppercase · 1 number
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="space-y-2">
          <label className="text-[10px] font-black text-white/30 uppercase tracking-widest ml-1">
            New password
          </label>
          <div className="relative group">
            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-teal-400 transition-colors" />
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full bg-white/5 border border-white/5 rounded-2xl pl-12 pr-6 py-4 focus:outline-none focus:ring-2 focus:ring-teal-500/50 transition-all font-medium text-sm"
              placeholder="••••••••"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-[10px] font-black text-white/30 uppercase tracking-widest ml-1">
            Confirm password
          </label>
          <div className="relative group">
            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-teal-400 transition-colors" />
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full bg-white/5 border border-white/5 rounded-2xl pl-12 pr-6 py-4 focus:outline-none focus:ring-2 focus:ring-teal-500/50 transition-all font-medium text-sm"
              placeholder="••••••••"
            />
          </div>
          {confirmPassword && !passwordsMatch && (
            <p className="text-[10px] text-red-400 uppercase tracking-widest font-black">
              Passwords do not match
            </p>
          )}
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/20 p-4 rounded-2xl flex items-center gap-3 text-red-400">
            <AlertCircle size={18} />
            <span className="text-[10px] font-black uppercase tracking-widest">{error}</span>
          </div>
        )}

        <button
          disabled={isSubmitting || !passwordOk || !passwordsMatch}
          type="submit"
          className="btn-primary w-full flex items-center justify-center gap-3 active:scale-95 disabled:opacity-50"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              Saving…
            </>
          ) : (
            <>
              <ShieldCheck className="w-5 h-5" />
              Reset password
            </>
          )}
        </button>
      </form>

      <Link
        href="/"
        className="flex items-center justify-center gap-2 text-[10px] font-black uppercase tracking-widest text-white/40 hover:text-teal-400 transition-colors"
      >
        <ArrowLeft className="w-3 h-3" />
        Back to sign in
      </Link>
    </div>
  );
}

export default function AdminResetPasswordPage() {
  return (
    <main className="admin-app min-h-screen flex items-center justify-center p-6 relative overflow-hidden text-white">
      <div className="absolute inset-0 z-0">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-teal-500/20 rounded-full blur-[120px] animate-pulse" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-600/20 rounded-full blur-[120px]" />
      </div>

      <div className="w-full max-w-md z-10 animate-in">
        <div className="flex flex-col items-center mb-12">
          <WashQueueLogo size={96} className="mb-6" />
          <h1 className="text-4xl font-black italic tracking-tighter uppercase mb-2">WASHQUEUE</h1>
          <p className="text-teal-400 font-black tracking-[0.4em] uppercase text-[10px] opacity-80">
            Reset password
          </p>
        </div>

        <Suspense
          fallback={
            <div className="glass-card p-10 flex flex-col items-center gap-4">
              <Loader2 className="w-10 h-10 animate-spin text-teal-400" />
              <p className="text-white/50 text-sm">Loading…</p>
            </div>
          }
        >
          <ResetPasswordForm />
        </Suspense>
      </div>
    </main>
  );
}
