"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, Loader2, AlertCircle, Lock, Smartphone, Download } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { getApiBaseUrl } from "@/lib/api";
import WashQueueLogo from "@/components/WashQueueLogo";

type ApiLinkStatus = "checking" | "online" | "offline";

export default function AdminLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  
  const { login, isLoading: authBootstrapping } = useAuth();
  const [apiStatus, setApiStatus] = useState<ApiLinkStatus>("checking");

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const base = getApiBaseUrl().replace(/\/api\/?$/, "");
        const res = await fetch(`${base}/health`, {
          headers: base.includes("ngrok")
            ? { "ngrok-skip-browser-warning": "true" }
            : undefined,
          signal: AbortSignal.timeout(5000),
        });
        if (!cancelled) setApiStatus(res.ok ? "online" : "offline");
      } catch {
        if (!cancelled) setApiStatus("offline");
      }
    };
    void check();
    const id = setInterval(check, 20000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoggingIn(true);

    try {
      await login(email.trim(), password);
      window.location.assign(`${window.location.origin}/dashboard`);
    } catch (err: any) {
      setError(err.message || "Sign-in failed. Check email and password.");
      setIsLoggingIn(false);
    }
  };

  return (
    <main className="admin-app min-h-screen flex items-center justify-center p-6 relative overflow-hidden bg-[#f8fafc] text-slate-900">
      <div className="w-full max-w-md z-10 animate-in">
        {/* Logo Cluster */}
        <div className="flex flex-col items-center mb-8">
          <div className="p-2 rounded-2xl bg-gradient-to-br from-teal-50 to-sky-50 border border-teal-200 shadow-sm mb-4">
            <WashQueueLogo size={76} />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight uppercase dashboard-title mb-1">WASHQUEUE</h1>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-700 font-bold tracking-[0.2em] uppercase text-[11px]">
            Admin Control Portal
          </span>
        </div>

        {/* Auth Card */}
        <div className="glass-card overflow-hidden bg-white border border-teal-100">
          <div className="brand-gradient-surface px-8 py-5 bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#1e3a8a] text-white">
            <h2 className="text-lg font-extrabold tracking-tight text-white">Admin Sign In</h2>
            <p className="text-teal-50/90 text-xs font-medium mt-0.5">Enter your administrator credentials to manage WashQueue</p>
          </div>
          <div className="p-8 md:p-9 space-y-6">

          <form onSubmit={handleLogin} className="space-y-5">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 ml-0.5">Admin Email</label>
                <div className="relative group">
                  <ShieldCheck className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-teal-700 transition-colors" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl pl-10 pr-4 py-3 focus:outline-none transition-all font-medium text-sm text-slate-900 placeholder:text-slate-400"
                    placeholder="you@email.com"
                    suppressHydrationWarning
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between ml-0.5">
                  <label className="text-xs font-bold text-slate-700">Password</label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-semibold text-teal-700 hover:text-teal-800 transition-colors"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative group">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-teal-700 transition-colors" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl pl-10 pr-4 py-3 focus:outline-none transition-all font-medium text-sm text-slate-900 placeholder:text-slate-400"
                    placeholder="••••••••"
                    suppressHydrationWarning
                  />
                </div>
              </div>
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 p-3.5 rounded-xl flex items-center gap-3 text-red-700">
                <AlertCircle size={18} />
                <span className="text-xs font-semibold">{error}</span>
              </div>
            )}

            <button
              disabled={isLoggingIn}
              type="submit"
              className="btn-primary w-full py-3 flex items-center justify-center gap-2.5 active:scale-98 disabled:opacity-50"
              suppressHydrationWarning
            >
              {isLoggingIn ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Signing in…
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Sign in
                </>
              )}
            </button>
          </form>

          {/* Download Mobile App (APK) */}
          <div className="pt-5 border-t border-slate-200 text-center space-y-2.5">
            <p className="text-xs font-semibold text-slate-500">
              Looking for the WashQueue Mobile App?
            </p>
            <a
              href="/WashQueue.apk"
              download="WashQueue.apk"
              className="inline-flex items-center justify-center gap-2.5 w-full py-3 px-4 rounded-xl bg-teal-50 hover:bg-teal-100 active:scale-98 text-teal-800 border border-teal-200 font-bold text-xs uppercase tracking-wider transition-all"
            >
              <Smartphone className="w-4 h-4 text-teal-700" />
              Download Android APK
              <Download className="w-3.5 h-3.5 ml-auto text-teal-700" />
            </a>
            <p className="text-[11px] text-slate-400 font-medium">
              Direct install for Android devices • Updated Build
            </p>
          </div>
          </div>
        </div>

        {/* Footer Metrics */}
        <div className="mt-6 flex justify-between px-2 text-xs font-semibold text-slate-500">
          <div className="flex items-center gap-2">
            <div
              className={`w-2 h-2 rounded-full ${
                apiStatus === "online"
                  ? "bg-emerald-600"
                  : apiStatus === "checking"
                    ? "bg-amber-500 animate-pulse"
                    : "bg-red-600"
              }`}
            />
            v2.4.0
          </div>
          <div className="text-right">
            {authBootstrapping
              ? "Checking session…"
              : apiStatus === "checking"
                ? "Connecting…"
                : apiStatus === "online"
                  ? "API Online — Ready"
                  : "API Offline"}
          </div>
        </div>
      </div>
    </main>
  );
}
