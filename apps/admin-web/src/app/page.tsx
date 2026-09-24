"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, Loader2, AlertCircle, Lock } from "lucide-react";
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
      // Hard navigation avoids a race where dashboard mounts before auth state commits
      // and immediately bounces back to the login screen.
      window.location.assign(`${window.location.origin}/dashboard`);
    } catch (err: any) {
      setError(err.message || "Sign-in failed. Check email and password.");
      setIsLoggingIn(false);
    }
  };

  return (
    <main className="admin-app min-h-screen flex items-center justify-center p-6 relative overflow-hidden text-white">
      {/* Background Ambience */}
      <div className="absolute inset-0 z-0">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-teal-500/20 rounded-full blur-[120px] animate-pulse" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-600/20 rounded-full blur-[120px]" />
      </div>

      <div className="w-full max-w-md z-10 animate-in">
        {/* Logo Cluster */}
        <div className="flex flex-col items-center mb-12">
          <WashQueueLogo size={96} className="mb-6" />
          <h1 className="text-4xl font-black italic tracking-tighter uppercase mb-2">WASHQUEUE</h1>
          <p className="text-teal-400 font-black tracking-[0.4em] uppercase text-[10px] opacity-80">Admin sign-in</p>
        </div>

        {/* Auth Card */}
        <div className="glass-card p-10 space-y-8">
          <div className="space-y-2">
            <h2 className="text-xl font-bold uppercase tracking-tight">Admin login</h2>
            <p className="text-white/40 text-xs font-bold uppercase tracking-widest">Sign in to manage WashQueue</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-6">
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/30 uppercase tracking-widest ml-1">Admin Email</label>
                <div className="relative group">
                  <ShieldCheck className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-teal-400 transition-colors" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-white/5 border border-white/5 rounded-2xl pl-12 pr-6 py-4 focus:outline-none focus:ring-2 focus:ring-teal-500/50 transition-all font-medium text-sm placeholder:text-white/10"
                    placeholder="you@email.com"
                    suppressHydrationWarning
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between ml-1">
                  <label className="text-[10px] font-black text-white/30 uppercase tracking-widest">Password</label>
                  <Link
                    href="/forgot-password"
                    className="text-[9px] font-black uppercase tracking-widest text-teal-400/80 hover:text-teal-300 transition-colors"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative group">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-teal-400 transition-colors" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-white/5 border border-white/5 rounded-2xl pl-12 pr-6 py-4 focus:outline-none focus:ring-2 focus:ring-teal-500/50 transition-all font-medium text-sm placeholder:text-white/10"
                    placeholder="••••••••"
                    suppressHydrationWarning
                  />
                </div>
              </div>
            </div>

            {error && (
              <div className="bg-red-500/10 border border-red-500/20 p-4 rounded-2xl flex items-center gap-3 text-red-400 animate-pulse">
                <AlertCircle size={18} />
                <span className="text-[10px] font-black uppercase tracking-widest">{error}</span>
              </div>
            )}

            <button
              disabled={isLoggingIn}
              type="submit"
              className="btn-primary w-full flex items-center justify-center gap-3 active:scale-95 disabled:opacity-50"
              suppressHydrationWarning
            >
              {isLoggingIn ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Signing in…
                </>
              ) : (
                <>
                  <ShieldCheck className="w-5 h-5" />
                  Sign in
                </>
              )}
            </button>
          </form>
        </div>

        {/* Footer Metrics — real API status (avoids looking “stuck on rendering”) */}
        <div className="mt-12 flex justify-between px-2 text-[9px] font-black tracking-widest uppercase">
          <div
            className={`flex items-center gap-2 ${
              apiStatus === "online" ? "text-teal-400/80" : "text-white/25"
            }`}
          >
            <div
              className={`w-1.5 h-1.5 rounded-full ${
                apiStatus === "online"
                  ? "bg-teal-500"
                  : apiStatus === "checking"
                    ? "bg-amber-400 animate-pulse"
                    : "bg-red-500"
              }`}
            />
            v2.4.0
          </div>
          <div className="text-white/30 text-right max-w-[55%]">
            {authBootstrapping
              ? "CHECKING SESSION…"
              : apiStatus === "checking"
                ? "CONNECTING…"
                : apiStatus === "online"
                  ? "API ONLINE — READY"
                  : "API OFFLINE — START BACKEND :3001"}
          </div>
        </div>
      </div>
    </main>
  );
}
