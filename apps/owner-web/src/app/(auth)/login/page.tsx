'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth, AuthApiError } from '@/app/contexts/AuthContext';
import { Mail, Loader2, ArrowLeft, AlertCircle, Eye, EyeOff, Zap, ShieldCheck, Lock, User } from 'lucide-react';
import { toast } from 'sonner';

export default function LoginPage() {
  const router = useRouter();
  const { loginWithGoogle, loginWithEmail, registerWithEmail } = useAuth();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleModeSwitch = (newMode: 'login' | 'register') => {
    setMode(newMode);
    setError('');
    setPassword('');
    setConfirmPassword('');
  };

  const validatePasswordStrength = (pwd: string) => {
    if (pwd.length < 8) return 'Password must be at least 8 characters';
    if (!/[A-Z]/.test(pwd)) return 'Password needs 1 uppercase letter';
    if (!/[a-z]/.test(pwd)) return 'Password needs 1 lowercase letter';
    if (!/[0-9]/.test(pwd)) return 'Password needs 1 number';
    if (!/[@$!%*?&]/.test(pwd)) return 'Password needs 1 special character';
    return null;
  };



  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      await loginWithEmail(email, password);
      toast.success('Strategic Link Established');
      router.push('/owner-dashboard');
    } catch (err: any) {
      if (err instanceof AuthApiError && err.needsVerification) {
        router.push(`/verify-email?email=${encodeURIComponent(err.email || email)}`);
        return;
      }
      setError(err.message || 'Authorization rejected.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleEmailRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setError('Password mismatch detected');
      return;
    }

    const strengthError = validatePasswordStrength(password);
    if (strengthError) {
      setError(strengthError);
      return;
    }

    setError('');
    setIsLoading(true);

    try {
      await registerWithEmail(email, password, fullName);
      toast.success('Registration Transmitted. Verify Email.');
      router.push(`/verify-email?email=${encodeURIComponent(email)}`);
    } catch (err: any) {
      setError(err.message || 'Account creation aborted.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex flex-col relative overflow-hidden bg-[#0F172A] text-white">
      {/* Background Dynamics */}
      <div className="absolute inset-0 z-0">
        <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] bg-teal-500/10 rounded-full blur-[160px] animate-pulse" />
        <div className="absolute bottom-[-20%] right-[-10%] w-[60%] h-[60%] bg-blue-600/10 rounded-full blur-[160px]" />
      </div>

      {/* Persistent Header */}
      <header className="relative z-10 px-8 py-6 border-b border-white/5 backdrop-blur-md">
        <button
          onClick={() => router.push('/')}
          className="flex items-center gap-3 text-white/40 hover:text-white transition-all group"
        >
          <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center group-hover:bg-white/10">
            <ArrowLeft size={18} />
          </div>
          <span className="text-[10px] font-black tracking-[0.3em] uppercase">Return to Hub</span>
        </button>
      </header>

      {/* Core Execution Area */}
      <div className="flex-1 relative z-10 flex flex-col items-center justify-center p-8">
        <div className="w-full max-w-lg animate-in">
          {/* Brand Identity */}
          <div className="text-center mb-12">
            <div className="w-20 h-20 bg-white rounded-[32px] flex items-center justify-center mx-auto mb-6 shadow-2xl shadow-teal-500/30 group hover:rotate-12 transition-transform duration-500">
              <Zap className="w-10 h-10 text-[#0D9488] fill-[#0D9488]" />
            </div>
            <h1 className="text-4xl font-black italic tracking-tighter uppercase mb-2">
              {mode === 'login' ? 'OWNER LOGIN' : 'NODE REGISTRATION'}
            </h1>
            <p className="text-teal-400 font-black tracking-[0.4em] uppercase text-[10px] opacity-80">
              {mode === 'login' ? 'Strategic Business Access' : 'Initialize Fleet Hub'}
            </p>
          </div>

          {/* Form Container */}
          <div className="glass-card p-10 space-y-8">
            {error && (
              <div className="bg-red-500/10 border border-red-500/20 p-5 rounded-2xl flex items-center gap-4 text-red-400">
                <AlertCircle size={20} />
                <div className="text-[10px] font-black uppercase tracking-widest leading-relaxed">{error}</div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 p-1 bg-white/5 rounded-2xl mb-8">
              <button 
                onClick={() => handleModeSwitch('login')}
                className={`py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${mode === 'login' ? 'bg-white text-[#0D9488] shadow-lg' : 'text-white/40 hover:text-white'}`}
              >
                Sign In
              </button>
              <button 
                onClick={() => handleModeSwitch('register')}
                className={`py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${mode === 'register' ? 'bg-white text-[#0D9488] shadow-lg' : 'text-white/40 hover:text-white'}`}
              >
                Register
              </button>
            </div>

            <form onSubmit={mode === 'login' ? handleEmailLogin : handleEmailRegister} className="space-y-6">
              <div className="space-y-5">
                {mode === 'register' && (
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/30 uppercase tracking-widest ml-1">Full Name</label>
                    <div className="relative group">
                      <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-teal-400 transition-colors" />
                      <input
                        required
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Commander Name"
                        className="w-full bg-white/5 border border-white/5 rounded-2xl pl-12 pr-6 py-4 focus:outline-none focus:ring-2 focus:ring-teal-500/50 transition-all font-medium text-sm"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/30 uppercase tracking-widest ml-1">Identifier (Email)</label>
                  <div className="relative group">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-teal-400 transition-colors" />
                    <input
                      required
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@business.com"
                      className="w-full bg-white/5 border border-white/5 rounded-2xl pl-12 pr-6 py-4 focus:outline-none focus:ring-2 focus:ring-teal-500/50 transition-all font-medium text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between items-center px-1">
                    <label className="text-[10px] font-black text-white/30 uppercase tracking-widest">Security Token</label>
                    {mode === 'login' && (
                      <Link href="/forgot-password" title="Recover Access" className="text-[9px] text-teal-400 font-black uppercase tracking-widest hover:underline">Lost Token?</Link>
                    )}
                  </div>
                  <div className="relative group">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-teal-400 transition-colors" />
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-white/5 border border-white/5 rounded-2xl pl-12 pr-6 py-4 focus:outline-none focus:ring-2 focus:ring-teal-500/50 transition-all font-medium text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-white/20 hover:text-white"
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                {mode === 'register' && (
                   <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/30 uppercase tracking-widest ml-1">Confirm Token</label>
                    <div className="relative group">
                      <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-teal-400 transition-colors" />
                      <input
                        required
                        type={showPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full bg-white/5 border border-white/5 rounded-2xl pl-12 pr-6 py-4 focus:outline-none focus:ring-2 focus:ring-teal-500/50 transition-all font-medium text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>

              <button
                disabled={isLoading}
                type="submit"
                className="btn-primary w-full flex items-center justify-center gap-3 active:scale-95 disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <ShieldCheck className="w-5 h-5" />}
                {mode === 'login' ? 'AUTHORIZE ACCESS' : 'INITIALIZE HUB'}
              </button>
            </form>
          </div>
        </div>
      </div>

      <footer className="relative z-10 p-10 opacity-20 text-[9px] font-black tracking-widest uppercase flex justify-between">
        <div>V.2.4.0 ENCRYPTED HUB_SYNC</div>
        <div>ESTABLISHING SECURE PROTOCOL...</div>
      </footer>
    </main>
  );
}
