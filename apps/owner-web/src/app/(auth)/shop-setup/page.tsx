'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/contexts/AuthContext';
import { Store, Phone, Mail, Clock, CheckCircle, AlertCircle, ArrowRight, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';

interface ShopDetails {
  name: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  email: string;
  mondayFriday: string;
  saturday: string;
  sunday: string;
  services: string[];
  latitude: string;
  longitude: string;
}

const availableServices = [
  'Basic Wash',
  'Premium Wash',
  'Deluxe Wash',
  'Interior Detail',
  'Exterior Detail',
  'Full Detail',
  'Waxing',
  'Tire Shine'
];

export default function ShopSetupPage() {
  const router = useRouter();
  const { user, token } = useAuth();
  const [step, setStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [details, setDetails] = useState<ShopDetails>({
    name: '',
    address: '',
    city: '',
    state: '',
    zip: '',
    phone: '',
    email: '',
    mondayFriday: '7:00 AM - 7:00 PM',
    saturday: '8:00 AM - 8:00 PM',
    sunday: '9:00 AM - 6:00 PM',
    services: ['Basic Wash', 'Premium Wash'],
    latitude: '',
    longitude: '',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof ShopDetails, string>>>({});
  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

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
    } else if (currentStep === 2) {
      if (!details.phone.trim()) newErrors.phone = 'Phone number is required';
      else if (details.phone.replace(/\D/g, '').length < 10) newErrors.phone = 'Phone number must be at least 10 digits';
      if (!details.email.trim()) newErrors.email = 'Email is required';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email)) newErrors.email = 'Invalid email';
    } else if (currentStep === 3) {
      if (details.services.length === 0) newErrors.services = 'Select at least one service';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = () => {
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

    setIsSubmitting(true);

    try {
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
          business_permit_url: null,
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || result.message || 'Failed to submit shop registration');
      }

      toast.success('Shop details submitted for admin approval.');
      router.push('/pending-approval');
    } catch (error: any) {
      toast.error(error.message || 'Failed to submit shop details');
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleService = (service: string) => {
    setDetails(prev => ({
      ...prev,
      services: prev.services.includes(service)
        ? prev.services.filter(s => s !== service)
        : [...prev.services, service]
    }));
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
            <div className="text-xs font-semibold text-gray-500">Step {step} of 4</div>
            <div className="w-full bg-gray-200 h-1.5 rounded-full mt-2">
              <div
                className="bg-teal-500 h-1.5 rounded-full transition-all duration-300"
                style={{ width: `${(step / 4) * 100}%` }}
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
                  className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                    errors.name ? 'border-red-300' : 'border-gray-200'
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
                  className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                    errors.address ? 'border-red-300' : 'border-gray-200'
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
                    className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                      errors.city ? 'border-red-300' : 'border-gray-200'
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
                    className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                      errors.state ? 'border-red-300' : 'border-gray-200'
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
                  className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                    errors.zip ? 'border-red-300' : 'border-gray-200'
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
                    placeholder="10.3157"
                    className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                      errors.latitude ? 'border-red-300' : 'border-gray-200'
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
                    placeholder="123.8854"
                    className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                      errors.longitude ? 'border-red-300' : 'border-gray-200'
                    }`}
                  />
                  {errors.longitude && (
                    <div className="flex items-center gap-1.5 mt-2 text-red-600">
                      <AlertCircle size={14} />
                      <span className="text-xs">{errors.longitude}</span>
                    </div>
                  )}
                </div>
              </div>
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
                <input
                  type="tel"
                  value={details.phone}
                  onChange={(e) => setDetails({ ...details, phone: e.target.value })}
                  placeholder="555-123-4567"
                  className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                    errors.phone ? 'border-red-300' : 'border-gray-200'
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
                  className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                    errors.email ? 'border-red-300' : 'border-gray-200'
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

          {/* Step 3: Operating Hours */}
          {step === 3 && (
            <div className="space-y-6">
              <div className="text-center">
                <div className="w-16 h-16 bg-teal-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Clock size={32} className="text-white" />
                </div>
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Operating Hours</h2>
                <p className="text-sm text-gray-600">When are you open for business?</p>
              </div>

              <div className="space-y-4">
                <div className="bg-white rounded-xl p-4 border-2 border-gray-200">
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Monday - Friday
                  </label>
                  <input
                    type="text"
                    value={details.mondayFriday}
                    onChange={(e) => setDetails({ ...details, mondayFriday: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div className="bg-white rounded-xl p-4 border-2 border-gray-200">
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Saturday
                  </label>
                  <input
                    type="text"
                    value={details.saturday}
                    onChange={(e) => setDetails({ ...details, saturday: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div className="bg-white rounded-xl p-4 border-2 border-gray-200">
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Sunday
                  </label>
                  <input
                    type="text"
                    value={details.sunday}
                    onChange={(e) => setDetails({ ...details, sunday: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Step 4: Services */}
          {step === 4 && (
            <div className="space-y-6">
              <div className="text-center">
                <div className="w-16 h-16 bg-teal-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <CheckCircle size={32} className="text-white" />
                </div>
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Services Offered</h2>
                <p className="text-sm text-gray-600">Select all services you provide</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {availableServices.map(service => (
                  <button
                    key={service}
                    onClick={() => toggleService(service)}
                    className={`p-4 rounded-xl border-2 transition-all active:scale-95 text-left ${
                      details.services.includes(service)
                        ? 'border-teal-500 bg-teal-50'
                        : 'border-gray-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      {details.services.includes(service) ? (
                        <CheckCircle size={16} className="text-teal-600" />
                      ) : (
                        <div className="w-4 h-4 border-2 border-gray-300 rounded-full" />
                      )}
                      <span className="text-sm font-bold text-gray-900">{service}</span>
                    </div>
                  </button>
                ))}
              </div>

              {errors.services && (
                <div className="flex items-center gap-1.5 text-red-600">
                  <AlertCircle size={14} />
                  <span className="text-xs">{errors.services}</span>
                </div>
              )}

              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <AlertCircle size={20} className="text-blue-600 flex-shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="text-sm font-semibold text-blue-900 mb-1">Admin Review Required</div>
                    <div className="text-xs text-blue-700">
                      Your shop details will be reviewed by our team. This usually takes 1-2 business days.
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
          {step < 4 ? (
            <button
              onClick={handleNext}
              className="w-full bg-teal-500 text-white py-4 rounded-2xl font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform"
            >
              Continue
              <ArrowRight size={20} />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="w-full bg-teal-500 text-white py-4 rounded-2xl font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Submitting...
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
