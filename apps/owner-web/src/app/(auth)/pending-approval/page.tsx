'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/contexts/AuthContext';
import { Clock, CheckCircle, XCircle, Mail, Phone, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

export default function PendingApprovalPage() {
  const router = useRouter();
  const { user, updateRegistrationStatus, logout } = useAuth();
  const [isSimulating, setIsSimulating] = useState(false);

  // Simulate approval/rejection for demo purposes
  const simulateApproval = async (approved: boolean) => {
    setIsSimulating(true);
    await new Promise(resolve => setTimeout(resolve, 2000));

    if (approved) {
      updateRegistrationStatus('approved');
      toast.success('Your shop has been approved!');
      router.push('/approval-success');
    } else {
      updateRegistrationStatus('rejected');
      toast.error('Your registration was not approved');
      router.push('/approval-rejected');
    }

    setIsSimulating(false);
  };

  const handleLogout = () => {
    logout();
    router.push('/');
  };

  return (
    <div className="min-h-full bg-gray-50 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm">
        {/* Status Icon */}
        <div className="text-center mb-6">
          <div className="w-20 h-20 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4 relative">
            <Clock size={40} className="text-amber-600" />
            <div className="absolute -bottom-1 -right-1 w-6 h-6 bg-amber-500 rounded-full flex items-center justify-center">
              <RefreshCw size={14} className="text-white animate-spin" />
            </div>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Pending Review</h1>
          <p className="text-sm text-gray-600">
            Your shop registration is being reviewed by our admin team
          </p>
        </div>

        {/* Status Card */}
        <div className="bg-white rounded-2xl border border-gray-200 p-6 mb-4">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-amber-500 rounded-full animate-pulse" />
              <span className="text-sm font-bold text-gray-900">Under Review</span>
            </div>
            <span className="text-xs text-gray-500">Submitted today</span>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-4">
            <div className="text-xs font-semibold text-amber-900 mb-1">Estimated Review Time</div>
            <div className="text-2xl font-bold text-amber-700">1-2 Business Days</div>
          </div>

          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-6 h-6 bg-green-100 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                <CheckCircle size={14} className="text-green-600" />
              </div>
              <div className="flex-1">
                <div className="text-sm font-semibold text-gray-900">Application Submitted</div>
                <div className="text-xs text-gray-500">Your shop details have been received</div>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-6 h-6 bg-amber-100 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                <Clock size={14} className="text-amber-600" />
              </div>
              <div className="flex-1">
                <div className="text-sm font-semibold text-gray-900">Admin Review</div>
                <div className="text-xs text-gray-500">Verifying business information</div>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-6 h-6 bg-gray-200 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                <CheckCircle size={14} className="text-gray-400" />
              </div>
              <div className="flex-1">
                <div className="text-sm font-semibold text-gray-400">Approval Decision</div>
                <div className="text-xs text-gray-400">Pending review completion</div>
              </div>
            </div>
          </div>
        </div>

        {/* What Happens Next */}
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 mb-4">
          <div className="text-sm font-bold text-blue-900 mb-2">What happens next?</div>
          <ul className="space-y-2 text-xs text-blue-700">
            <li className="flex items-start gap-2">
              <span className="text-blue-500 mt-0.5">•</span>
              <span>Our team will verify your business information</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-blue-500 mt-0.5">•</span>
              <span>You'll receive an email notification once reviewed</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-blue-500 mt-0.5">•</span>
              <span>If approved, you'll get instant access to the dashboard</span>
            </li>
          </ul>
        </div>

        {/* Contact Support */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 mb-4">
          <div className="text-sm font-bold text-gray-900 mb-3">Need Help?</div>
          <div className="space-y-2">
            <a
              href="mailto:support@carwash.com"
              className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl active:bg-gray-100 transition-colors"
            >
              <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                <Mail size={18} className="text-purple-600" />
              </div>
              <div className="flex-1 text-left">
                <div className="text-xs text-gray-500">Email Support</div>
                <div className="text-sm font-semibold text-gray-900">support@carwash.com</div>
              </div>
            </a>

            <a
              href="tel:+15551234567"
              className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl active:bg-gray-100 transition-colors"
            >
              <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
                <Phone size={18} className="text-green-600" />
              </div>
              <div className="flex-1 text-left">
                <div className="text-xs text-gray-500">Phone Support</div>
                <div className="text-sm font-semibold text-gray-900">(555) 123-4567</div>
              </div>
            </a>
          </div>
        </div>

        {/* Demo Simulation Buttons */}
        <div className="bg-gray-100 rounded-2xl p-4 mb-4">
          <div className="text-xs font-bold text-gray-500 uppercase mb-3 text-center">Demo Actions</div>
          <div className="space-y-2">
            <button
              onClick={() => simulateApproval(true)}
              disabled={isSimulating}
              className="w-full bg-green-500 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-50"
            >
              <CheckCircle size={18} />
              Simulate Approval
            </button>
            <button
              onClick={() => simulateApproval(false)}
              disabled={isSimulating}
              className="w-full bg-red-500 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-50"
            >
              <XCircle size={18} />
              Simulate Rejection
            </button>
          </div>
        </div>

        {/* Logout */}
        <button
          onClick={handleLogout}
          className="w-full bg-white border border-gray-300 text-gray-700 py-3 rounded-xl font-semibold active:scale-95 transition-transform"
        >
          Sign Out
        </button>
      </div>
    </div>
  );
}
