'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/app/contexts/AuthContext';
import { Mail, Loader2, AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';

function VerifyEmailForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { verifyEmail, resendVerificationEmail } = useAuth();

  const [verificationCode, setVerificationCode] = useState('');
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [isVerified, setIsVerified] = useState(false);
  const [resendSent, setResendSent] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);
  const [isAutoVerifying, setIsAutoVerifying] = useState(false);
  const autoVerifyStarted = useRef(false);

  const completeVerification = async (token: string) => {
    setError('');
    setIsLoading(true);

    try {
      await verifyEmail(token);
      setIsVerified(true);
      toast.success('Email verified successfully!');

      setTimeout(() => {
        router.push('/choose-role');
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'Verification failed. Please check your code.');
      toast.error('Verification failed');
    } finally {
      setIsLoading(false);
      setIsAutoVerifying(false);
    }
  };

  useEffect(() => {
    const tokenFromUrl = searchParams.get('token');
    if (tokenFromUrl && !isVerified && !autoVerifyStarted.current) {
      autoVerifyStarted.current = true;
      setVerificationCode(tokenFromUrl.toUpperCase());
      setIsAutoVerifying(true);
      void completeVerification(tokenFromUrl);
    }
  }, [searchParams, isVerified]);

  // Countdown timer for resend button
  useEffect(() => {
    if (resendCountdown > 0) {
      const timer = setTimeout(() => setResendCountdown(resendCountdown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [resendCountdown]);

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!verificationCode) {
      setError('Please enter verification code');
      return;
    }

    await completeVerification(verificationCode);
  };

  const handleResendVerification = async () => {
    if (!email) {
      setError('Please enter your email');
      return;
    }

    setError('');
    setIsLoading(true);

    try {
      await resendVerificationEmail(email);
      setResendSent(true);
      setResendCountdown(60); // 60 second cooldown
      toast.success('Verification email sent! Check your inbox.');
    } catch (err: any) {
      setError(err.message || 'Failed to resend verification email.');
      toast.error('Resend failed');
    } finally {
      setIsLoading(false);
    }
  };

  if (isAutoVerifying && isLoading && !isVerified) {
    return (
      <div className="w-full max-w-sm text-center">
        <Loader2 size={40} className="animate-spin text-blue-500 mx-auto mb-4" />
        <p className="text-gray-600">Verifying your email...</p>
      </div>
    );
  }

  if (isVerified) {
    return (
      <div className="w-full max-w-sm text-center">
        <div className="w-20 h-20 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 size={40} className="text-white" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Email Verified</h1>
        <p className="text-gray-600 mb-6">Your email has been verified successfully!</p>
        <p className="text-sm text-gray-600">Redirecting you...</p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-sm">
      {/* Logo */}
      <div className="text-center mb-8">
        <div className="w-20 h-20 bg-blue-500 rounded-3xl flex items-center justify-center mx-auto mb-4 shadow-lg">
          <Mail size={40} className="text-white" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Verify Your Email</h1>
        <p className="text-sm text-gray-600">
          We sent a verification code to your email. Enter it below to continue.
        </p>
      </div>

      {/* Error Message */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-4 flex items-start gap-3">
          <AlertCircle size={20} className="text-red-600 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="text-sm font-semibold text-red-900">Error</div>
            <div className="text-xs text-red-700">{error}</div>
          </div>
        </div>
      )}

      {/* Email Display */}
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-6">
        <p className="text-sm text-gray-600 mb-1">Email address:</p>
        <p className="text-sm font-semibold text-gray-900">{email}</p>
      </div>

      {/* Verification Form */}
      <form onSubmit={handleVerifyEmail} className="space-y-4">
        {/* Verification Code Input */}
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">
            Verification Code
          </label>
          <input
            type="text"
            value={verificationCode}
            onChange={(e) => setVerificationCode(e.target.value.toUpperCase())}
            placeholder="e.g. A1B2C3D4E5F6G7H8"
            maxLength={16}
            className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-center text-lg font-mono tracking-widest"
            disabled={isLoading}
          />
          <p className="text-xs text-gray-500 mt-2">
            Check your email for the verification code (usually in the subject or body)
          </p>
        </div>

        {/* Verify Button */}
        <button
          type="submit"
          disabled={isLoading || !verificationCode}
          className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl font-semibold active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isLoading ? (
            <Loader2 size={20} className="animate-spin inline mr-2" />
          ) : null}
          Verify Email
        </button>
      </form>

      {/* Resend Option */}
      <div className="mt-6 pt-6 border-t border-gray-200">
        <p className="text-sm text-gray-600 text-center mb-4">Didn't receive the code?</p>

        {resendSent && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-3 mb-4">
            <p className="text-xs text-green-700 text-center">
              Verification email sent! Check your inbox.
            </p>
          </div>
        )}

        <button
          onClick={handleResendVerification}
          disabled={isLoading || resendCountdown > 0}
          className="w-full bg-white border-2 border-gray-300 text-gray-700 py-3 rounded-xl font-semibold hover:bg-gray-50 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {resendCountdown > 0
            ? `Resend in ${resendCountdown}s`
            : isLoading
              ? 'Sending...'
              : 'Resend Verification Code'}
        </button>

        {/* Change Email Link */}
        <button
          type="button"
          onClick={() => router.push('/login?mode=register')}
          className="w-full mt-3 text-sm text-teal-600 font-semibold hover:text-teal-700 transition-colors"
        >
          Change email address
        </button>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  const router = useRouter();
  
  return (
    <div className="min-h-full bg-gray-50 flex flex-col">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-4">
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors"
        >
          <ArrowLeft size={20} />
          <span className="text-sm font-semibold">Back</span>
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col items-center justify-center p-6">
        <Suspense fallback={
          <div className="w-full max-w-sm text-center">
            <Loader2 size={40} className="animate-spin text-blue-500 mx-auto mb-4" />
            <p className="text-gray-600">Loading...</p>
          </div>
        }>
          <VerifyEmailForm />
        </Suspense>
      </div>
    </div>
  );
}
