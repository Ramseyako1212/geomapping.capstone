'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/contexts/AuthContext';
import { useQueue } from '@/app/contexts/QueueContext';
import { User, Car, Wrench, ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { PhoneInput } from '@/app/components/ui/phone-input';
import { isValidPhilippinePhone, normalizePhilippinePhone } from '@/lib/phone';

type ShopService = {
  service_id: string;
  service_name: string;
  estimated_duration_minutes?: number;
  is_active?: boolean;
};

type BayOption = {
  bay_id: string;
  bay_number: number;
  label: string;
  is_available: boolean;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

export default function AddWalkInPage() {
  const router = useRouter();
  const { token } = useAuth();
  const { submitWalkIn } = useQueue();
  const [formData, setFormData] = useState({
    customer: '',
    phone: '',
    vehicle: '',
    serviceId: '',
    bayId: '',
  });
  const [services, setServices] = useState<ShopService[]>([]);
  const [bays, setBays] = useState<BayOption[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingMeta, setIsLoadingMeta] = useState(true);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    const load = async () => {
      setIsLoadingMeta(true);
      try {
        const svcRes = await fetch(`${API_URL}/owner/shop/services`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const svcData = await svcRes.json();
        const list = ((svcData.services || []) as ShopService[]).filter((s) => s.is_active !== false);
        if (!cancelled) {
          setServices(list);
          setFormData((prev) => ({
            ...prev,
            serviceId: prev.serviceId || list[0]?.service_id || '',
          }));
        }
      } catch {
        if (!cancelled) toast.error('Could not load shop services or bays');
      } finally {
        if (!cancelled) setIsLoadingMeta(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (!token || !formData.serviceId) return;
    let cancelled = false;
    const selected = services.find((s) => s.service_id === formData.serviceId);
    const duration = selected?.estimated_duration_minutes || 60;
    const start = new Date().toISOString();

    const loadBays = async () => {
      try {
        const bayRes = await fetch(
          `${API_URL}/owner/shop/bays/availability?start=${encodeURIComponent(start)}&duration_minutes=${duration}&service_id=${encodeURIComponent(formData.serviceId)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const bayData = await bayRes.json();
        if (cancelled) return;
        const nextBays = Array.isArray(bayData.bays) ? bayData.bays : [];
        setBays(nextBays);
        setFormData((prev) => {
          if (!prev.bayId) return prev;
          const stillFree = nextBays.some((b: BayOption) => b.bay_id === prev.bayId && b.is_available);
          return stillFree ? prev : { ...prev, bayId: '' };
        });
      } catch {
        if (!cancelled) toast.error('Could not load bay availability');
      }
    };

    loadBays();
    return () => {
      cancelled = true;
    };
  }, [token, formData.serviceId, services]);

  const validate = () => {
    const next: Record<string, string> = {};
    if (!formData.customer.trim()) next.customer = 'Customer name is required';
    if (!formData.vehicle.trim()) next.vehicle = 'Vehicle information is required';
    if (formData.phone && !isValidPhilippinePhone(formData.phone)) {
      next.phone = 'Enter a 10-digit mobile number (9XXXXXXXXX)';
    }
    if (!formData.serviceId) next.serviceId = 'Select a service';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setIsSubmitting(true);
    try {
      const normalizedPhone = formData.phone
        ? normalizePhilippinePhone(formData.phone) ?? formData.phone
        : '';
      await submitWalkIn({
        customer_name: formData.customer.trim(),
        customer_contact: normalizedPhone || undefined,
        vehicle_type: formData.vehicle.trim(),
        service_id: formData.serviceId,
        bay_id: formData.bayId || null,
      });
      toast.success(`${formData.customer} added to queue`);
      router.push('/owner-dashboard/operations');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to add walk-in');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <button
        onClick={() => router.push('/owner-dashboard/operations')}
        className="flex items-center gap-2 text-sm text-white/60 hover:text-white"
      >
        <ArrowLeft size={16} />
        Back to queue
      </button>

      <div>
        <h1 className="text-2xl font-black text-white tracking-tight">Add Walk-in</h1>
        <p className="text-sm text-white/50">Assign a bay and send the customer into the live queue.</p>
      </div>

      {isLoadingMeta ? (
        <div className="flex items-center gap-2 text-white/60 text-sm">
          <Loader2 size={16} className="animate-spin" />
          Loading services and bays…
        </div>
      ) : (
        <div className="bg-white/5 border border-white/10 rounded-2xl p-5 space-y-4">
          <label className="block">
            <span className="text-xs font-bold text-white/50 uppercase tracking-widest flex items-center gap-2 mb-2">
              <User size={14} /> Customer
            </span>
            <input
              value={formData.customer}
              onChange={(e) => setFormData({ ...formData, customer: e.target.value })}
              className="w-full rounded-xl bg-slate-900 border border-white/10 px-3 py-3 text-white"
              placeholder="Customer name"
            />
            {errors.customer && <p className="text-xs text-red-400 mt-1">{errors.customer}</p>}
          </label>

          <label className="block">
            <span className="text-xs font-bold text-white/50 uppercase tracking-widest mb-2 block">Phone</span>
            <PhoneInput
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
            />
            {errors.phone && <p className="text-xs text-red-400 mt-1">{errors.phone}</p>}
          </label>

          <label className="block">
            <span className="text-xs font-bold text-white/50 uppercase tracking-widest flex items-center gap-2 mb-2">
              <Car size={14} /> Vehicle
            </span>
            <input
              value={formData.vehicle}
              onChange={(e) => setFormData({ ...formData, vehicle: e.target.value })}
              className="w-full rounded-xl bg-slate-900 border border-white/10 px-3 py-3 text-white"
              placeholder="Sedan / plate"
            />
            {errors.vehicle && <p className="text-xs text-red-400 mt-1">{errors.vehicle}</p>}
          </label>

          <label className="block">
            <span className="text-xs font-bold text-white/50 uppercase tracking-widest flex items-center gap-2 mb-2">
              <Wrench size={14} /> Service
            </span>
            <select
              value={formData.serviceId}
              onChange={(e) => setFormData({ ...formData, serviceId: e.target.value })}
              className="w-full rounded-xl bg-slate-900 border border-white/10 px-3 py-3 text-white"
            >
              {services.map((svc) => (
                <option key={svc.service_id} value={svc.service_id}>
                  {svc.service_name}
                </option>
              ))}
            </select>
            {errors.serviceId && <p className="text-xs text-red-400 mt-1">{errors.serviceId}</p>}
          </label>

          <div>
            <span className="text-xs font-bold text-white/50 uppercase tracking-widest mb-2 block">
              Washing bay
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFormData({ ...formData, bayId: '' })}
                className={`px-3 py-2 rounded-xl text-xs font-bold ${
                  !formData.bayId ? 'bg-teal-500 text-white' : 'bg-white/5 text-white/70'
                }`}
              >
                Auto-assign
              </button>
              {bays.map((bay) => (
                <button
                  key={bay.bay_id}
                  type="button"
                  disabled={!bay.is_available}
                  onClick={() => setFormData({ ...formData, bayId: bay.bay_id })}
                  className={`px-3 py-2 rounded-xl text-xs font-bold ${
                    formData.bayId === bay.bay_id
                      ? 'bg-teal-500 text-white'
                      : bay.is_available
                        ? 'bg-white/5 text-white/80'
                        : 'bg-white/5 text-white/30 line-through'
                  }`}
                >
                  {bay.label}{bay.is_available ? '' : ' (busy)'}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="w-full bg-teal-500 text-white py-3 rounded-xl font-black uppercase tracking-wider disabled:opacity-50"
          >
            {isSubmitting ? 'Adding…' : 'Add to queue'}
          </button>
        </div>
      )}
    </div>
  );
}
