'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/contexts/AuthContext';
import { Mail, User, Loader2, ArrowLeft, AlertCircle, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const [step, setStep] = useState<'role' | 'details'>('role');
  const [role, setRole] = useState<'owner' | 'customer'>('owner');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({});

  const validateForm = () => {
    const newErrors: { name?: string; email?: string } = {};

    if (!name.trim()) {
      newErrors.name = 'Name is required';
    } else if (name.trim().length < 2) {
      newErrors.name = 'Name must be at least 2 characters';
    }

    if (!email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      newErrors.email = 'Please enter a valid email address';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleGoogleRegister = async () => {
    if (!validateForm()) {
      return;
    }

    setIsLoading(true);

    try {
      await register(email, name, role);
      toast.success('Account created successfully!');

      if (role === 'owner') {
        router.push('/shop-setup');
      } else {
        router.push('/');
      }
    } catch (err) {
      toast.error('Registration failed');
    } finally {
      setIsLoading(false);
    }
  };

  if (step === 'role') {
    return (
      <div className="min-h-full bg-gray-50 flex flex-col">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-4 py-4">
          <button
            onClick={() => router.push('/')}
            className="flex items-center gap-2 text-gray-600 active:text-gray-900"
          >
            <ArrowLeft size={20} />
            <span className="text-sm font-semibold">Back</span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 flex flex-col items-center justify-center p-6">
          <div className="w-full max-w-sm">
            <div className="text-center mb-8">
              <h1 className="text-2xl font-bold text-gray-900 mb-2">Join CARWASH</h1>
              <p className="text-sm text-gray-600">Choose your account type</p>
            </div>

            <div className="space-y-3 mb-6">
              <button
                onClick={() => setRole('owner')}
                className={`w-full p-6 rounded-2xl border-2 transition-all active:scale-95 ${
                  role === 'owner'
                    ? 'border-teal-500 bg-teal-50'
                    : 'border-gray-200 bg-white'
                }`}
              >
                <div className="flex items-start gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                    role === 'owner' ? 'bg-teal-500' : 'bg-gray-100'
                  }`}>
                    <User size={24} className={role === 'owner' ? 'text-white' : 'text-gray-400'} />
                  </div>
                  <div className="flex-1 text-left">
                    <div className="font-bold text-gray-900 mb-1 flex items-center gap-2">
                      Business Owner
                      {role === 'owner' && <CheckCircle size={16} className="text-teal-600" />}
                    </div>
                    <p className="text-xs text-gray-600">
                      Manage your car wash business, staff, and operations
                    </p>
                  </div>
                </div>
              </button>

              <button
                onClick={() => setRole('customer')}
                className={`w-full p-6 rounded-2xl border-2 transition-all active:scale-95 ${
                  role === 'customer'
                    ? 'border-teal-500 bg-teal-50'
                    : 'border-gray-200 bg-white'
                }`}
              >
                <div className="flex items-start gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                    role === 'customer' ? 'bg-teal-500' : 'bg-gray-100'
                  }`}>
                    <User size={24} className={role === 'customer' ? 'text-white' : 'text-gray-400'} />
                  </div>
                  <div className="flex-1 text-left">
                    <div className="font-bold text-gray-900 mb-1 flex items-center gap-2">
                      Customer
                      {role === 'customer' && <CheckCircle size={16} className="text-teal-600" />}
                    </div>
                    <p className="text-xs text-gray-600">
                      Book car wash appointments and track services
                    </p>
                  </div>
                </div>
              </button>
            </div>

            <button
              onClick={() => setStep('details')}
              className="w-full bg-teal-500 text-white py-4 rounded-2xl font-bold active:scale-95 transition-transform"
            >
              Continue as {role === 'owner' ? 'Business Owner' : 'Customer'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-gray-50 flex flex-col">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-4">
        <button
          onClick={() => setStep('role')}
          className="flex items-center gap-2 text-gray-600 active:text-gray-900"
        >
          <ArrowLeft size={20} />
          <span className="text-sm font-semibold">Back</span>
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="text-center mb-8">
            <div className="w-20 h-20 bg-teal-500 rounded-3xl flex items-center justify-center mx-auto mb-4 shadow-lg">
              <span className="text-white font-bold text-2xl">C</span>
            </div>
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Create Account</h1>
            <p className="text-sm text-gray-600">
              {role === 'owner' ? 'Register your car wash business' : 'Join as a customer'}
            </p>
          </div>

          {/* Form */}
          <div className="space-y-4 mb-6">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Full Name
              </label>
              <div className="relative">
                <User size={20} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="John Doe"
                  className={`w-full pl-11 pr-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                    errors.name ? 'border-red-300' : 'border-gray-200'
                  }`}
                  disabled={isLoading}
                />
              </div>
              {errors.name && (
                <div className="flex items-center gap-1.5 mt-2 text-red-600">
                  <AlertCircle size={14} />
                  <span className="text-xs">{errors.name}</span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Email Address
              </label>
              <div className="relative">
                <Mail size={20} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your.email@example.com"
                  className={`w-full pl-11 pr-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                    errors.email ? 'border-red-300' : 'border-gray-200'
                  }`}
                  disabled={isLoading}
                />
              </div>
              {errors.email && (
                <div className="flex items-center gap-1.5 mt-2 text-red-600">
                  <AlertCircle size={14} />
                  <span className="text-xs">{errors.email}</span>
                </div>
              )}
            </div>
          </div>

          {/* Google Sign Up Button */}
          <button
            onClick={handleGoogleRegister}
            disabled={isLoading}
            className="w-full bg-white border-2 border-gray-300 text-gray-700 py-3.5 rounded-xl font-bold flex items-center justify-center gap-3 active:scale-95 transition-transform disabled:opacity-50 disabled:cursor-not-allowed mb-4 shadow-sm"
          >
            {isLoading ? (
              <Loader2 size={20} className="animate-spin" />
            ) : (
              <>
                <svg className="w-5 h-5" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                Continue with Google
              </>
            )}
          </button>

          {/* Login Link */}
          <div className="text-center">
            <p className="text-sm text-gray-600">
              Already have an account?{' '}
              <button
                onClick={() => router.push('/login')}
                className="text-teal-600 font-semibold hover:text-teal-700"
              >
                Sign in
              </button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
