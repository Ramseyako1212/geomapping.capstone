'use client';

import { useRouter } from 'next/navigation';
import { CheckCircle, ArrowRight, Sparkles } from 'lucide-react';
import Confetti from 'react-confetti';
import { useEffect, useState } from 'react';

export default function ApprovalSuccessPage() {
  const router = useRouter();
  const [windowSize, setWindowSize] = useState({ width: 0, height: 0 });
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    // Set initial window size on client side
    setIsMounted(true);
    setWindowSize({ width: window.innerWidth, height: window.innerHeight });

    const handleResize = () => {
      setWindowSize({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div className="min-h-full bg-gradient-to-br from-teal-500 via-green-500 to-emerald-600 flex flex-col items-center justify-center p-6 text-white relative overflow-hidden">
      {isMounted && windowSize.width > 0 && (
        <Confetti
          width={windowSize.width}
          height={windowSize.height}
          recycle={false}
          numberOfPieces={500}
        />
      )}

      <div className="w-full max-w-sm relative z-10">
        {/* Success Icon */}
        <div className="text-center mb-6">
          <div className="w-24 h-24 bg-white rounded-full flex items-center justify-center mx-auto mb-6 shadow-2xl relative">
            <CheckCircle size={64} className="text-green-500" />
            <div className="absolute -top-2 -right-2">
              <Sparkles size={32} className="text-yellow-300 animate-pulse" />
            </div>
          </div>
          <h1 className="text-3xl font-bold mb-3">Congratulations!</h1>
          <p className="text-lg opacity-90 mb-2">Your shop has been approved!</p>
          <p className="text-sm opacity-75">
            You're all set to start managing your car wash business
          </p>
        </div>

        {/* Welcome Card */}
        <div className="bg-white/10 backdrop-blur-lg rounded-3xl p-6 mb-6 border border-white/20">
          <div className="text-center mb-4">
            <div className="text-sm opacity-75 mb-2">Welcome to</div>
            <div className="text-2xl font-bold">CARWASH Dashboard</div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-3 bg-white/10 rounded-xl p-3">
              <div className="w-8 h-8 bg-white/20 rounded-lg flex items-center justify-center">
                <CheckCircle size={16} />
              </div>
              <span className="text-sm font-semibold">Access to live queue management</span>
            </div>
            <div className="flex items-center gap-3 bg-white/10 rounded-xl p-3">
              <div className="w-8 h-8 bg-white/20 rounded-lg flex items-center justify-center">
                <CheckCircle size={16} />
              </div>
              <span className="text-sm font-semibold">Staff performance tracking</span>
            </div>
            <div className="flex items-center gap-3 bg-white/10 rounded-xl p-3">
              <div className="w-8 h-8 bg-white/20 rounded-lg flex items-center justify-center">
                <CheckCircle size={16} />
              </div>
              <span className="text-sm font-semibold">Customer feedback & analytics</span>
            </div>
          </div>
        </div>

        {/* CTA Button */}
        <button
          onClick={() => router.push('/owner-dashboard')}
          className="w-full bg-white text-green-600 py-5 rounded-2xl font-bold text-lg shadow-2xl active:scale-95 transition-transform flex items-center justify-center gap-3"
        >
          Go to Dashboard
          <ArrowRight size={24} />
        </button>

        <div className="text-center mt-6 text-sm opacity-75">
          Check your email for important setup information
        </div>
      </div>
    </div>
  );
}
