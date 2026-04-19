import { ShieldCheck, Zap, AlertCircle, CheckCircle2, XCircle } from "lucide-react";

export default function ApprovalsPage() {
  const pendingRequests = [
    { id: "REQ-001", entity: "SASE CARWASH ALPHA", category: "Network Node", date: "2024-03-20", priority: "High" },
    { id: "REQ-002", entity: "CLEAN HUB BETA", category: "Service Node", date: "2024-03-21", priority: "Medium" },
    { id: "REQ-003", entity: "NEGROS WASH GAMMA", category: "Data Node", date: "2024-03-21", priority: "Low" },
  ];

  const stats = [
    { label: "Total Pending", value: "12", color: "text-gray-900" },
    { label: "Verified Today", value: "24", color: "text-green-600" },
    { label: "Rejected Nodes", value: "2", color: "text-red-500" },
    { label: "Sync Stability", value: "98%", color: "text-blue-600" },
  ];

  return (
    <div className="p-8 h-full overflow-y-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold italic mb-2 leading-none uppercase">NODE APPROVALS</h1>
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-blue-500" />
          <p className="text-gray-500 tracking-wide font-medium text-[10px] uppercase">REGIONAL SECURITY CLEARANCE</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
        {stats.map((stat, i) => (
          <div key={i} className="bg-white rounded-[24px] p-6 border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-gray-400 tracking-widest uppercase mb-1">{stat.label}</div>
            <div className={`text-3xl font-black tracking-tight ${stat.color}`}>{stat.value}</div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-[32px] border border-gray-100 shadow-sm overflow-hidden min-h-[500px] flex flex-col">
        <div className="p-8 border-b border-gray-50 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Pending Verifications</h2>
            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider mt-1">Manual node authentication queue</p>
          </div>
          <button className="px-6 py-2.5 rounded-xl bg-blue-600 text-white text-[10px] font-black tracking-widest uppercase hover:bg-blue-700 transition-all active:scale-95 shadow-lg shadow-blue-500/10">
            Approve All
          </button>
        </div>
        
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {pendingRequests.map((req) => (
            <div key={req.id} className="p-6 bg-gray-50/50 hover:bg-gray-50 rounded-[24px] border border-gray-100/50 transition-all group flex items-center justify-between">
              <div className="flex items-center gap-6">
                <div className="w-14 h-14 rounded-2xl bg-white border border-gray-100 flex items-center justify-center font-black text-blue-600 text-xs shadow-sm group-hover:scale-105 transition-transform">
                  {req.id.split('-')[1]}
                </div>
                <div>
                  <div className="font-bold text-gray-900 text-lg leading-none mb-2 group-hover:text-blue-600 transition-colors uppercase">{req.entity}</div>
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{req.category}</span>
                    <span className="w-1 h-1 rounded-full bg-gray-300" />
                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{req.date}</span>
                  </div>
                </div>
              </div>
              
              <div className="flex items-center gap-6">
                <div className={`px-4 py-1.5 rounded-full text-[9px] font-black tracking-widest uppercase border ${
                  req.priority === 'High' ? 'bg-red-50 border-red-100 text-red-500 shadow-sm shadow-red-500/5' : 
                  req.priority === 'Medium' ? 'bg-amber-50 border-amber-100 text-amber-500' : 
                  'bg-blue-50 border-blue-100 text-blue-500'
                }`}>
                  <div className="flex items-center gap-1.5">
                    <AlertCircle className="w-3 h-3" />
                    {req.priority} Priority
                  </div>
                </div>
                <div className="flex gap-2">
                  <button className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700 transition-all shadow-lg shadow-blue-500/20 active:scale-90">
                    <CheckCircle2 className="w-5 h-5" />
                  </button>
                  <button className="w-11 h-11 rounded-xl bg-white border border-gray-200 text-gray-400 flex items-center justify-center hover:bg-red-50 hover:border-red-100 hover:text-red-500 transition-all active:scale-90 overflow-hidden relative group/btn">
                    <XCircle className="w-5 h-5 relative z-10" />
                  </button>
                </div>
              </div>
            </div>
          ))}

          {pendingRequests.length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="w-20 h-20 rounded-full bg-blue-50 flex items-center justify-center mb-6">
                <ShieldCheck className="w-10 h-10 text-blue-200" />
              </div>
              <h3 className="text-lg font-bold text-gray-900">Queue is Clear</h3>
              <p className="text-sm text-gray-400 font-medium">No pending node verifications at this time.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}