'use client';

import { useRouter } from 'next/navigation';
import { Car, Sparkles, Users, TrendingUp } from 'lucide-react';

export default function WelcomePage() {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-500 via-teal-600 to-blue-600 flex flex-col items-center justify-center p-6 text-white overflow-hidden">
      <div className="w-full max-w-md flex flex-col items-center">
      {/* Logo & Branding */}
      <div className="flex-1 flex flex-col items-center justify-center text-center">
        <div className="w-24 h-24 bg-white rounded-3xl flex items-center justify-center mb-6 shadow-2xl">
          <Car size={48} className="text-teal-600" />
        </div>
        <h1 className="text-4xl font-bold mb-3">CARWASH</h1>
        <p className="text-lg opacity-90 mb-2">Owner Dashboard</p>
        <p className="text-sm opacity-75 max-w-xs">Manage your car wash business with ease. Track customers, staff, and operations in real-time.</p>
      </div>

      {/* Features */}
      <div className="w-full max-w-sm space-y-3 mb-8">
        <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
            <Users size={20} />
          </div>
          <div className="text-left">
            <div className="text-sm font-bold">Queue Management</div>
            <div className="text-xs opacity-75">Real-time customer tracking</div>
          </div>
        </div>
        <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
            <TrendingUp size={20} />
          </div>
          <div className="text-left">
            <div className="text-sm font-bold">Staff Performance</div>
            <div className="text-xs opacity-75">Monitor team productivity</div>
          </div>
        </div>
        <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
            <Sparkles size={20} />
          </div>
          <div className="text-left">
            <div className="text-sm font-bold">Customer Feedback</div>
            <div className="text-xs opacity-75">Reviews & sentiment analysis</div>
          </div>
        </div>
      </div>

      {/* CTA Buttons */}
      <div className="w-full max-w-sm space-y-3">
        <button
          onClick={() => router.push('/login')}
          className="w-full bg-white text-teal-600 py-4 rounded-2xl font-bold text-lg shadow-xl active:scale-95 transition-transform"
        >
          Sign In
        </button>
        <button
          onClick={() => router.push('/register')}
          className="w-full bg-white/20 backdrop-blur-sm border-2 border-white text-white py-4 rounded-2xl font-bold text-lg active:scale-95 transition-transform"
        >
          Create Account
        </button>
      </div>

      {/* Footer */}
      <div className="mt-6 text-xs opacity-60">
        Version 2.4.1 • Terms & Privacy
      </div>
      </div>
    </div>
  );
}
