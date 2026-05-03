'use client';

import { useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/contexts/AuthContext';
import { Mail, Loader2, AlertCircle, Eye, EyeOff, Check, X } from 'lucide-react';
import { toast } from 'sonner';
import { useGoogleLogin } from '@react-oauth/google';

export default function RegisterPage() {
  const router = useRouter();
  const { registerWithEmail, loginWithGoogle, checkEmailExists } = useAuth();

  // Form states
  const [step, setStep] = useState<'email' | 'details'>('email');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // UI states
  const [isLoading, setIsLoading] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [emailExists, setEmailExists] = useState(false);

  // Validation states
  const [isValidEmail, setIsValidEmail] = useState(false);
  const [passwordStrength, setPasswordStrength] = useState({
    valid: false,
    errors: [] as string[],
  });

  // Password strength validation
  const validatePassword = useCallback((pwd: string) => {
    const errors: string[] = [];
    if (pwd.length < 8) errors.push('Min 8 characters');
    if (!/[A-Z]/.test(pwd)) errors.push('1 uppercase letter');
    if (!/[a-z]/.test(pwd)) errors.push('1 lowercase letter');
    if (!/[0-9]/.test(pwd)) errors.push('1 number');
    if (!/[@$!%*?&]/.test(pwd)) errors.push('1 special character');

    setPasswordStrength({
      valid: errors.length === 0,
      errors,
    });
  }, []);

  // Email validation
  const validateEmail = useCallback((e: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    setIsValidEmail(emailRegex.test(e) && e.length <= 254);
  }, []);

  // Check if email exists on blur
  const handleEmailBlur = useCallback(async () => {
    if (!isValidEmail || !email) return;

    setEmailLoading(true);
    setEmailError('');

    try {
      const exists = await checkEmailExists(email);
      if (exists) {
        setEmailExists(true);
        setEmailError('This email is already registered.');
      } else {
        setEmailExists(false);
        setStep('details');
      }
    } catch (err) {
      console.error('Email check error:', err);
      setEmailError('Failed to check email. Please try again.');
    } finally {
      setEmailLoading(false);
    }
  }, [email, isValidEmail, checkEmailExists]);

  // Google login handler
  const googleLogin = useGoogleLogin({
    onSuccess: async (tokenResponse) => {
      setIsLoading(true);
      setError('');
      try {
        await loginWithGoogle(tokenResponse.access_token);
        toast.success('Successfully registered with Google!');
        router.push('/choose-role');
      } catch (err: any) {
        setError(err.message || 'Google registration failed');
        toast.error('Google registration failed');
        setIsLoading(false);
      }
    },
    onError: () => {
      toast.error('Google registration failed');
      setIsLoading(false);
    },
  });

  const handleGoogleSignUp = () => {
    setIsLoading(true);
    googleLogin();
  };

  // Register handler
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!fullName || fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters');
      return;
    }

    if (!passwordStrength.valid) {
      setError('Password does not meet strength requirements');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setIsLoading(true);

    try {
      await registerWithEmail(email, password, fullName.trim());
      toast.success('Account created! Check your email to verify.');
      router.push('/verify-email');
    } catch (err: any) {
      setError(err.message || 'Registration failed. Please try again.');
      toast.error('Registration failed');
    } finally {
      setIsLoading(false);
    }
  };

  // Email step
  if (step === 'email') {
    return (
      <div className="min-h-full bg-gradient-to-br from-blue-50 to-indigo-100 flex flex-col">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-4 py-4">
          <Link
            href="/login"
            className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors text-sm font-semibold"
          >
            ← Back to Login
          </Link>
        </div>

        {/* Content */}
        <div className="flex-1 flex flex-col items-center justify-center p-6">
          <div className="w-full max-w-md">
            {/* Logo */}
            <div className="text-center mb-8">
              <div className="w-16 h-16 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-3xl flex items-center justify-center mx-auto mb-4 shadow-lg">
                <span className="text-white font-bold text-2xl">W</span>
              </div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2">Create Account</h1>
              <p className="text-gray-600">Join WASHQUEUE to manage your car wash experience</p>
            </div>

            {/* Error Message */}
            {emailError && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 flex items-start gap-3">
                <AlertCircle size={20} className="text-red-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="text-sm font-semibold text-red-900">Email Check</div>
                  <div className="text-xs text-red-700">{emailError}</div>
                </div>
              </div>
            )}

            {/* Email Exists Option */}
            {emailExists && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-6">
                <p className="text-sm text-blue-900 font-medium mb-3">
                  This email is already registered.
                </p>
                <Link
                  href={`/login?email=${encodeURIComponent(email)}`}
                  className="inline-block bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2 px-4 rounded-lg transition"
                >
                  Sign In Instead
                </Link>
              </div>
            )}

            {/* Email Input Form */}
            <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Email Address
                </label>
                <div className="relative">
                  <Mail size={20} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      validateEmail(e.target.value);
                      if (emailError) setEmailError('');
                    }}
                    onBlur={handleEmailBlur}
                    placeholder="your.email@example.com"
                    className="w-full pl-11 pr-12 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
                    disabled={isLoading || emailLoading}
                  />
                  {email && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      {emailLoading ? (
                        <svg className="w-6 h-6 animate-spin text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                      ) : isValidEmail && !emailExists ? (
                        <Check size={20} className="text-green-600" />
                      ) : isValidEmail && emailExists ? (
                        <X size={20} className="text-red-600" />
                      ) : (
                        <X size={20} className="text-gray-300" />
                      )}
                    </div>
                  )}
                </div>
                {email && (
                  <p className={`text-xs mt-2 ${isValidEmail && !emailExists ? 'text-green-600' : 'text-red-600'}`}>
                    {!isValidEmail ? '✗ Invalid email format' : emailExists ? '✗ Email already registered' : '✓ Email available'}
                  </p>
                )}
              </div>

              {/* Google Sign Up Option */}
              <div>
                <p className="text-sm text-gray-600 text-center mb-3">Or register with:</p>
                <button
                  type="button"
                  onClick={handleGoogleSignUp}
                  disabled={isLoading}
                  className="w-full bg-white border-2 border-gray-300 text-gray-700 py-3 rounded-xl font-semibold flex items-center justify-center gap-3 hover:bg-gray-50 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  Sign up with Google
                </button>
              </div>
            </form>

            {/* Footer */}
            <div className="mt-6 text-center">
              <p className="text-sm text-gray-600">
                Already have an account?{' '}
                <Link href="/login" className="text-blue-600 hover:text-blue-700 font-semibold">
                  Sign in
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Details step
  return (
    <div className="min-h-full bg-gradient-to-br from-blue-50 to-indigo-100 flex flex-col">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-4">
        <button
          onClick={() => setStep('email')}
          className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors text-sm font-semibold"
        >
          ← Back
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md">
          {/* Header */}
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-gray-900 mb-1">Almost there!</h1>
            <p className="text-gray-600 text-sm">Complete your account setup</p>
          </div>

          {/* Error Message */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 flex items-start gap-3">
              <AlertCircle size={20} className="text-red-600 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <div className="text-sm font-semibold text-red-900">Error</div>
                <div className="text-xs text-red-700">{error}</div>
              </div>
            </div>
          )}

          {/* Registration Form */}
          <form onSubmit={handleRegister} className="space-y-4">
            {/* Email Display */}
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
              <p className="text-xs text-gray-600 mb-1">Email</p>
              <p className="text-sm font-semibold text-gray-900">{email}</p>
            </div>

            {/* Full Name Input */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
                disabled={isLoading}
              />
            </div>

            {/* Password Input */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    validatePassword(e.target.value);
                  }}
                  placeholder="Create a strong password"
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
                  disabled={isLoading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>

              {/* Password Strength Indicator */}
              {password && (
                <div className="mt-3">
                  <div className="flex gap-1 mb-2">
                    <div
                      className={`flex-1 h-2 rounded ${
                        passwordStrength.valid ? 'bg-green-500' : 'bg-red-500'
                      }`}
                    />
                  </div>
                  {passwordStrength.errors.length > 0 && (
                    <ul className="text-xs text-red-600 space-y-1">
                      {passwordStrength.errors.map((err, idx) => (
                        <li key={idx} className="flex items-center gap-1">
                          <X size={14} />
                          {err}
                        </li>
                      ))}
                    </ul>
                  )}
                  {passwordStrength.valid && (
                    <p className="text-xs text-green-600 flex items-center gap-1">
                      <Check size={14} />
                      Strong password
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Confirm Password Input */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Confirm Password
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm your password"
                className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
                disabled={isLoading}
              />
              {confirmPassword && (
                <p className={`text-xs mt-2 flex items-center gap-1 ${password === confirmPassword ? 'text-green-600' : 'text-red-600'}`}>
                  {password === confirmPassword ? (
                    <>
                      <Check size={14} />
                      Passwords match
                    </>
                  ) : (
                    <>
                      <X size={14} />
                      Passwords do not match
                    </>
                  )}
                </p>
              )}
            </div>

            {/* Sign Up Button */}
            <button
              type="submit"
              disabled={
                isLoading ||
                !fullName ||
                !passwordStrength.valid ||
                !confirmPassword ||
                password !== confirmPassword
              }
              className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:bg-gray-300 text-white py-3 rounded-xl font-semibold active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-6"
            >
              {isLoading ? (
                <>
                  <Loader2 size={20} className="animate-spin" />
                  Creating Account...
                </>
              ) : (
                'Create Account'
              )}
            </button>
          </form>

          {/* Footer */}
          <div className="mt-6 text-center">
            <p className="text-sm text-gray-600">
              Already have an account?{' '}
              <Link href="/login" className="text-blue-600 hover:text-blue-700 font-semibold">
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
