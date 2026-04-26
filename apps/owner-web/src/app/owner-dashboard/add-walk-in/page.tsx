'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueue } from '@/app/contexts/QueueContext';
import { User, Car, Wrench, Phone, ArrowLeft, CheckCircle, AlertCircle, Users } from 'lucide-react';
import { toast } from 'sonner';

const services = ['Basic Wash', 'Premium Wash', 'Deluxe Wash', 'Interior Detail', 'Exterior Detail', 'Full Detail'];

export default function AddWalkInPage() {
  const router = useRouter();
  const { queue, addWalkIn } = useQueue();
  const [formData, setFormData] = useState({
    customer: '',
    phone: '',
    vehicle: '',
    service: 'Basic Wash'
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Calculate capacity
  const maxCapacity = 8;
  const currentQueue = queue.filter(q => q.status === 'waiting' || q.status === 'in-progress' || q.status === 'on-site').length;
  const availableSlots = maxCapacity - currentQueue;
  const isSlotAvailable = availableSlots > 0;

  const validate = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.customer.trim()) {
      newErrors.customer = 'Customer name is required';
    }

    if (!formData.vehicle.trim()) {
      newErrors.vehicle = 'Vehicle information is required';
    }

    if (formData.phone && !/^\d{3}-?\d{3}-?\d{4}$/.test(formData.phone)) {
      newErrors.phone = 'Invalid phone format (555-123-4567)';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    if (!isSlotAvailable) {
      toast.error('No available slots');
      return;
    }

    setIsSubmitting(true);

    // Simulate API call
    await new Promise(resolve => setTimeout(resolve, 1000));

    addWalkIn({
      customer: formData.customer,
      vehicle: formData.vehicle,
      service: formData.service,
      phone: formData.phone || 'N/A',
      time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
      location: 'Walk-In',
      distance: 'On-site',
      isPriority: false,
      isVIP: false,
      isWalkIn: true
    });

    toast.success(`${formData.customer} added to queue!`);
    setIsSubmitting(false);
    router.push('/owner-dashboard/operations');
  };

  return (
    <div className="min-h-full bg-gray-50 flex flex-col">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push('/owner-dashboard/operations')}
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <ArrowLeft size={20} className="text-gray-600" />
          </button>
          <div>
            <h1 className="text-lg font-bold text-gray-900">Add Walk-In Customer</h1>
            <p className="text-xs text-gray-500">Register customer directly to queue</p>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="max-w-sm mx-auto space-y-4">
          {/* Capacity Indicator */}
          <div className={`rounded-2xl p-4 border-2 ${
            isSlotAvailable
              ? 'bg-green-50 border-green-200'
              : 'bg-red-50 border-red-200'
          }`}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Users size={20} className={isSlotAvailable ? 'text-green-600' : 'text-red-600'} />
                <span className="text-sm font-bold text-gray-900">Queue Capacity</span>
              </div>
              <span className={`text-2xl font-bold ${isSlotAvailable ? 'text-green-600' : 'text-red-600'}`}>
                {currentQueue}/{maxCapacity}
              </span>
            </div>

            <div className="w-full bg-gray-200 h-2 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${isSlotAvailable ? 'bg-green-500' : 'bg-red-500'}`}
                style={{ width: `${(currentQueue / maxCapacity) * 100}%` }}
              />
            </div>

            <div className="mt-3 text-xs font-semibold">
              {isSlotAvailable ? (
                <span className="text-green-700">✓ {availableSlots} slot{availableSlots !== 1 ? 's' : ''} available</span>
              ) : (
                <span className="text-red-700">✗ Queue is full. Next opening in ~15 min</span>
              )}
            </div>
          </div>

          {!isSlotAvailable && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
              <AlertCircle size={20} className="text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <div className="text-sm font-semibold text-amber-900 mb-1">Queue Full</div>
                <div className="text-xs text-amber-700">
                  Unable to accept new walk-ins at this time. Please wait for a slot to open.
                </div>
              </div>
            </div>
          )}

          {/* Form */}
          <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Customer Name <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <User size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={formData.customer}
                  onChange={(e) => setFormData({ ...formData, customer: e.target.value })}
                  placeholder="John Doe"
                  className={`w-full pl-10 pr-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                    errors.customer ? 'border-red-300' : 'border-gray-200'
                  }`}
                  disabled={!isSlotAvailable}
                />
              </div>
              {errors.customer && (
                <div className="flex items-center gap-1.5 mt-2 text-red-600">
                  <AlertCircle size={14} />
                  <span className="text-xs">{errors.customer}</span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Phone Number <span className="text-gray-400 text-xs">(Optional)</span>
              </label>
              <div className="relative">
                <Phone size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="555-123-4567"
                  className={`w-full pl-10 pr-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                    errors.phone ? 'border-red-300' : 'border-gray-200'
                  }`}
                  disabled={!isSlotAvailable}
                />
              </div>
              {errors.phone && (
                <div className="flex items-center gap-1.5 mt-2 text-red-600">
                  <AlertCircle size={14} />
                  <span className="text-xs">{errors.phone}</span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Vehicle <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Car size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={formData.vehicle}
                  onChange={(e) => setFormData({ ...formData, vehicle: e.target.value })}
                  placeholder="Toyota Camry"
                  className={`w-full pl-10 pr-4 py-3 border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                    errors.vehicle ? 'border-red-300' : 'border-gray-200'
                  }`}
                  disabled={!isSlotAvailable}
                />
              </div>
              {errors.vehicle && (
                <div className="flex items-center gap-1.5 mt-2 text-red-600">
                  <AlertCircle size={14} />
                  <span className="text-xs">{errors.vehicle}</span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Service Type <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Wrench size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                <select
                  value={formData.service}
                  onChange={(e) => setFormData({ ...formData, service: e.target.value })}
                  className="w-full pl-10 pr-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 appearance-none bg-white"
                  disabled={!isSlotAvailable}
                >
                  {services.map(service => (
                    <option key={service} value={service}>{service}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Submit Button */}
          <button
            onClick={handleSubmit}
            disabled={isSubmitting || !isSlotAvailable}
            className="w-full bg-teal-500 text-white py-4 rounded-2xl font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
          >
            {isSubmitting ? (
              <>
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Adding to Queue...
              </>
            ) : (
              <>
                <CheckCircle size={20} />
                Add to Queue
              </>
            )}
          </button>

          <button
            onClick={() => router.push('/owner-dashboard/operations')}
            className="w-full bg-white border border-gray-300 text-gray-700 py-3 rounded-xl font-semibold active:scale-95 transition-transform"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
