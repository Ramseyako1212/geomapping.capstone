'use client';

import { Bell, Shield, Palette, Globe, Database, LogOut, ChevronRight, User } from "lucide-react";

interface SettingItem {
  icon: React.ReactNode;
  title: string;
  description: string;
  color: string;
}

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
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Settings</h1>
        <p className="text-sm text-gray-500">Manage your preferences</p>
      </div>

      {/* Profile Card */}
      <div className="bg-gradient-to-br from-teal-500 to-teal-600 rounded-2xl p-6 text-white">
        <div className="flex items-center gap-4 mb-4">
          <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center flex-shrink-0 shadow-lg">
            <span className="text-teal-600 text-xl font-bold">IR</span>
          </div>
          <div className="flex-1">
            <h2 className="text-lg font-bold mb-0.5">Insoma Rangel</h2>
            <p className="text-sm opacity-90 truncate">ricnovajo@gmail.com</p>
            <div className="mt-2 px-3 py-1 bg-white/20 backdrop-blur-sm rounded-full inline-block">
              <span className="text-xs font-bold">Premium Owner</span>
            </div>
          </div>
        </div>
        <button className="w-full bg-white text-teal-600 py-3 rounded-xl font-bold active:scale-95 transition-transform flex items-center justify-center gap-2">
          <User size={18} />
          Edit Profile
        </button>
      </div>

      {/* Settings Options */}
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

      {/* Help & Support */}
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

      {/* App Info */}
      <div className="bg-white rounded-2xl p-4 border border-gray-200">
        <div className="text-center space-y-1">
          <div className="text-xs text-gray-500">CarWash Owner Dashboard</div>
          <div className="text-xs font-semibold text-gray-900">Version 2.4.1</div>
        </div>
      </div>

      {/* Sign Out Button */}
      <button className="w-full bg-red-50 border-2 border-red-200 text-red-600 py-3.5 rounded-2xl font-bold active:scale-95 transition-transform flex items-center justify-center gap-2">
        <LogOut size={18} />
        Sign Out
      </button>

      {/* Danger Zone */}
      <button className="w-full bg-white border border-gray-300 text-gray-500 py-3 rounded-2xl font-semibold text-sm active:scale-95 transition-transform">
        Delete Account
      </button>
    </div>
  );
}
