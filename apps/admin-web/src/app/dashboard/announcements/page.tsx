"use client";

import { useState } from "react";
import { Bell, ShieldAlert, Send, Activity, CheckCircle2, Megaphone, Gift, Zap, Sparkles, X, AlertTriangle } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import DashboardSelect from "@/components/DashboardSelect";

const AUDIENCE_OPTIONS = [
  { value: "all", label: "Everyone (owners & customers)" },
  { value: "owners", label: "Shop owners only" },
  { value: "customers", label: "Customers only" },
];

export default function AnnouncementsPage() {
  const { token } = useAuth();
  
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState("all");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string, type: 'success' | 'error' } | null>(null);

  // Urgent Emergency Broadcast Modal State
  const [showUrgentModal, setShowUrgentModal] = useState(false);
  const [urgentTitle, setUrgentTitle] = useState("");
  const [urgentBody, setUrgentBody] = useState("");
  const [isUrgentSubmitting, setIsUrgentSubmitting] = useState(false);
  const [urgentError, setUrgentError] = useState<string | null>(null);

  const openUrgentModal = () => {
    setUrgentTitle(title.trim() || "🚨 URGENT: Critical Platform Advisory");
    setUrgentBody(
      body.trim() ||
      "Attention all WashQueue users: An urgent system advisory has been issued. Please check your notifications and app status immediately."
    );
    setUrgentError(null);
    setShowUrgentModal(true);
  };

  const handleSendUrgentAlert = async () => {
    if (!urgentTitle.trim() || !urgentBody.trim()) {
      setUrgentError("Alert title and message cannot be empty.");
      return;
    }

    setIsUrgentSubmitting(true);
    setUrgentError(null);

    try {
      const response = await apiFetch("/admin/announcements/broadcast", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: urgentTitle.trim(),
          body: urgentBody.trim(),
          target_audience: "all",
        }),
      });

      const data = await response.json();

      if (data.success) {
        setStatusMessage({ text: data.message || "Urgent emergency alert broadcasted successfully!", type: "success" });
        setShowUrgentModal(false);
      } else {
        setUrgentError(data.error || "Failed to broadcast urgent alert.");
      }
    } catch (err) {
      console.error("Urgent broadcast error:", err);
      setUrgentError("Network error — could not reach server.");
    } finally {
      setIsUrgentSubmitting(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      setStatusMessage({ text: "Title and Message Content are required.", type: 'error' });
      return;
    }

    setIsSubmitting(true);
    setStatusMessage(null);

    try {
      const response = await apiFetch("/admin/announcements/broadcast", {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          title,
          body,
          target_audience: audience
        })
      });

      const data = await response.json();

      if (data.success) {
        setStatusMessage({ text: data.message || "Announcement sent!", type: 'success' });
        setTitle("");
        setBody("");
      } else {
        setStatusMessage({ text: data.error || "Couldn't send announcement.", type: 'error' });
      }
    } catch (err) {
      console.error("Broadcast error:", err);
      setStatusMessage({ text: "Network error — try again.", type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="dashboard-page animate-in fade-in duration-500 relative">
      
      {/* Header */}
      <div className="flex items-end justify-between dashboard-page-header">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-slate-400">
            <Bell size={15} />
            <span className="text-xs font-semibold tracking-wider uppercase">Broadcast Messages</span>
          </div>
          <h1 className="dashboard-title">Post Announcement</h1>
          <p className="text-slate-400 text-xs font-medium tracking-wide">Notify WashQueue platform users</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        
        {/* Left Column: Form */}
        <div className="glass-card relative overflow-hidden">
          <div className="relative z-10 dashboard-card">
            <div className="flex items-center gap-3.5 mb-5 border-b border-slate-800 pb-4">
              <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700/80 flex items-center justify-center">
                <Send className="w-5 h-5 text-slate-200" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white tracking-tight">Create Notification</h2>
                <p className="text-xs text-slate-400 font-medium">App-wide broadcast notice</p>
              </div>
            </div>

            <form onSubmit={handlePublish} className="space-y-5">
              
              <div className="space-y-2 mb-4">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider px-0.5">Quick Presets</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { icon: Zap, label: "New Release", title: "New Features Released", body: "We have just deployed a major system update! Enjoy a faster queue experience and new tracking features." },
                    { icon: Gift, label: "Promotion", title: "Holiday Special Rewards", body: "Earn 2x reward points for every car wash this weekend! Valid for all services. Book your slot now!" },
                    { icon: CheckCircle2, label: "System OK", title: "System Update Complete", body: "Our scheduled maintenance is finished. All services are back online and fully synchronized." },
                    { icon: ShieldAlert, label: "Policy", title: "Important Policy Update", body: "Please review our updated service terms in the profile section. These changes help us serve you better." },
                    { icon: Sparkles, label: "Performance", title: "Speed Optimization", body: "We've improved our map loading speeds by 50%. Finding your favorite shop is now faster than ever!" },
                    { icon: Megaphone, label: "General", title: "WashQueue Update", body: "Important update regarding WashQueue service availability in Negros for this coming week." }
                  ].map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setTitle(preset.title);
                        setBody(preset.body);
                      }}
                      className="flex flex-col items-center justify-center p-3 bg-slate-900/60 border border-slate-800 rounded-xl hover:bg-slate-800/80 hover:border-slate-700 transition-all text-center group"
                    >
                      <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center mb-1.5 text-slate-300 group-hover:text-white transition-colors">
                        <preset.icon size={15} />
                      </div>
                      <span className="text-[11px] font-semibold text-slate-300 group-hover:text-white transition-colors">{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider px-0.5">Announcement Title</label>
                <input 
                  type="text" 
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Scheduled maintenance this weekend" 
                  className="dashboard-input w-full px-4 py-3 text-sm font-medium"
                  disabled={isSubmitting}
                />
              </div>
              
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider px-0.5">Message Content</label>
                <textarea 
                  rows={5} 
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write your announcement details here..." 
                  className="dashboard-input w-full px-4 py-3 text-sm font-medium resize-none leading-relaxed"
                  disabled={isSubmitting}
                ></textarea>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider px-0.5">Target Audience</label>
                <DashboardSelect
                  value={audience}
                  onChange={setAudience}
                  options={AUDIENCE_OPTIONS}
                  size="lg"
                  disabled={isSubmitting}
                  aria-label="Who should see this"
                />
              </div>

              {statusMessage && (
                <div className={`p-3.5 rounded-xl flex items-center gap-2.5 text-xs font-semibold uppercase tracking-wider ${
                  statusMessage.type === 'success' 
                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' 
                    : 'bg-red-500/10 text-red-400 border border-red-500/20'
                }`}>
                  {statusMessage.type === 'success' ? <CheckCircle2 size={16} /> : <ShieldAlert size={16} />}
                  {statusMessage.text}
                </div>
              )}

              <button 
                type="submit" 
                disabled={isSubmitting}
                className="w-full bg-slate-100 hover:bg-white text-slate-900 font-bold text-xs uppercase tracking-wider py-3.5 rounded-xl transition-all active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2 mt-4"
              >
                {isSubmitting ? (
                  <>
                    <Activity className="animate-spin" size={16} />
                    Sending Announcement…
                  </>
                ) : (
                  <>
                    <Send size={15} />
                    Send Announcement
                  </>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Right Column: Status / Emergency */}
        <div className="space-y-4 flex flex-col">
          
          <div className="glass-card dashboard-card border border-red-500/30 bg-red-950/20 p-5 rounded-2xl">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-9 h-9 rounded-xl bg-red-500/20 flex items-center justify-center">
                <ShieldAlert className="w-5 h-5 text-red-400" />
              </div>
              <h3 className="text-base font-bold text-red-300">Urgent Platform Notice</h3>
            </div>
            <p className="text-slate-300 text-xs font-normal leading-relaxed mb-4">
              Send an urgent emergency alert immediately to all active application users.
            </p>
            <button 
              type="button"
              onClick={openUrgentModal}
              disabled={isSubmitting || isUrgentSubmitting}
              className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-bold uppercase tracking-wider transition-colors w-full sm:w-auto flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <ShieldAlert size={14} />
              Send Urgent Alert
            </button>
          </div>

          <div className="glass-card flex-1 flex flex-col items-center justify-center text-center gap-3 p-8 border border-slate-800 rounded-2xl">
            <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-400">
              <Bell className="w-6 h-6" />
            </div>
            <div>
              <div className="font-bold text-slate-200 text-sm">Past Announcements</div>
              <p className="text-slate-400 text-xs mt-1 leading-relaxed max-w-[240px]">
                Previously broadcasted messages and user delivery logs will appear here.
              </p>
            </div>
          </div>

        </div>
      </div>

      {/* Urgent Broadcast Confirmation Modal */}
      {showUrgentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
          <div 
            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            onClick={() => !isUrgentSubmitting && setShowUrgentModal(false)}
          />
          <div className="relative glass-card border border-red-500/40 bg-slate-950 p-6 max-w-lg w-full rounded-2xl shadow-2xl shadow-red-950/50 space-y-5 animate-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between border-b border-red-500/20 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-500/20 border border-red-500/30 flex items-center justify-center">
                  <ShieldAlert className="w-5 h-5 text-red-400" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight">Broadcast Urgent Alert</h3>
                  <p className="text-xs text-red-300/80 font-medium">Sends an immediate emergency alert to all users</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowUrgentModal(false)}
                disabled={isUrgentSubmitting}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4">
              <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-red-200 leading-relaxed flex items-center gap-2.5">
                <AlertTriangle size={18} className="text-red-400 shrink-0" />
                <span>This alert will be broadcast immediately to <strong>all active customers and shop owners</strong>.</span>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Alert Title</label>
                <input
                  type="text"
                  value={urgentTitle}
                  onChange={(e) => setUrgentTitle(e.target.value)}
                  placeholder="e.g., 🚨 URGENT: System-Wide Advisory"
                  className="dashboard-input w-full px-4 py-2.5 text-sm font-medium"
                  disabled={isUrgentSubmitting}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Alert Message</label>
                <textarea
                  rows={4}
                  value={urgentBody}
                  onChange={(e) => setUrgentBody(e.target.value)}
                  placeholder="Describe the urgent notice or advisory..."
                  className="dashboard-input w-full px-4 py-2.5 text-sm font-medium resize-none leading-relaxed"
                  disabled={isUrgentSubmitting}
                />
              </div>

              {urgentError && (
                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-xs font-semibold text-red-400 flex items-center gap-2">
                  <ShieldAlert size={14} />
                  {urgentError}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowUrgentModal(false)}
                disabled={isUrgentSubmitting}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSendUrgentAlert}
                disabled={isUrgentSubmitting}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 shadow-lg shadow-red-950/40 disabled:opacity-50"
              >
                {isUrgentSubmitting ? (
                  <>
                    <Activity className="animate-spin" size={14} />
                    Broadcasting…
                  </>
                ) : (
                  <>
                    <Send size={14} />
                    Broadcast Alert Now
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
