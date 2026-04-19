import { Bell, ShieldAlert, Send } from "lucide-react";

export default function AnnouncementsPage() {
  return (
    <div className="p-8 h-full overflow-y-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold italic mb-2 leading-none uppercase">POST ANNOUNCEMENT</h1>
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-blue-500" />
          <p className="text-gray-500 tracking-wide font-medium text-[10px] uppercase">NEGROS REGIONAL FLEET BROADCAST</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white p-8 rounded-[32px] border border-gray-100 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 right-0 p-8 opacity-5">
            <Bell className="w-32 h-32" />
          </div>
          
          <div className="relative z-10">
            <div className="flex items-center gap-3 mb-8">
              <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center">
                <Send className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <h2 className="font-bold text-gray-900 tracking-tight">Create Notification</h2>
                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">Global Dispatch System</p>
              </div>
            </div>

            <form className="space-y-6">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1">Announcement Title</label>
                <input 
                  type="text" 
                  placeholder="e.g., Scheduled Maintenance" 
                  className="w-full px-5 py-4 bg-gray-50/50 border border-gray-100 rounded-2xl text-sm font-bold text-gray-900 placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500/50 transition-all"
                />
              </div>
              
              <div className="space-y-2">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1">Message Content</label>
                <textarea 
                  rows={5} 
                  placeholder="Write the announcement details here..." 
                  className="w-full px-5 py-4 bg-gray-50/50 border border-gray-100 rounded-2xl text-sm font-bold text-gray-900 placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500/50 transition-all resize-none"
                ></textarea>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1">Target Audience</label>
                <select className="w-full px-5 py-4 bg-gray-50/50 border border-gray-100 rounded-2xl text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500/50 transition-all appearance-none cursor-pointer">
                  <option value="all">All Users (Owners & Customers)</option>
                  <option value="owners">Registered Shop Owners Only</option>
                  <option value="customers">Customers Only</option>
                </select>
              </div>

              <button type="button" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase tracking-[0.2em] py-5 rounded-2xl shadow-lg shadow-blue-500/20 transition-all active:scale-[0.98]">
                Publish Announcement
              </button>
            </form>
          </div>
        </div>

        <div className="space-y-6 text-center lg:text-left">
          <div className="p-8 rounded-[32px] bg-slate-900 text-white relative overflow-hidden">
            <div className="relative z-10">
              <ShieldAlert className="w-10 h-10 text-amber-500 mb-6" />
              <h3 className="text-xl font-bold italic mb-3 uppercase">Emergency Broadcast</h3>
              <p className="text-slate-400 text-sm font-medium leading-relaxed mb-6">
                Broadcast critical system-wide alerts that bypass notification settings for immediate delivery to all active field nodes.
              </p>
              <button className="px-6 py-3 bg-white/10 hover:bg-white/20 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all">
                Configure Emergency Protocol
              </button>
            </div>
            <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/10 blur-3xl -mr-16 -mt-16 rounded-full" />
          </div>

          <div className="p-8 rounded-[32px] border border-dashed border-gray-300 flex flex-col items-center justify-center text-center gap-4 py-16">
            <div className="w-16 h-16 rounded-full bg-gray-50 flex items-center justify-center">
              <Bell className="w-6 h-6 text-gray-300" />
            </div>
            <div>
              <div className="font-bold text-gray-400 uppercase text-xs tracking-wider">No Recent Broadcasts</div>
              <p className="text-gray-300 text-[10px] font-bold uppercase mt-1">Previous announcements will appear here</p>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}
