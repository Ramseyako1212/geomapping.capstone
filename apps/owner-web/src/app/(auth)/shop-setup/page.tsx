'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/contexts/AuthContext';
import { Store, Phone, Mail, Clock, CheckCircle, AlertCircle, ArrowRight, ArrowLeft, Upload, FileText, Image as ImageIcon, FileCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { PhoneInput } from '@/app/components/ui/phone-input';
import { uploadOwnerDocument } from '@/lib/document-upload';
import {
  isPhotoWithinLimit,
  photoSizeErrorMessage,
  MAX_PHOTO_UPLOAD_LABEL,
} from '@/lib/upload-limits';
import {
  isOwnerShopLocationAllowed,
  getOwnerShopZoneName,
  OWNER_SHOP_GEOFENCE_ERROR,
} from '@/lib/shop-geofence';

interface ShopDetails {
  name: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  email: string;
  latitude: string;
  longitude: string;
  businessPermit: File | null;
  idFront: File | null;
  idBack: File | null;
}

export default function ShopSetupPage() {
  const router = useRouter();
  const { user, token } = useAuth();
  const [step, setStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGateLoading, setIsGateLoading] = useState(true);
  const [details, setDetails] = useState<ShopDetails>({
    name: '',
    address: '',
    city: '',
    state: '',
    zip: '',
    phone: '',
    email: '',
    latitude: '',
    longitude: '',
    businessPermit: null,
    idFront: null,
    idBack: null,
  });
  const [errors, setErrors] = useState<Partial<Record<keyof ShopDetails, string>>>({});
  
  const permitInputRef = useRef<HTMLInputElement>(null);
  const idFrontInputRef = useRef<HTMLInputElement>(null);
  const idBackInputRef = useRef<HTMLInputElement>(null);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

  // Reject is final — never let rejected owners use shop setup / resubmit.
  // Return (under_review) and first-time / missing apps may continue here.
  useEffect(() => {
    if (!token) {
      setIsGateLoading(false);
      return;
    }
    let cancelled = false;
    const gate = async () => {
      try {
        const response = await fetch(`${API_URL}/owners/shop-registration`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to load registration status');
        if (cancelled) return;
        const status = String(
          data.latest_shop_registration?.status || data.owner_registration_status || ''
        ).toLowerCase();
        if (status === 'rejected') {
          router.replace('/approval-rejected');
          return;
        }
        if (status === 'pending') {
          router.replace('/pending-approval');
          return;
        }
        // under_review → stay (Fix and resubmit). approved → dashboard.
        if (status === 'approved') {
          router.replace('/owner-dashboard');
          return;
        }
      } catch {
        // Allow form if status check fails (first-time owners may have no row yet).
      } finally {
        if (!cancelled) setIsGateLoading(false);
      }
    };
    gate();
    return () => {
      cancelled = true;
    };
  }, [API_URL, router, token]);

  const latNum = details.latitude.trim() === '' ? NaN : Number(details.latitude);
  const lngNum = details.longitude.trim() === '' ? NaN : Number(details.longitude);
  const coordsReady = Number.isFinite(latNum) && Number.isFinite(lngNum);
  const locationAllowed = coordsReady ? isOwnerShopLocationAllowed(latNum, lngNum) : null;
  const locationZone = coordsReady ? getOwnerShopZoneName(latNum, lngNum) : null;

  const validateStep = (currentStep: number) => {
    const newErrors: Partial<Record<keyof ShopDetails, string>> = {};

    if (currentStep === 1) {
      if (!details.name.trim()) newErrors.name = 'Shop name is required';
      if (!details.address.trim()) newErrors.address = 'Address is required';
      if (!details.city.trim()) newErrors.city = 'City is required';
      if (!details.state.trim()) newErrors.state = 'State is required';
      if (!details.zip.trim()) newErrors.zip = 'ZIP code is required';
      else if (!/^\d{5}$/.test(details.zip)) newErrors.zip = 'Invalid ZIP code';
      if (!details.latitude.trim()) newErrors.latitude = 'Latitude is required';
      else if (Number(details.latitude) < -90 || Number(details.latitude) > 90) newErrors.latitude = 'Latitude must be between -90 and 90';
      if (!details.longitude.trim()) newErrors.longitude = 'Longitude is required';
      else if (Number(details.longitude) < -180 || Number(details.longitude) > 180) newErrors.longitude = 'Longitude must be between -180 and 180';
      if (
        !newErrors.latitude &&
        !newErrors.longitude &&
        !isOwnerShopLocationAllowed(Number(details.latitude), Number(details.longitude))
      ) {
        newErrors.latitude = 'Outside allowed service area';
        newErrors.longitude = OWNER_SHOP_GEOFENCE_ERROR;
      }
    } else if (currentStep === 2) {
      if (!details.phone.trim()) newErrors.phone = 'Phone number is required';
      else if (!/^\+639\d{9}$/.test(details.phone)) newErrors.phone = 'Enter a 10-digit mobile number (9XXXXXXXXX)';
      if (!details.email.trim()) newErrors.email = 'Email is required';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email)) newErrors.email = 'Invalid email';
    } else if (currentStep === 3) {
      if (!details.businessPermit) newErrors.businessPermit = 'Business Permit is required';
      if (!details.idFront) newErrors.idFront = 'ID Front is required';
      if (!details.idBack) newErrors.idBack = 'ID Back is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = () => {
    if (step === 1 && locationAllowed === false) {
      toast.error(OWNER_SHOP_GEOFENCE_ERROR);
      return;
    }
    if (validateStep(step)) {
      setStep(step + 1);
    }
  };

  const handleSubmit = async () => {
    if (!validateStep(step)) return;
    if (!token || !user || user.role !== 'owner') {
      toast.error('Owner authentication required. Please sign in again.');
      router.push('/login');
      return;
    }

    if (
      !confirm(
        `Submit "${details.name.trim() || 'your shop'}" for admin review? You will not be able to operate until approved.`
      )
    ) {
      return;
    }

    setIsSubmitting(true);

    try {
      // 1. Upload files
      let permitUrl = null;
      let idFrontUrl = null;
      let idBackUrl = null;

      toast.loading('Uploading documents...', { id: 'upload' });

      if (details.businessPermit) {
        permitUrl = await uploadOwnerDocument(token, details.businessPermit, 'business_permits');
      }
      if (details.idFront) {
        idFrontUrl = await uploadOwnerDocument(token, details.idFront, 'personal_ids');
      }
      if (details.idBack) {
        idBackUrl = await uploadOwnerDocument(token, details.idBack, 'personal_ids');
      }

      toast.success('Documents uploaded successfully!', { id: 'upload' });
      toast.loading('Submitting registration...', { id: 'submit' });

      // 2. Submit shop registration
      const response = await fetch(`${API_URL}/owners/shop-registration`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          shop_name: details.name.trim(),
          shop_address: `${details.address.trim()}, ${details.city.trim()}, ${details.state.trim()} ${details.zip.trim()}`,
          latitude: Number(details.latitude),
          longitude: Number(details.longitude),
          contact_number: details.phone.trim(),
          business_permit_url: permitUrl,
          personal_id_type: 'Standard ID', // Or we could add a field for this
          personal_id_front_url: idFrontUrl,
          personal_id_back_url: idBackUrl,
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || result.message || 'Failed to submit shop registration');
      }

      toast.success('Shop details submitted for admin approval.', { id: 'submit' });
      router.push('/pending-approval');
    } catch (error: any) {
      toast.error(error.message || 'Failed to submit shop details', { id: 'upload' });
      toast.dismiss('submit');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFileChange = (field: 'businessPermit' | 'idFront' | 'idBack', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file type (png, jpg, jpeg)
    const validTypes = ['image/png', 'image/jpeg', 'image/jpg'];
    if (!validTypes.includes(file.type)) {
      setErrors(prev => ({ ...prev, [field]: 'Only PNG, JPG, or JPEG images are allowed' }));
      return;
    }

    if (!isPhotoWithinLimit(file)) {
      setErrors(prev => ({ ...prev, [field]: photoSizeErrorMessage() }));
      return;
    }

    setErrors(prev => {
      const newErrors = { ...prev };
      delete newErrors[field];
      return newErrors;
    });

    setDetails(prev => ({ ...prev, [field]: file }));
  };

  const removeFile = (field: 'businessPermit' | 'idFront' | 'idBack') => {
    setDetails(prev => ({ ...prev, [field]: null }));
    if (field === 'businessPermit' && permitInputRef.current) permitInputRef.current.value = '';
    if (field === 'idFront' && idFrontInputRef.current) idFrontInputRef.current.value = '';
    if (field === 'idBack' && idBackInputRef.current) idBackInputRef.current.value = '';
  };

  if (isGateLoading) {
    return (
      <div className="min-h-full bg-gray-50 flex items-center justify-center p-6">
        <div className="flex items-center gap-2 text-sm text-gray-600">
          <Loader2 size={18} className="animate-spin" />
          Checking registration status…
        </div>
      </div>
    );
  }

  const renderFileUploader = (field: 'businessPermit' | 'idFront' | 'idBack', title: string, subtitle: string, icon: React.ReactNode, ref: React.RefObject<HTMLInputElement | null>) => {
    const file = details[field];
    const hasError = !!errors[field];

    return (
      <div className="bg-white rounded-xl p-4 border-2 border-gray-200">
        <label className="block text-sm font-semibold text-gray-700 mb-2">
          {title} <span className="text-red-500">*</span>
        </label>
        <p className="text-xs text-gray-500 mb-3">{subtitle}</p>

        {file ? (
          <div className="flex items-center justify-between p-3 bg-teal-50 border border-teal-200 rounded-lg">
            <div className="flex items-center gap-3 overflow-hidden">
              <FileCheck size={20} className="text-teal-600 flex-shrink-0" />
              <span className="text-sm font-medium text-teal-800 truncate">{file.name}</span>
            </div>
            <button 
              onClick={() => removeFile(field)}
              className="text-xs font-bold text-red-500 hover:text-red-700 ml-2"
            >
              Remove
            </button>
          </div>
        ) : (
          <div 
            onClick={() => ref.current?.click()}
            className={`flex flex-col items-center justify-center p-6 border-2 border-dashed rounded-lg cursor-pointer hover:bg-gray-50 transition-colors ${hasError ? 'border-red-300 bg-red-50' : 'border-gray-300 bg-white'}`}
          >
            <div className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center mb-2 text-gray-500">
              {icon}
            </div>
            <span className="text-sm font-medium text-gray-700">Click to upload</span>
            <span className="text-xs text-gray-400 mt-1">PNG, JPG, or JPEG (max {MAX_PHOTO_UPLOAD_LABEL} per photo)</span>
          </div>
        )}
        <input 
          type="file" 
          accept=".jpg,.jpeg,.png,image/jpeg,image/png" 
          className="hidden" 
          ref={ref}
          onChange={(e) => handleFileChange(field, e)}
        />
        
        {hasError && (
          <div className="flex items-center gap-1.5 mt-2 text-red-600">
            <AlertCircle size={14} />
            <span className="text-xs">{errors[field]}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-full bg-gray-50 flex flex-col">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-4">
        <div className="flex items-center justify-between">
          {step > 1 && (
            <button
              onClick={() => setStep(step - 1)}
              className="flex items-center gap-2 text-gray-600 active:text-gray-900"
            >
              <ArrowLeft size={20} />
            </button>
          )}
          <div className="flex-1 text-center">
            <div className="text-xs font-semibold text-gray-500">Step {step} of 3</div>
            <div className="w-full bg-gray-200 h-1.5 rounded-full mt-2">
              <div
                className="bg-teal-500 h-1.5 rounded-full transition-all duration-300"
                style={{ width: `${(step / 3) * 100}%` }}
              />
            </div>
          </div>
          <div className="w-6" />
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-sm mx-auto">
          {/* Step 1: Basic Info */}
          {step === 1 && (
            <div className="space-y-6">
              <div className="text-center">
                <div className="w-16 h-16 bg-teal-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Store size={32} className="text-white" />
                </div>
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Shop Information</h2>
                <p className="text-sm text-gray-600">Tell us about your car wash business</p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Shop Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={details.name}
                  onChange={(e) => setDetails({ ...details, name: e.target.value })}
                  placeholder="Premium Car Wash"
                  className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${errors.name ? 'border-red-300' : 'border-gray-200'
                    }`}
                />
                {errors.name && (
                  <div className="flex items-center gap-1.5 mt-2 text-red-600">
                    <AlertCircle size={14} />
                    <span className="text-xs">{errors.name}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Street Address <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={details.address}
                  onChange={(e) => setDetails({ ...details, address: e.target.value })}
                  placeholder="123 Main Street"
                  className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${errors.address ? 'border-red-300' : 'border-gray-200'
                    }`}
                />
                {errors.address && (
                  <div className="flex items-center gap-1.5 mt-2 text-red-600">
                    <AlertCircle size={14} />
                    <span className="text-xs">{errors.address}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    City <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={details.city}
                    onChange={(e) => setDetails({ ...details, city: e.target.value })}
                    placeholder="Los Angeles"
                    className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${errors.city ? 'border-red-300' : 'border-gray-200'
                      }`}
                  />
                  {errors.city && (
                    <div className="flex items-center gap-1.5 mt-2 text-red-600">
                      <AlertCircle size={14} />
                      <span className="text-xs">{errors.city}</span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    State <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={details.state}
                    onChange={(e) => setDetails({ ...details, state: e.target.value })}
                    placeholder="CA"
                    maxLength={2}
                    className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${errors.state ? 'border-red-300' : 'border-gray-200'
                      }`}
                  />
                  {errors.state && (
                    <div className="flex items-center gap-1.5 mt-2 text-red-600">
                      <AlertCircle size={14} />
                      <span className="text-xs">{errors.state}</span>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  ZIP Code <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={details.zip}
                  onChange={(e) => setDetails({ ...details, zip: e.target.value })}
                  placeholder="90210"
                  maxLength={5}
                  className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${errors.zip ? 'border-red-300' : 'border-gray-200'
                    }`}
                />
                {errors.zip && (
                  <div className="flex items-center gap-1.5 mt-2 text-red-600">
                    <AlertCircle size={14} />
                    <span className="text-xs">{errors.zip}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Latitude <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={details.latitude}
                    onChange={(e) => setDetails({ ...details, latitude: e.target.value })}
                    placeholder="10.6765"
                    className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${errors.latitude ? 'border-red-300' : 'border-gray-200'
                      }`}
                  />
                  {errors.latitude && (
                    <div className="flex items-center gap-1.5 mt-2 text-red-600">
                      <AlertCircle size={14} />
                      <span className="text-xs">{errors.latitude}</span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Longitude <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={details.longitude}
                    onChange={(e) => setDetails({ ...details, longitude: e.target.value })}
                    placeholder="122.9509"
                    className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${errors.longitude ? 'border-red-300' : 'border-gray-200'
                      }`}
                  />
                  {errors.longitude && (
                    <div className="flex items-start gap-1.5 mt-2 text-red-600">
                      <AlertCircle size={14} className="mt-0.5 shrink-0" />
                      <span className="text-xs">{errors.longitude}</span>
                    </div>
                  )}
                </div>
              </div>
              {locationAllowed === null ? (
                <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-600">
                  Enter shop coordinates to check the allowed service area.
                </div>
              ) : locationAllowed ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 flex items-start gap-2">
                  <CheckCircle size={16} className="shrink-0 mt-0.5" />
                  <span>
                    Location OK{locationZone ? ` — inside ${locationZone}` : ' — inside the allowed service area'}.
                  </span>
                </div>
              ) : (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 flex items-start gap-2">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>
                    Warning: this location is outside Bacolod City and Negros Occidental 3rd District
                    (Silay, Talisay, Victorias, E.B. Magalona, Murcia). Shop registration is not allowed here.
                  </span>
                </div>
              )}
              <p className="text-xs text-gray-500 leading-relaxed">
                Shops may only register inside Bacolod City or Negros Occidental 3rd District
                (Silay, Talisay, Victorias, E.B. Magalona, Murcia). Customers are not restricted.
              </p>
            </div>
          )}

          {/* Step 2: Contact Info */}
          {step === 2 && (
            <div className="space-y-6">
              <div className="text-center">
                <div className="w-16 h-16 bg-teal-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Phone size={32} className="text-white" />
                </div>
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Contact Details</h2>
                <p className="text-sm text-gray-600">How can customers reach you?</p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Phone Number <span className="text-red-500">*</span>
                </label>
                <PhoneInput
                  value={details.phone}
                  onChange={(e) => setDetails({ ...details, phone: e.target.value })}
                  className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${errors.phone ? 'border-red-300' : 'border-gray-200'
                    }`}
                />
                {errors.phone && (
                  <div className="flex items-center gap-1.5 mt-2 text-red-600">
                    <AlertCircle size={14} />
                    <span className="text-xs">{errors.phone}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Business Email <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  value={details.email}
                  onChange={(e) => setDetails({ ...details, email: e.target.value })}
                  placeholder="contact@premiumcarwash.com"
                  className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${errors.email ? 'border-red-300' : 'border-gray-200'
                    }`}
                />
                {errors.email && (
                  <div className="flex items-center gap-1.5 mt-2 text-red-600">
                    <AlertCircle size={14} />
                    <span className="text-xs">{errors.email}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Step 3: Documents Upload */}
          {step === 3 && (
            <div className="space-y-6">
              <div className="text-center">
                <div className="w-16 h-16 bg-teal-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <FileText size={32} className="text-white" />
                </div>
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Verification Documents</h2>
                <p className="text-sm text-gray-600">Upload documents for admin approval</p>
              </div>

              <div className="space-y-4">
                {renderFileUploader(
                  'businessPermit',
                  'Business Permit',
                  'A clear photo of your official business permit.',
                  <FileText size={20} />,
                  permitInputRef
                )}

                {renderFileUploader(
                  'idFront',
                  'Personal ID (Front)',
                  'A clear photo of the front of your government ID.',
                  <ImageIcon size={20} />,
                  idFrontInputRef
                )}

                {renderFileUploader(
                  'idBack',
                  'Personal ID (Back)',
                  'A clear photo of the back of your government ID.',
                  <ImageIcon size={20} />,
                  idBackInputRef
                )}
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mt-6">
                <div className="flex items-start gap-3">
                  <AlertCircle size={20} className="text-blue-600 flex-shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="text-sm font-semibold text-blue-900 mb-1">Admin Review Required</div>
                    <div className="text-xs text-blue-700">
                      Your shop details and documents will be reviewed by our team. This usually takes 1-2 business days.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer Button */}
      <div className="bg-white border-t border-gray-200 p-4">
        <div className="max-w-sm mx-auto">
          {step < 3 ? (
            <button
              onClick={handleNext}
              disabled={step === 1 && locationAllowed === false}
              className="w-full bg-teal-500 text-white py-4 rounded-2xl font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {step === 1 && locationAllowed === false ? 'Location Outside Service Area' : 'Continue'}
              {!(step === 1 && locationAllowed === false) && <ArrowRight size={20} />}
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="w-full bg-teal-500 text-white py-4 rounded-2xl font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={20} className="animate-spin" />
                  Uploading & Submitting...
                </>
              ) : (
                <>
                  Submit for Review
                  <CheckCircle size={20} />
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
