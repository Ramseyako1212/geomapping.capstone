'use client';

import { useEffect, useState } from "react";
import { Bell, Shield, Palette, Globe, Database, LogOut, ChevronRight, User, LayoutGrid, Loader2, Store } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/app/contexts/AuthContext";

interface SettingItem {
  icon: React.ReactNode;
  title: string;
  description: string;
  color: string;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

type ManualStatus = 'open' | 'busy' | 'closed';

const settings: SettingItem[] = [
  {
    icon: <Bell size={20} />,
    title: "Notifications",
    description: "Push & email alerts",
    color: "bg-blue-100 text-blue-600",
  },
  {
    icon: <Shield size={20} />,
    title: "Security",
    description: "Password & privacy",
    color: "bg-green-100 text-green-600",
  },
  {
    icon: <Palette size={20} />,
    title: "Appearance",
    description: "Theme settings",
    color: "bg-purple-100 text-purple-600",
  },
  {
    icon: <Globe size={20} />,
    title: "Language",
    description: "English (US)",
    color: "bg-orange-100 text-orange-600",
  },
  {
    icon: <Database size={20} />,
    title: "Data & Backup",
    description: "Export your data",
    color: "bg-indigo-100 text-indigo-600",
  },
];

export default function SettingsPage() {
  const { token, user, logout } = useAuth();
  const [washingBays, setWashingBays] = useState(1);
  const [bufferMinutes, setBufferMinutes] = useState(5);
  const [manualStatus, setManualStatus] = useState<ManualStatus>('open');
  const [isLoadingBays, setIsLoadingBays] = useState(true);
  const [isSavingBays, setIsSavingBays] = useState(false);
  const [isSavingStatus, setIsSavingStatus] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const load = async () => {
      setIsLoadingBays(true);
      try {
        const res = await fetch(`${API_URL}/owner/shop/settings`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load settings');
        if (cancelled) return;
        setWashingBays(Number(data.settings?.washing_bays) || 1);
        setBufferMinutes(Number(data.settings?.bay_buffer_minutes) || 5);
        const ms = String(data.settings?.manual_status || 'open').toLowerCase();
        setManualStatus(ms === 'busy' || ms === 'closed' ? ms : 'open');
      } catch (err) {
        if (!cancelled) toast.error(err instanceof Error ? err.message : 'Failed to load bay settings');
      } finally {
        if (!cancelled) setIsLoadingBays(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const saveManualStatus = async (next: ManualStatus) => {
    if (!token || next === manualStatus) return;
    setIsSavingStatus(true);
    try {
      const res = await fetch(`${API_URL}/owner/shop/settings`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ manual_status: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update shop status');
      const ms = String(data.settings?.manual_status || next).toLowerCase();
      setManualStatus(ms === 'busy' || ms === 'closed' ? ms : 'open');
      toast.success(
        next === 'open'
          ? 'Shop set to Open — accepting bookings'
          : next === 'busy'
            ? 'Shop set to Busy — bookings paused'
            : 'Shop set to Closed'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update shop status');
    } finally {
      setIsSavingStatus(false);
    }
  };

  const saveBays = async () => {
    if (!token) return;
    if (washingBays < 1 || washingBays > 20) {
      toast.error('Washing bays must be between 1 and 20');
      return;
    }
    if (bufferMinutes < 0 || bufferMinutes > 60) {
      toast.error('Buffer must be between 0 and 60 minutes');
      return;
    }
    setIsSavingBays(true);
    try {
      const res = await fetch(`${API_URL}/owner/shop/settings`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          washing_bays: washingBays,
          bay_buffer_minutes: bufferMinutes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save');
      setWashingBays(Number(data.settings?.washing_bays) || washingBays);
      setBufferMinutes(Number(data.settings?.bay_buffer_minutes) || bufferMinutes);
      toast.success('Bay settings saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save bay settings');
    } finally {
      setIsSavingBays(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-white mb-1">Settings</h1>
        <p className="text-sm text-white/50">Manage your shop bays and preferences</p>
      </div>

      <div className="bg-white/5 border border-white/10 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center">
            <Store size={20} />
          </div>
          <div>
            <h2 className="text-sm font-black text-white uppercase tracking-widest">Shop status</h2>
            <p className="text-xs text-white/50">
              Open accepts bookings. Busy/Closed turns off new bookings.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {([
            { id: 'open' as const, label: 'Open', active: 'bg-emerald-500 text-white' },
            { id: 'busy' as const, label: 'Busy', active: 'bg-amber-500 text-white' },
            { id: 'closed' as const, label: 'Closed', active: 'bg-rose-500 text-white' },
          ]).map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={isSavingStatus || isLoadingBays}
              onClick={() => saveManualStatus(opt.id)}
              className={`py-3 rounded-xl text-xs font-black uppercase tracking-wider border transition-all disabled:opacity-50 ${
                manualStatus === opt.id
                  ? opt.active + ' border-transparent'
                  : 'bg-slate-900 text-white/70 border-white/10 hover:border-white/30'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white/5 border border-white/10 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-teal-500/20 text-teal-300 flex items-center justify-center">
            <LayoutGrid size={20} />
          </div>
          <div>
            <h2 className="text-sm font-black text-white uppercase tracking-widest">Washing bays</h2>
            <p className="text-xs text-white/50">Each bay handles one vehicle. Buffer sits between jobs.</p>
          </div>
        </div>

        {isLoadingBays ? (
          <div className="flex items-center gap-2 text-white/60 text-sm">
            <Loader2 size={16} className="animate-spin" />
            Loading bay settings…
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[10px] font-black uppercase tracking-widest text-white/40 mb-2 block">Bay count</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={washingBays}
                  onChange={(e) => setWashingBays(Number(e.target.value))}
                  className="w-full rounded-xl bg-slate-900 border border-white/10 px-3 py-3 text-white"
                />
              </label>
              <label className="block">
                <span className="text-[10px] font-black uppercase tracking-widest text-white/40 mb-2 block">Buffer (min)</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={bufferMinutes}
                  onChange={(e) => setBufferMinutes(Number(e.target.value))}
                  className="w-full rounded-xl bg-slate-900 border border-white/10 px-3 py-3 text-white"
                />
              </label>
            </div>
            <button
              onClick={saveBays}
              disabled={isSavingBays}
              className="w-full bg-teal-500 text-white py-3 rounded-xl font-black uppercase tracking-wider disabled:opacity-50"
            >
              {isSavingBays ? 'Saving…' : 'Save bay settings'}
            </button>
          </>
        )}
      </div>

      <div className="bg-gradient-to-br from-teal-500 to-teal-600 rounded-2xl p-6 text-white">
        <div className="flex items-center gap-4 mb-4">
          <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center flex-shrink-0 shadow-lg">
            <span className="text-teal-600 text-xl font-bold">{user?.avatar || 'OW'}</span>
          </div>
          <div className="flex-1">
            <h2 className="text-lg font-bold mb-0.5">{user?.full_name || 'Owner'}</h2>
            <p className="text-sm opacity-90 truncate">{user?.email || ''}</p>
          </div>
        </div>
        <button className="w-full bg-white text-teal-600 py-3 rounded-xl font-bold active:scale-95 transition-transform flex items-center justify-center gap-2">
          <User size={18} />
          Edit Profile
        </button>
      </div>

      <div className="space-y-2">
        {settings.map((setting, index) => (
          <button
            key={index} 
            className="w-full bg-white rounded-2xl p-4 border border-gray-200 active:scale-[0.98] transition-transform flex items-center gap-4"
          >
            <div className={`w-12 h-12 ${setting.color} rounded-xl flex items-center justify-center flex-shrink-0`}>
              {setting.icon}
            </div>
            <div className="flex-1 text-left">
              <div className="text-sm font-bold text-gray-900 mb-0.5">{setting.title}</div>
              <div className="text-xs text-gray-600">{setting.description}</div>
            </div>
            <ChevronRight size={20} className="text-gray-400" />
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl p-4 border border-gray-200">
        <h3 className="text-sm font-bold text-gray-900 mb-3">Help & Support</h3>
        <div className="space-y-2">
          <button className="w-full flex items-center justify-between p-3 bg-gray-50 rounded-xl active:bg-gray-100 transition-colors">
            <span className="text-sm font-semibold text-gray-900">Help Center</span>
            <ChevronRight size={18} className="text-gray-400" />
          </button>
          <button className="w-full flex items-center justify-between p-3 bg-gray-50 rounded-xl active:bg-gray-100 transition-colors">
            <span className="text-sm font-semibold text-gray-900">Contact Support</span>
            <ChevronRight size={18} className="text-gray-400" />
          </button>
          <button className="w-full flex items-center justify-between p-3 bg-gray-50 rounded-xl active:bg-gray-100 transition-colors">
            <span className="text-sm font-semibold text-gray-900">Terms & Privacy</span>
            <ChevronRight size={18} className="text-gray-400" />
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl p-4 border border-gray-200">
        <div className="text-center space-y-1">
          <div className="text-xs text-gray-500">CarWash Owner Dashboard</div>
          <div className="text-xs font-semibold text-gray-900">Version 2.4.1</div>
        </div>
      </div>

      <button
        onClick={() => setShowLogoutConfirm(true)}
        className="w-full bg-red-50 border-2 border-red-200 text-red-600 py-3.5 rounded-2xl font-bold active:scale-95 transition-transform flex items-center justify-center gap-2"
      >
        <LogOut size={18} />
        Sign Out
      </button>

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
