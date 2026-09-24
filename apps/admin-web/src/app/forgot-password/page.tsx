"use client";

import { useState } from "react";
import Link from "next/link";
import { ShieldCheck, Loader2, AlertCircle, Mail, ArrowLeft } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import WashQueueLogo from "@/components/WashQueueLogo";

export default function AdminForgotPasswordPage() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [devResetLink, setDevResetLink] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setWarning(null);
    setDevResetLink(null);
    setIsSubmitting(true);

    try {
      const result = await requestPasswordReset(email.trim());
      if (result.dev_reset_link) setDevResetLink(result.dev_reset_link);
      if (result.warning) setWarning(result.warning);
      setSubmitted(true);
    } catch (err: any) {
      setError(err.message || "Could not send reset email. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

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
            Password recovery
          </p>
        </div>

        <div className="glass-card p-10 space-y-8">
          {submitted ? (
            <div className="space-y-6 text-center">
              <div className="flex justify-center">
                <div className="w-16 h-16 rounded-full bg-teal-500/20 flex items-center justify-center">
                  <Mail className="w-8 h-8 text-teal-400" />
                </div>
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-bold uppercase tracking-tight">Check your email</h2>
                <p className="text-white/50 text-sm">
                  If an admin account exists for{" "}
                  <span className="text-teal-300 font-semibold">{email.trim()}</span>, a reset
                  link was sent. It expires in 1 hour.
                </p>
              </div>

              {warning && (
                <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-2xl text-amber-300 text-xs">
                  {warning}
                </div>
              )}

              {devResetLink && (
                <div className="bg-white/5 border border-white/10 p-4 rounded-2xl space-y-3">
                  <p className="text-[10px] font-black uppercase tracking-widest text-white/40">
                    Dev reset link
                  </p>
                  <a
                    href={devResetLink}
                    className="block text-teal-300 text-xs break-all underline hover:text-teal-200"
                  >
                    {devResetLink}
                  </a>
                </div>
              )}

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    setDevResetLink(null);
                    setWarning(null);
                  }}
                  className="w-full py-3 bg-white/10 rounded-2xl text-[10px] font-black tracking-widest uppercase"
                >
                  Try another email
                </button>
                <Link
                  href="/"
                  className="btn-primary w-full flex items-center justify-center gap-3"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to sign in
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <h2 className="text-xl font-bold uppercase tracking-tight">Forgot password</h2>
                <p className="text-white/40 text-xs font-bold uppercase tracking-widest">
                  We&apos;ll email you a reset link
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/30 uppercase tracking-widest ml-1">
                    Admin Email
                  </label>
                  <div className="relative group">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-teal-400 transition-colors" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-white/5 border border-white/5 rounded-2xl pl-12 pr-6 py-4 focus:outline-none focus:ring-2 focus:ring-teal-500/50 transition-all font-medium text-sm placeholder:text-white/10"
                      placeholder="you@email.com"
                    />
                  </div>
                </div>

                {error && (
                  <div className="bg-red-500/10 border border-red-500/20 p-4 rounded-2xl flex items-center gap-3 text-red-400">
                    <AlertCircle size={18} />
                    <span className="text-[10px] font-black uppercase tracking-widest">{error}</span>
                  </div>
                )}

                <button
                  disabled={isSubmitting}
                  type="submit"
                  className="btn-primary w-full flex items-center justify-center gap-3 active:scale-95 disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Sending…
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-5 h-5" />
                      Send reset link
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
            </>
          )}
        </div>
      </div>
    </main>
  );
}
