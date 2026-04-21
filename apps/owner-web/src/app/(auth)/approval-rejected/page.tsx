'use client';

import { useRouter } from 'next/navigation';
import { XCircle, ArrowRight, Mail, RefreshCw } from 'lucide-react';

export default function ApprovalRejectedPage() {
  const router = useRouter();

  return (
    <div className="min-h-full bg-gray-50 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm">
        {/* Rejection Icon */}
        <div className="text-center mb-6">
          <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <XCircle size={48} className="text-red-600" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Registration Not Approved</h1>
          <p className="text-sm text-gray-600">
            Unfortunately, your shop registration was not approved at this time
          </p>
        </div>

        {/* Reason Card */}
        <div className="bg-white rounded-2xl border border-gray-200 p-6 mb-4">
          <div className="text-sm font-bold text-gray-900 mb-3">Reason for Rejection</div>
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-4">
            <p className="text-sm text-red-800">
              Unable to verify business address. Please ensure all information is accurate and try again.
            </p>
          </div>

          <div className="space-y-2 text-xs text-gray-600">
            <div className="flex items-start gap-2">
              <span className="text-red-500 mt-0.5">•</span>
              <span>Double-check your business address is correct</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-red-500 mt-0.5">•</span>
              <span>Ensure your email and phone number are valid</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-red-500 mt-0.5">•</span>
              <span>Provide accurate business documentation if requested</span>
            </div>
          </div>
        </div>

        {/* Next Steps */}
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 mb-4">
          <div className="text-sm font-bold text-blue-900 mb-2">What You Can Do</div>
          <ul className="space-y-2 text-xs text-blue-700">
            <li className="flex items-start gap-2">
              <span className="text-blue-500 mt-0.5">•</span>
              <span>Review and update your shop information</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-blue-500 mt-0.5">•</span>
              <span>Contact support if you need assistance</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-blue-500 mt-0.5">•</span>
              <span>Resubmit your application with corrected details</span>
            </li>
          </ul>
        </div>

        {/* Contact Support */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 mb-4">
          <div className="text-sm font-bold text-gray-900 mb-3">Need Help?</div>
          <a
            href="mailto:support@carwash.com"
            className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl active:bg-gray-100 transition-colors"
          >
            <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
              <Mail size={18} className="text-purple-600" />
            </div>
            <div className="flex-1 text-left">
              <div className="text-xs text-gray-500">Contact Support</div>
              <div className="text-sm font-semibold text-gray-900">support@carwash.com</div>
            </div>
          </a>
        </div>

        {/* Action Buttons */}
        <div className="space-y-3">
          <button
            onClick={() => router.push('/shop-setup')}
            className="w-full bg-teal-500 text-white py-4 rounded-2xl font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform"
          >
            <RefreshCw size={20} />
            Resubmit Application
          </button>

          <button
            onClick={() => router.push('/')}
            className="w-full bg-white border border-gray-300 text-gray-700 py-3 rounded-xl font-semibold active:scale-95 transition-transform"
          >
            Back to Home
          </button>
        </div>
      </div>
    </div>
  );
}
