'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/contexts/AuthContext';
import { User, Phone, Loader2, AlertCircle, ArrowLeft, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { PhoneInput } from '@/app/components/ui/phone-input';
import { API_URL } from '@/lib/api-base';
import {
  isPhotoWithinLimit,
  photoSizeErrorMessage,
  MAX_PHOTO_UPLOAD_LABEL,
} from '@/lib/upload-limits';

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to read file'));
        return;
      }
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function photoContentType(file: File): string {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/jpg') return 'image/jpeg';
  if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mime)) {
    return mime;
  }
  const name = file.name.toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

export default function SetupProfilePage() {
  const router = useRouter();
  const { user, token, updateProfile, isLoading: authLoading } = useAuth();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [contactNumber, setContactNumber] = useState(user?.contact_number || '');
  const [profileImage, setProfileImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user?.full_name && !fullName) setFullName(user.full_name);
    if (user?.contact_number && !contactNumber) setContactNumber(user.contact_number);
  }, [user, fullName, contactNumber]);

  // Redirect if not authenticated or wrong role
  if (!authLoading && (!user || user.role !== 'customer')) {
    router.push('/login');
    return null;
  }

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!isPhotoWithinLimit(file)) {
        toast.error(photoSizeErrorMessage());
        return;
      }
      setProfileImage(file);
      // Create preview URL
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreviewUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!fullName) {
      setError('Please enter your full name');
      return;
    }

    if (!contactNumber) {
      setError('Please enter a contact number');
      return;
    }

    setIsLoading(true);

    try {
      if (!token) {
        throw new Error('You are not signed in');
      }

      let photoUrl: string | undefined;
      if (profileImage) {
        const imageData = await fileToBase64(profileImage);
        const uploadRes = await fetch(`${API_URL}/auth/upload-profile-photo`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            image_data: imageData,
            content_type: photoContentType(profileImage),
          }),
        });
        const uploadData = (await uploadRes.json().catch(() => ({}))) as {
          photo_url?: string;
          error?: string;
        };
        if (!uploadRes.ok) {
          throw new Error(uploadData.error || 'Photo upload failed');
        }
        photoUrl = uploadData.photo_url;
      }

      await updateProfile(fullName.trim(), contactNumber.trim(), photoUrl);
      toast.success('Profile updated successfully!');
      router.push('/customer-dashboard');
    } catch (err: any) {
      setError(err.message || 'Failed to update profile. Please try again.');
      toast.error('Update failed');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSkip = () => {
    toast.info('You can complete your profile later');
    router.push('/customer-dashboard');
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
        <div className="w-full max-w-md">
          {/* Header */}
          <div className="text-center mb-8">
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Complete Your Profile</h1>
            <p className="text-sm text-gray-600">
              Help us personalize your experience. This information will be used for notifications and support.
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

          {/* Profile Picture Upload */}
          <div className="mb-6">
            <label className="block text-sm font-semibold text-gray-700 mb-3">
              Profile Picture (Optional)
            </label>
            <div className="flex gap-4">
              {/* Preview */}
              <div className="flex-shrink-0">
                <div className="w-20 h-20 rounded-full bg-gray-200 flex items-center justify-center overflow-hidden border-2 border-dashed border-gray-300">
                  {previewUrl ? (
                    <img src={previewUrl} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <User size={40} className="text-gray-400" />
                  )}
                </div>
              </div>

              {/* Upload */}
              <div className="flex-1 flex flex-col justify-center">
                <label className="relative inline-flex items-center gap-2 px-4 py-2 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-gray-400 transition-colors">
                  <Upload size={18} className="text-gray-600" />
                  <span className="text-sm font-medium text-gray-700">Choose Photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                    className="hidden"
                    disabled={isLoading}
                  />
                </label>
                <p className="text-xs text-gray-500 mt-2">JPG, PNG up to {MAX_PHOTO_UPLOAD_LABEL}</p>
              </div>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Full Name */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Full Name *
              </label>
              <div className="relative">
                <User size={20} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="John Doe"
                  className="w-full pl-11 pr-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                  disabled={isLoading}
                />
              </div>
            </div>

            {/* Contact Number */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Contact Number *
              </label>
              <div className="relative">
                <Phone size={20} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
                <PhoneInput
                  value={contactNumber}
                  onChange={(e) => setContactNumber(e.target.value)}
                  className="w-full pl-11 pr-4 py-6 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent text-base"
                  disabled={isLoading}
                />
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full bg-teal-600 hover:bg-teal-700 text-white py-3 rounded-xl font-semibold active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed mt-6"
            >
              {isLoading ? (
                <>
                  <Loader2 size={20} className="animate-spin inline mr-2" />
                  Saving...
                </>
              ) : (
                'Continue to Dashboard'
              )}
            </button>

            {/* Skip Button */}
            <button
              type="button"
              onClick={handleSkip}
              disabled={isLoading}
              className="w-full bg-white border-2 border-gray-300 text-gray-700 py-3 rounded-xl font-semibold hover:bg-gray-50 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Skip for Now
            </button>
          </form>

          {/* Info */}
          <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
            <p className="text-xs text-blue-700">
              <strong>Note:</strong> You can update your profile information anytime from your account settings.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
