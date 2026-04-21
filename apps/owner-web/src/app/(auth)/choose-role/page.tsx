'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/contexts/AuthContext';
import { Store, Users, Loader2, AlertCircle, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';

export default function ChooseRolePage() {
  const router = useRouter();
  const { user, selectRole, isLoading: authLoading } = useAuth();
  const [selectedRole, setSelectedRole] = useState<'customer' | 'owner' | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  // Redirect if not authenticated
  if (!authLoading && !user) {
    router.push('/login');
    return null;
  }

  const handleSelectRole = async (role: 'customer' | 'owner') => {
    setError('');
    setSelectedRole(role);
    setIsLoading(true);

    try {
      await selectRole(role);
      toast.success(`You've selected ${role === 'customer' ? 'Customer' : 'Shop Owner'} role!`);

      // Redirect based on role
      if (role === 'customer') {
        router.push('/setup-profile');
      } else {
        router.push('/shop-setup');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to select role. Please try again.');
      toast.error('Selection failed');
      setSelectedRole(null);
    } finally {
      setIsLoading(false);
    }
  };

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
        <div className="w-full max-w-2xl">
          {/* Header */}
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold text-gray-900 mb-2">What brings you here?</h1>
            <p className="text-gray-600">
              Choose your role to get started. You can change this later from your settings.
            </p>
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

          {/* Role Selection Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            {/* Customer Card */}
            <button
              onClick={() => handleSelectRole('customer')}
              disabled={isLoading}
              className={`relative p-8 rounded-2xl border-2 transition-all text-left ${
                selectedRole === 'customer'
                  ? 'border-teal-500 bg-teal-50 shadow-lg'
                  : 'border-gray-200 bg-white hover:border-teal-300 active:scale-95'
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              {/* Selection Indicator */}
              {selectedRole === 'customer' && (
                <div className="absolute top-4 right-4 w-6 h-6 bg-teal-500 rounded-full flex items-center justify-center">
                  <svg className="w-4 h-4 text-white" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                </div>
              )}

              {/* Icon */}
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-4 ${
                selectedRole === 'customer' ? 'bg-teal-100' : 'bg-gray-100'
              }`}>
                <Users size={32} className={selectedRole === 'customer' ? 'text-teal-600' : 'text-gray-600'} />
              </div>

              {/* Title and Description */}
              <h3 className="text-xl font-bold text-gray-900 mb-2">I'm Looking for a Car Wash</h3>
              <p className="text-sm text-gray-600 mb-4">
                Find nearby car wash shops, book appointments, track your queue, and earn loyalty rewards.
              </p>

              {/* Features */}
              <ul className="space-y-2 text-sm text-gray-700">
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 bg-teal-500 rounded-full"></span>
                  Real-time queue tracking
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 bg-teal-500 rounded-full"></span>
                  Easy appointment booking
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 bg-teal-500 rounded-full"></span>
                  Earn loyalty points
                </li>
              </ul>

              {/* Loading State */}
              {selectedRole === 'customer' && isLoading && (
                <div className="mt-4 flex items-center justify-center">
                  <Loader2 size={20} className="animate-spin text-teal-600" />
                </div>
              )}
            </button>

            {/* Shop Owner Card */}
            <button
              onClick={() => handleSelectRole('owner')}
              disabled={isLoading}
              className={`relative p-8 rounded-2xl border-2 transition-all text-left ${
                selectedRole === 'owner'
                  ? 'border-blue-500 bg-blue-50 shadow-lg'
                  : 'border-gray-200 bg-white hover:border-blue-300 active:scale-95'
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              {/* Selection Indicator */}
              {selectedRole === 'owner' && (
                <div className="absolute top-4 right-4 w-6 h-6 bg-blue-500 rounded-full flex items-center justify-center">
                  <svg className="w-4 h-4 text-white" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                </div>
              )}

              {/* Icon */}
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-4 ${
                selectedRole === 'owner' ? 'bg-blue-100' : 'bg-gray-100'
              }`}>
                <Store size={32} className={selectedRole === 'owner' ? 'text-blue-600' : 'text-gray-600'} />
              </div>

              {/* Title and Description */}
              <h3 className="text-xl font-bold text-gray-900 mb-2">I Operate a Car Wash</h3>
              <p className="text-sm text-gray-600 mb-4">
                Manage your shop's queue, accept appointments, track analytics, and grow your business.
              </p>

              {/* Features */}
              <ul className="space-y-2 text-sm text-gray-700">
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 bg-blue-500 rounded-full"></span>
                  Queue management dashboard
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 bg-blue-500 rounded-full"></span>
                  Appointment scheduling
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 bg-blue-500 rounded-full"></span>
                  Business analytics
                </li>
              </ul>

              {/* Loading State */}
              {selectedRole === 'owner' && isLoading && (
                <div className="mt-4 flex items-center justify-center">
                  <Loader2 size={20} className="animate-spin text-blue-600" />
                </div>
              )}
            </button>
          </div>

          {/* Info Text */}
          <div className="text-center">
            <p className="text-xs text-gray-500">
              Need help choosing? Contact our support team at support@washqueue.com
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
