'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/contexts/AuthContext';
import { Clock, CheckCircle, XCircle, Mail, Phone, RefreshCw, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  parseReviewNotes,
  REJECTION_FIELD_LABELS,
  type ParsedReviewNotes,
} from '@/lib/review-notes';

export default function PendingApprovalPage() {
  const router = useRouter();
  const { user, token, logout } = useAuth();
  const [isChecking, setIsChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [isReturned, setIsReturned] = useState(false);
  const [shopName, setShopName] = useState<string | null>(null);
  const [notes, setNotes] = useState<ParsedReviewNotes>({
    fields: [],
    message: null,
    required_fixes: [],
    raw_text: null,
  });

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

  useEffect(() => {
    let timeoutId: NodeJS.Timeout;

    const checkStatus = async () => {
      if (!token) return;
      
      try {
        setIsChecking(true);
        const response = await fetch(`${API_URL}/owners/shop-registration`, {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (!response.ok) {
          throw new Error('Failed to fetch status');
        }

        const data = await response.json();
        const latest = data.latest_shop_registration;
        const status = (latest?.status || data.owner_registration_status || '').toLowerCase();

        if (status === 'approved') {
          toast.success('Your shop has been approved!');
          router.push('/approval-success');
        } else if (status === 'rejected') {
          toast.error('Your registration was not approved');
          router.push('/approval-rejected');
        } else if (status === 'under_review') {
          setIsReturned(true);
          setShopName(latest?.shop_name ? String(latest.shop_name) : null);
          setNotes(parseReviewNotes(latest?.review_notes));
        } else {
          setIsReturned(false);
          timeoutId = setTimeout(checkStatus, 30000);
        }
      } catch (err: any) {
        console.error('Status check error:', err);
        setError('Unable to reach server to check status');
        timeoutId = setTimeout(checkStatus, 60000);
      } finally {
        setIsChecking(false);
      }
    };

    checkStatus();

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [token, router, API_URL]);

  const handleLogout = () => {
    setShowLogoutConfirm(true);
  };

  const confirmLogout = () => {
    setShowLogoutConfirm(false);
    logout();
    router.push('/');
  };

  const handleManualRefresh = () => {
    // Just trigger a page reload which will restart the effect immediately
    window.location.reload();
  };

  return (
    <div className="min-h-full bg-gray-50 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm">
        {/* Status Icon */}
        <div className="text-center mb-6">
          <div className="w-20 h-20 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4 relative">
            <Clock size={40} className="text-amber-600" />
            {isChecking && (
              <div className="absolute -bottom-1 -right-1 w-6 h-6 bg-amber-500 rounded-full flex items-center justify-center">
                <RefreshCw size={14} className="text-white animate-spin" />
              </div>
            )}
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">
            {isReturned ? 'Updates requested' : 'Pending Review'}
          </h1>
          <p className="text-sm text-gray-600">
            {isReturned
              ? (shopName
                  ? `${shopName} was returned so you can fix the items below and resubmit.`
                  : 'Admin returned your application. Fix the items below and resubmit.')
              : 'Your shop registration is being reviewed by our admin team'}
          </p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-4 flex items-start gap-3">
            <AlertCircle size={20} className="text-red-600 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <div className="text-sm font-semibold text-red-900">Connection Error</div>
              <div className="text-xs text-red-700">{error}</div>
            </div>
          </div>
        )}

        {/* Status Card */}
        <div className="bg-white rounded-2xl border border-gray-200 p-6 mb-4">
          {isReturned ? (
            <div className="space-y-3">
              {(notes.message || notes.raw_text) && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-left">
                  <div className="text-xs font-bold uppercase tracking-wide text-amber-800 mb-2">Admin note</div>
                  <p className="text-sm text-amber-950 whitespace-pre-wrap">
                    {notes.message || notes.raw_text}
                  </p>
                </div>
              )}
              {notes.fields.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-left">
                  <div className="text-xs font-bold uppercase tracking-wide text-amber-800 mb-2">What needs fixing</div>
                  <ul className="space-y-1 text-sm text-amber-950">
                    {notes.fields.map((code) => (
                      <li key={code}>• {REJECTION_FIELD_LABELS[code] || code}</li>
                    ))}
                  </ul>
                </div>
              )}
              {notes.required_fixes.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-left">
                  <div className="text-xs font-bold uppercase tracking-wide text-amber-800 mb-2">Required fixes</div>
                  <ul className="space-y-1 text-sm text-amber-950">
                    {notes.required_fixes.map((line, index) => (
                      <li key={`${line}-${index}`}>• {line}</li>
                    ))}
                  </ul>
                </div>
              )}
              <button
                onClick={() => router.push('/shop-setup')}
                className="w-full bg-teal-500 text-white py-3 rounded-xl font-bold"
              >
                Fix and resubmit
              </button>
            </div>
          ) : (
          <>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${isChecking ? 'bg-amber-500 animate-pulse' : 'bg-gray-400'}`} />
              <span className="text-sm font-bold text-gray-900">
                {isChecking ? 'Checking status...' : 'Under Review'}
              </span>
            </div>
            <button 
              onClick={handleManualRefresh}
              className="text-xs text-teal-600 font-semibold hover:text-teal-800"
            >
              Refresh
            </button>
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
          </>
          )}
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
              <span>You'll get an in-app notification once reviewed</span>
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

        {/* Logout */}
        <button
          onClick={handleLogout}
          className="w-full bg-white border border-gray-300 text-gray-700 py-3 rounded-xl font-semibold active:scale-95 transition-transform"
        >
          Sign Out
        </button>
      </div>

      {showLogoutConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-gray-900">Log Out</h3>
            <p className="text-sm text-gray-600">Are you sure you want to log out?</p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 py-3 rounded-xl bg-gray-100 text-gray-700 text-sm font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmLogout}
                className="flex-1 py-3 rounded-xl bg-red-500 text-white text-sm font-bold"
              >
                Log Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
