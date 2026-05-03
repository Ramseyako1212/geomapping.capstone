"use client";

import { useState } from "react";
import { Bell, ShieldAlert, Send, Activity, CheckCircle2, Megaphone, Gift, Zap, Sparkles } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

export default function AnnouncementsPage() {
  const { token } = useAuth();
  
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState("all");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string, type: 'success' | 'error' } | null>(null);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      setStatusMessage({ text: "Title and Message Content are required.", type: 'error' });
      return;
    }

    setIsSubmitting(true);
    setStatusMessage(null);

    try {
      const response = await fetch(`${API_URL}/admin/announcements/broadcast`, {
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
        setStatusMessage({ text: data.message || "Broadcast published successfully!", type: 'success' });
        setTitle("");
        setBody("");
      } else {
        setStatusMessage({ text: data.error || "Failed to publish broadcast.", type: 'error' });
      }
    } catch (err) {
      console.error("Broadcast error:", err);
      setStatusMessage({ text: "Network error occurred while broadcasting.", type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-10 space-y-12 animate-in fade-in duration-500 relative">
      
      {/* Header */}
      <div className="flex items-end justify-between border-b border-white/5 pb-8">
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-teal-400">
            <Bell size={16} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">Global Dispatch System</span>
          </div>
          <h1 className="text-5xl font-black italic tracking-tighter uppercase leading-none">Post Announcement</h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">Negros Regional Fleet Broadcast</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        
        {/* Left Column: Form */}
        <div className="glass-card relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-8 opacity-5 transition-transform duration-1000 group-hover:scale-110">
            <Bell className="w-32 h-32" />
          </div>
          
          <div className="relative z-10 p-8">
            <div className="flex items-center gap-4 mb-8 border-b border-white/5 pb-6">
              <div className="w-12 h-12 rounded-xl bg-teal-500/20 flex items-center justify-center border border-teal-500/30">
                <Send className="w-6 h-6 text-teal-400" />
              </div>
              <div>
                <h2 className="text-2xl font-black italic tracking-tight text-white uppercase">Create Notification</h2>
                <p className="text-[10px] text-teal-400 font-bold uppercase tracking-widest">Network-Wide Broadcast</p>
              </div>
            </div>

            <form onSubmit={handlePublish} className="space-y-6">
              
              <div className="space-y-3 mb-8">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em] px-1">Quick Broadcast Presets</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    { icon: Zap, label: "New Release", title: "New Features Released", body: "We have just deployed a major system update! Enjoy a faster queue experience and new tracking features.", color: "text-teal-400" },
                    { icon: Gift, label: "Promotion", title: "Holiday Special Rewards", body: "Earn 2x reward points for every car wash this weekend! Valid for all services. Book your slot now!", color: "text-purple-400" },
                    { icon: CheckCircle2, label: "System OK", title: "System Update Complete", body: "Our scheduled maintenance is finished. All services are back online and fully synchronized.", color: "text-green-400" },
                    { icon: ShieldAlert, label: "Policy", title: "Important Policy Update", body: "Please review our updated service terms in the profile section. These changes help us serve you better.", color: "text-red-400" },
                    { icon: Sparkles, label: "Performance", title: "Speed Optimization", body: "We've improved our map loading speeds by 50%. Finding your favorite shop is now faster than ever!", color: "text-blue-400" },
                    { icon: Megaphone, label: "General", title: "Network Announcement", body: "Important update regarding the Negros Regional Fleet service availability for this coming week.", color: "text-amber-400" }
                  ].map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setTitle(preset.title);
                        setBody(preset.body);
                      }}
                      className="flex flex-col items-center justify-center p-4 bg-white/5 border border-white/5 rounded-2xl hover:bg-white/10 hover:border-teal-500/30 transition-all text-center group"
                    >
                      <div className={`w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform`}>
                        <preset.icon size={18} className={preset.color} />
                      </div>
                      <span className="text-[9px] font-black uppercase tracking-widest text-white/40 group-hover:text-teal-400 transition-colors">{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em] px-1">Announcement Title</label>
                <input 
                  type="text" 
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Scheduled Network Maintenance" 
                  className="w-full px-5 py-4 bg-white/5 border border-white/5 rounded-2xl text-sm font-bold text-white placeholder-white/20 focus:outline-none focus:ring-2 focus:ring-teal-500/50 transition-all"
                  disabled={isSubmitting}
                />
              </div>
              
              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em] px-1">Message Content</label>
                <textarea 
                  rows={5} 
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write the exact broadcast details here..." 
                  className="w-full px-5 py-4 bg-white/5 border border-white/5 rounded-2xl text-sm font-bold text-white placeholder-white/20 focus:outline-none focus:ring-2 focus:ring-teal-500/50 transition-all resize-none"
                  disabled={isSubmitting}
                ></textarea>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em] px-1">Target Audience</label>
                <div className="relative">
                  <select 
                    value={audience}
                    onChange={(e) => setAudience(e.target.value)}
                    className="w-full px-5 py-4 bg-[#0a1118] border border-white/10 rounded-2xl text-sm font-bold text-white focus:outline-none focus:ring-2 focus:ring-teal-500/50 transition-all appearance-none cursor-pointer"
                    disabled={isSubmitting}
                  >
                    <option value="all">ALL NODES (Owners & Customers)</option>
                    <option value="owners">VERIFIED OWNERS ONLY</option>
                    <option value="customers">CUSTOMERS ONLY</option>
                  </select>
                  <div className="absolute right-5 top-1/2 -translate-y-1/2 pointer-events-none text-white/40">▼</div>
                </div>
              </div>

              {statusMessage && (
                <div className={`p-4 rounded-xl flex items-center gap-3 text-xs font-bold uppercase tracking-widest ${
                  statusMessage.type === 'success' 
                    ? 'bg-green-500/20 text-green-400 border border-green-500/30' 
                    : 'bg-red-500/20 text-red-400 border border-red-500/30'
                }`}>
                  {statusMessage.type === 'success' ? <CheckCircle2 size={16} /> : <ShieldAlert size={16} />}
                  {statusMessage.text}
                </div>
              )}

              <button 
                type="submit" 
                disabled={isSubmitting}
                className="w-full bg-teal-500 hover:bg-teal-400 text-teal-950 font-black text-xs uppercase tracking-[0.2em] py-5 rounded-2xl shadow-[0_0_20px_rgba(20,184,166,0.3)] hover:shadow-[0_0_30px_rgba(20,184,166,0.5)] transition-all active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2 mt-4"
              >
                {isSubmitting ? (
                  <>
                    <Activity className="animate-spin" size={16} />
                    TRANSMITTING...
                  </>
                ) : (
                  <>
                    <Send size={16} />
                    EXECUTE BROADCAST
                  </>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Right Column: Status / Emergency */}
        <div className="space-y-6 flex flex-col">
          
          <div className="glass-card p-8 border-l-4 border-l-red-500 relative overflow-hidden bg-gradient-to-br from-red-950/40 to-transparent">
            <div className="relative z-10">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-full bg-red-500/20 flex items-center justify-center animate-pulse">
                  <ShieldAlert className="w-5 h-5 text-red-400" />
                </div>
                <h3 className="text-xl font-black italic uppercase tracking-tighter text-red-400">Emergency Protocol</h3>
              </div>
              <p className="text-white/40 text-xs font-bold leading-relaxed mb-6">
                Broadcast critical system-wide alerts. This bypasses standard notification throttling for immediate delivery to all active field nodes.
              </p>
              <button className="px-6 py-3 bg-red-500/10 border border-red-500/30 hover:bg-red-500/20 rounded-xl text-[10px] text-red-400 font-black uppercase tracking-widest transition-all w-full md:w-auto">
                Arm Override Protocol
              </button>
            </div>
            <div className="absolute -top-16 -right-16 w-48 h-48 bg-red-500/10 blur-[50px] rounded-full" />
          </div>

          <div className="glass-card flex-1 flex flex-col items-center justify-center text-center gap-4 p-12 border-dashed border-white/10 bg-transparent">
            <div className="w-20 h-20 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mb-2">
              <Bell className="w-8 h-8 text-white/20" />
            </div>
            <div>
              <div className="font-black text-white/40 uppercase text-xs tracking-[0.2em]">Broadcast Ledger</div>
              <p className="text-white/20 text-[10px] font-bold uppercase mt-2 tracking-widest leading-relaxed max-w-[200px]">
                Historical transmission logs will appear here once synchronized.
              </p>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
