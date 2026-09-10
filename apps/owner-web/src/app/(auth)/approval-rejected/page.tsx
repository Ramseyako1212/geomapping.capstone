'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { XCircle, ArrowLeft, RefreshCw, Loader2, AlertCircle } from 'lucide-react';
import { useAuth } from '@/app/contexts/AuthContext';
import {
  parseReviewNotes,
  REJECTION_FIELD_LABELS,
  type ParsedReviewNotes,
} from '@/lib/review-notes';

export default function ApprovalRejectedPage() {
  const router = useRouter();
  const { token, logout, isLoading: authLoading } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [shopName, setShopName] = useState<string | null>(null);
  const [notes, setNotes] = useState<ParsedReviewNotes>({
    fields: [],
    message: null,
    required_fixes: [],
    raw_text: null,
  });
  const [error, setError] = useState<string | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (authLoading) return;
      if (!token) {
        router.replace('/login');
        return;
      }
      setIsLoading(true);
      setError(null);
      try {
        const response = await fetch(`${API_URL}/owners/shop-registration`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Failed to load rejection details');
        }
        if (cancelled) return;

        const latest = data.latest_shop_registration;
        const status = (latest?.status || data.owner_registration_status || '').toLowerCase();
        if (status === 'approved') {
          router.replace('/approval-success');
          return;
        }
        if (status === 'pending' || status === 'under_review') {
          router.replace('/pending-approval');
          return;
        }

        setShopName(latest?.shop_name ? String(latest.shop_name) : null);
        setNotes(parseReviewNotes(latest?.review_notes));
      } catch (err: unknown) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load rejection details');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [API_URL, authLoading, router, token]);

  const hasStructuredReasons =
    notes.fields.length > 0 || notes.required_fixes.length > 0 || Boolean(notes.message);
  const fallbackText =
    notes.raw_text ||
    'Your shop registration was not approved. Please update your details and resubmit.';

  return (
    <div className="min-h-full bg-gray-50 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm text-center">
        <div className="mb-6">
          <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <XCircle size={48} className="text-red-600" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Registration Not Approved</h1>
          <p className="text-sm text-gray-600 leading-relaxed">
            {shopName
              ? `${shopName} was not approved. Fix the items below and resubmit.`
              : 'Your shop registration was not approved at this time.'}
          </p>
        </div>

        {isLoading ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-6 mb-4 flex items-center justify-center gap-2 text-sm text-gray-600">
            <Loader2 size={18} className="animate-spin" />
            Loading admin feedback…
          </div>
        ) : error ? (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 mb-4 flex items-start gap-3 text-left">
            <AlertCircle size={18} className="text-red-600 mt-0.5 shrink-0" />
            <p className="text-sm text-red-800">{error}</p>
          </div>
        ) : (
          <div className="space-y-3 mb-4">
            {(notes.message || !hasStructuredReasons) && (
              <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
                <div className="text-xs font-bold uppercase tracking-wide text-red-700 mb-2">
                  Admin note
                </div>
                <p className="text-sm text-red-800 whitespace-pre-wrap leading-relaxed">
                  {notes.message || fallbackText}
                </p>
              </div>
            )}

            {notes.fields.length > 0 && (
              <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
                <div className="text-xs font-bold uppercase tracking-wide text-red-700 mb-3">
                  What needs fixing
                </div>
                <ul className="space-y-2 text-sm text-red-900">
                  {notes.fields.map((code) => (
                    <li key={code}>• {REJECTION_FIELD_LABELS[code] || code}</li>
                  ))}
                </ul>
              </div>
            )}

            {notes.required_fixes.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                <div className="text-xs font-bold uppercase tracking-wide text-amber-800 mb-3">
                  Required fixes
                </div>
                <ul className="space-y-2 text-sm text-amber-950">
                  {notes.required_fixes.map((line, index) => (
                    <li key={`${line}-${index}`}>• {line}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 mb-4">
          <div className="text-sm font-bold text-blue-900 mb-2">What You Can Do</div>
          <ul className="space-y-2 text-xs text-blue-700">
            <li>• Update the flagged shop details and documents</li>
            <li>• Resubmit so admin can review the corrected application</li>
          </ul>
        </div>

        <div className="space-y-3">
          <button
            onClick={() => router.push('/shop-setup')}
            className="w-full bg-teal-500 text-white py-4 px-4 rounded-2xl font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform"
          >
            <RefreshCw size={20} className="shrink-0" />
            <span className="leading-tight">Resubmit Application</span>
          </button>

          <button
            onClick={() => setShowLogoutConfirm(true)}
            className="w-full bg-white border border-gray-300 text-gray-700 py-3 rounded-xl font-semibold active:scale-95 transition-transform flex items-center justify-center gap-2"
          >
            <ArrowLeft size={18} className="shrink-0" />
            Sign Out
          </button>
        </div>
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
                onClick={() => {
                  setShowLogoutConfirm(false);
                  logout();
                  router.push('/');
                }}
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
