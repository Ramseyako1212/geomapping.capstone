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
    <main className="admin-app min-h-screen flex items-center justify-center p-6 relative overflow-hidden bg-[#f8fafc] text-slate-900">
      <div className="w-full max-w-md z-10 animate-in">
        <div className="flex flex-col items-center mb-8">
          <WashQueueLogo size={84} className="mb-4" />
          <h1 className="text-3xl font-extrabold tracking-tight uppercase text-slate-900 mb-1">WASHQUEUE</h1>
          <p className="text-teal-700 font-bold tracking-[0.25em] uppercase text-xs">
            Password Recovery
          </p>
        </div>

        <div className="glass-card p-8 md:p-10 space-y-6 bg-white border border-slate-200">
          {submitted ? (
            <div className="space-y-5 text-center">
              <div className="flex justify-center">
                <div className="w-14 h-14 rounded-full bg-teal-50 border border-teal-200 flex items-center justify-center">
                  <Mail className="w-7 h-7 text-teal-700" />
                </div>
              </div>
              <div className="space-y-1.5">
                <h2 className="text-xl font-bold tracking-tight text-slate-900">Check your email</h2>
                <p className="text-slate-600 text-sm">
                  If an admin account exists for{" "}
                  <span className="text-teal-700 font-semibold">{email.trim()}</span>, a reset
                  link was sent. It expires in 1 hour.
                </p>
              </div>

              {warning && (
                <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-xl text-amber-800 text-xs">
                  {warning}
                </div>
              )}

              {devResetLink && (
                <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Dev reset link
                  </p>
                  <a
                    href={devResetLink}
                    className="block text-teal-700 text-xs break-all underline hover:text-teal-800"
                  >
                    {devResetLink}
                  </a>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    setDevResetLink(null);
                    setWarning(null);
                  }}
                  className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 transition-colors"
                >
                  Try another email
                </button>
                <Link
                  href="/"
                  className="btn-primary w-full flex items-center justify-center gap-2.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to sign in
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <h2 className="text-xl font-bold tracking-tight text-slate-900">Forgot password</h2>
                <p className="text-slate-500 text-xs font-medium">
                  Enter your administrator email and we&apos;ll send a reset link
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 ml-0.5">
                    Admin Email
                  </label>
                  <div className="relative group">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-teal-700 transition-colors" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl pl-10 pr-4 py-3 focus:outline-none transition-all font-medium text-sm text-slate-900 placeholder:text-slate-400"
                      placeholder="you@email.com"
                    />
                  </div>
                </div>

                {error && (
                  <div className="bg-red-50 border border-red-200 p-3.5 rounded-xl flex items-center gap-3 text-red-700">
                    <AlertCircle size={18} />
                    <span className="text-xs font-semibold">{error}</span>
                  </div>
                )}

                <button
                  disabled={isSubmitting}
                  type="submit"
                  className="btn-primary w-full py-3 flex items-center justify-center gap-2.5 active:scale-98 disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Sending…
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      Send reset link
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
            </>
          )}
        </div>
      </div>
    </main>
  );
}
