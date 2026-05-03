"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ShieldCheck, CheckCircle2, XCircle, MapPin, Loader2, AlertCircle, ChevronRight, Activity, Zap, ExternalLink, FileText, Image as ImageIcon } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

type ApprovalItem = {
  pending_id: string;
  status: string;
  review_notes: string | null;
  submitted_at: string;
  owner: {
    owner_id: string | null;
    user_id: string | null;
    full_name: string;
    contact_number: string | null;
    email: string | null;
  };
  shop: {
    shop_name: string;
    shop_address: string;
    contact_number: string;
    latitude: number;
    longitude: number;
    business_permit_url: string | null;
    personal_id_type: string | null;
    personal_id_front_url: string | null;
    personal_id_back_url: string | null;
    shop_photo_url: string | null;
  };
};

type ApprovalPayload = {
  success: boolean;
  stats: {
    total_pending: number;
    approved_today: number;
    rejected_total: number;
  };
  approvals: ApprovalItem[];
};

export default function ApprovalsPage() {
  const { token } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<ApprovalPayload | null>(null);
  const [expandedDocs, setExpandedDocs] = useState<Record<string, boolean>>({});
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

  const fetchApprovals = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_URL}/admin/approvals?status=all`, {
        cache: "no-store",
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Data sync failed");
      }
      setPayload(data);
    } catch (err: any) {
      setError(err.message || "Network synchronization offline");
    } finally {
      setIsLoading(false);
    }
  }, [token, API_URL]);

  useEffect(() => {
    fetchApprovals();
  }, [fetchApprovals]);

  const pendingApprovals = useMemo(() => {
    return (payload?.approvals || []).filter((item) => item.status === "pending" || item.status === "under_review");
  }, [payload]);

  const handleDecision = async (pendingId: string, decision: "approve" | "reject") => {
    try {
      setIsMutating(true);
      setError(null);
      const response = await fetch(`${API_URL}/admin/approvals/${pendingId}/${decision}`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          review_notes: decision === "approve" ? "Verified and authorized via Admin Command" : "Authorization rejected",
        }),
      });
      if (!response.ok) throw new Error(`Protocol ${decision} failed`);
      await fetchApprovals();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsMutating(false);
    }
  };

  const statsMatrix = [
    { label: "PENDING NODES", value: payload?.stats.total_pending ?? 0, icon: Activity, color: "text-teal-400" },
    { label: "AUTHORIZED TODAY", value: payload?.stats.approved_today ?? 0, icon: ShieldCheck, color: "text-white" },
    { label: "REJECTED TOTAL", value: payload?.stats.rejected_total ?? 0, icon: XCircle, color: "text-red-400" },
    { label: "NETWORK UPTIME", value: "99.9%", icon: Zap, color: "text-teal-500" },
  ];

  return (
    <div className="p-10 space-y-12 animate-in">
      {/* Page Heading */}
      <div className="flex items-end justify-between border-b border-white/5 pb-8">
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-teal-400">
            <ShieldCheck size={16} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">Security Protocol Active</span>
          </div>
          <h1 className="text-5xl font-black italic tracking-tighter uppercase leading-none">Shop Approvals</h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">Validate and Initialize New Service Points</p>
        </div>
      </div>

      {error && (
        <div className="glass-card bg-red-500/10 border-red-500/20 p-6 flex items-center gap-4 text-red-400">
          <AlertCircle size={24} />
          <div className="text-sm font-bold uppercase tracking-widest">{error}</div>
        </div>
      )}

      {/* Stats Cluster */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
        {statsMatrix.map((stat, i) => (
          <div key={i} className="glass-card p-8 group hover:bg-white/5 transition-all">
            <div className="flex items-center justify-between mb-8">
              <div className="w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center">
                <stat.icon className={`w-6 h-6 ${stat.color}`} />
              </div>
              <span className="text-[9px] font-black text-white/20 tracking-widest uppercase">REAL-TIME</span>
            </div>
            <div className="text-4xl font-black tracking-tighter mb-1 leading-none">{stat.value}</div>
            <div className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Main Approval Queue */}
      <div className="space-y-6">
        <h2 className="text-[10px] font-black text-white/30 tracking-[0.4em] uppercase pl-2">Pending Authorization Queue</h2>
        
        <div className="glass-card overflow-hidden">
          {isLoading ? (
            <div className="p-24 flex flex-col items-center justify-center gap-6">
              <Loader2 className="w-12 h-12 animate-spin text-teal-500" />
              <span className="text-[10px] font-black tracking-[0.3em] uppercase opacity-40">Syncing Matrix...</span>
            </div>
          ) : pendingApprovals.length === 0 ? (
            <div className="p-24 text-center space-y-4 opacity-40">
              <CheckCircle2 size={64} className="mx-auto text-teal-500/50" />
              <div className="text-[10px] font-black tracking-[0.4em] uppercase">Queue Fully Authorized</div>
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {pendingApprovals.map((req) => (
                <div key={req.pending_id} className="p-8 hover:bg-white/5 transition-all group">
                    <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-10">
                      <div className="space-y-8 flex-1">
                        {/* Header Info */}
                        <div>
                          <h3 className="text-3xl font-black italic tracking-tighter uppercase mb-3 group-hover:text-teal-400 transition-colors">
                            {req.shop.shop_name}
                          </h3>
                          <div className="flex flex-wrap gap-2">
                            <span className="px-3 py-1 bg-white/5 border border-white/5 rounded-lg text-[9px] font-black tracking-widest uppercase">
                              ID: {req.pending_id.substring(0, 8)}
                            </span>
                            <span className="px-3 py-1 bg-teal-500 text-white rounded-lg text-[9px] font-black tracking-widest uppercase">
                              {req.owner.full_name}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                          {/* Contact Info */}
                          <div className="space-y-2">
                            <div className="text-[9px] font-black text-white/20 uppercase tracking-widest">Communication Channel</div>
                            <div className="text-sm font-bold text-white/80">{req.owner.email}</div>
                            <div className="text-[10px] font-black text-teal-500/60 uppercase">{req.owner.contact_number}</div>
                          </div>

                          {/* Location Info */}
                          <div className="space-y-2">
                            <div className="text-[9px] font-black text-white/20 uppercase tracking-widest">Node Location</div>
                            <div className="text-sm font-bold text-white/80 truncate">{req.shop.shop_address}</div>
                            <a
                              href={`https://www.google.com/maps?q=${req.shop.latitude},${req.shop.longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-2 text-[10px] font-black text-teal-400 hover:text-teal-300 transition-colors uppercase tracking-widest mt-1"
                            >
                              <MapPin size={12} />
                              Verify Map Coordinates
                              <ExternalLink size={10} />
                            </a>
                          </div>
                        </div>

                        {/* Document Verification Section — Collapsible */}
                        <div className="pt-4 border-t border-white/5">
                          <button
                            onClick={() => setExpandedDocs(prev => ({ ...prev, [req.pending_id]: !prev[req.pending_id] }))}
                            className="w-full flex items-center justify-between py-2 group cursor-pointer"
                          >
                            <div className="flex items-center gap-2">
                              <FileText size={14} className="text-white/30" />
                              <span className="text-[10px] font-black text-white/30 uppercase tracking-widest group-hover:text-white/50 transition-colors">Verification Documents</span>
                              <span className="text-[9px] text-teal-400/60 font-medium">({[req.shop.shop_photo_url, req.shop.business_permit_url, req.shop.personal_id_front_url, req.shop.personal_id_back_url].filter(Boolean).length}/4)</span>
                            </div>
                            <ChevronRight 
                              size={14} 
                              className={`text-white/20 transition-transform duration-300 ${expandedDocs[req.pending_id] ? 'rotate-90' : ''}`} 
                            />
                          </button>
                          <div 
                            className={`grid transition-all duration-300 ease-in-out ${expandedDocs[req.pending_id] ? 'grid-rows-[1fr] opacity-100 mt-3' : 'grid-rows-[0fr] opacity-0'}`}
                          >
                            <div className="overflow-hidden">
                              <div className="max-w-2xl mx-auto">
                                <div className="grid grid-cols-2 gap-4">
                                  {/* Shop Photo */}
                                  <div className="p-3 bg-white/5 rounded-xl border border-white/5 group/doc">
                                    <div className="flex items-center gap-1.5 text-white/40 mb-3">
                                      <ImageIcon size={12} />
                                      <span className="text-[9px] font-black uppercase tracking-widest">Shop Photo</span>
                                    </div>
                                    {req.shop.shop_photo_url ? (
                                      <div 
                                        onClick={() => setSelectedImage(req.shop.shop_photo_url)}
                                        className="relative aspect-square w-full rounded-lg overflow-hidden bg-black/20 border border-white/5 cursor-zoom-in group-hover/doc:border-teal-500/30 transition-all"
                                      >
                                        <img 
                                          src={req.shop.shop_photo_url} 
                                          alt="Shop" 
                                          className="w-full h-full object-cover opacity-80 group-hover/doc:opacity-100 transition-opacity" 
                                        />
                                        <div className="absolute inset-0 bg-teal-500/5 opacity-0 group-hover/doc:opacity-100 transition-opacity" />
                                      </div>
                                    ) : (
                                      <div className="aspect-square w-full rounded-lg bg-black/20 border border-white/5 flex items-center justify-center">
                                        <span className="text-[10px] text-white/20 italic">No photo</span>
                                      </div>
                                    )}
                                  </div>

                                  {/* Business Permit */}
                                  <div className="p-3 bg-white/5 rounded-xl border border-white/5 group/doc">
                                    <div className="flex items-center gap-1.5 text-white/40 mb-3">
                                      <FileText size={12} />
                                      <span className="text-[9px] font-black uppercase tracking-widest">Permit</span>
                                    </div>
                                    {req.shop.business_permit_url ? (
                                      <div 
                                        onClick={() => setSelectedImage(req.shop.business_permit_url)}
                                        className="relative aspect-square w-full rounded-lg overflow-hidden bg-black/20 border border-white/5 cursor-zoom-in group-hover/doc:border-teal-500/30 transition-all"
                                      >
                                        <img 
                                          src={req.shop.business_permit_url} 
                                          alt="Permit" 
                                          className="w-full h-full object-cover opacity-80 group-hover/doc:opacity-100 transition-opacity" 
                                        />
                                        <div className="absolute inset-0 bg-teal-500/5 opacity-0 group-hover/doc:opacity-100 transition-opacity" />
                                      </div>
                                    ) : (
                                      <div className="aspect-square w-full rounded-lg bg-black/20 border border-white/5 flex items-center justify-center">
                                        <span className="text-[10px] text-red-400 italic font-bold">Missing</span>
                                      </div>
                                    )}
                                  </div>

                                  {/* ID Front */}
                                  <div className="p-3 bg-white/5 rounded-xl border border-white/5 group/doc">
                                    <div className="flex items-center gap-1.5 text-white/40 mb-3">
                                      <ImageIcon size={12} />
                                      <span className="text-[9px] font-black uppercase tracking-widest truncate">{req.shop.personal_id_type || 'ID'} (F)</span>
                                    </div>
                                    {req.shop.personal_id_front_url ? (
                                      <div 
                                        onClick={() => setSelectedImage(req.shop.personal_id_front_url)}
                                        className="relative aspect-square w-full rounded-lg overflow-hidden bg-black/20 border border-white/5 cursor-zoom-in group-hover/doc:border-teal-500/30 transition-all"
                                      >
                                        <img 
                                          src={req.shop.personal_id_front_url} 
                                          alt="ID Front" 
                                          className="w-full h-full object-cover opacity-80 group-hover/doc:opacity-100 transition-opacity" 
                                        />
                                        <div className="absolute inset-0 bg-teal-500/5 opacity-0 group-hover/doc:opacity-100 transition-opacity" />
                                      </div>
                                    ) : (
                                      <div className="aspect-square w-full rounded-lg bg-black/20 border border-white/5 flex items-center justify-center">
                                        <span className="text-[10px] text-red-400 italic font-bold">Missing</span>
                                      </div>
                                    )}
                                  </div>

                                  {/* ID Back */}
                                  <div className="p-3 bg-white/5 rounded-xl border border-white/5 group/doc">
                                    <div className="flex items-center gap-1.5 text-white/40 mb-3">
                                      <ImageIcon size={12} />
                                      <span className="text-[9px] font-black uppercase tracking-widest truncate">{req.shop.personal_id_type || 'ID'} (B)</span>
                                    </div>
                                    {req.shop.personal_id_back_url ? (
                                      <div 
                                        onClick={() => setSelectedImage(req.shop.personal_id_back_url)}
                                        className="relative aspect-square w-full rounded-lg overflow-hidden bg-black/20 border border-white/5 cursor-zoom-in group-hover/doc:border-teal-500/30 transition-all"
                                      >
                                        <img 
                                          src={req.shop.personal_id_back_url} 
                                          alt="ID Back" 
                                          className="w-full h-full object-cover opacity-80 group-hover/doc:opacity-100 transition-opacity" 
                                        />
                                        <div className="absolute inset-0 bg-teal-500/5 opacity-0 group-hover/doc:opacity-100 transition-opacity" />
                                      </div>
                                    ) : (
                                      <div className="aspect-square w-full rounded-lg bg-black/20 border border-white/5 flex items-center justify-center">
                                        <span className="text-[10px] text-red-400 italic font-bold">Missing</span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-row xl:flex-col gap-3 justify-end mt-4 xl:mt-0 border-t xl:border-t-0 border-white/5 pt-6 xl:pt-0">
                        <button
                          disabled={isMutating}
                          onClick={() => handleDecision(req.pending_id, "approve")}
                          className="flex-1 xl:flex-none w-auto xl:w-20 h-16 xl:h-20 rounded-2xl xl:rounded-[32px] bg-white text-[#065F46] flex items-center justify-center hover:scale-105 xl:hover:scale-110 active:scale-95 transition-all shadow-xl shadow-teal-500/20 disabled:opacity-50"
                          title="Authorize Node"
                        >
                          {isMutating ? <Loader2 className="w-8 h-8 animate-spin" /> : <CheckCircle2 size={32} />}
                          <span className="xl:hidden ml-2 font-bold uppercase tracking-wider">Approve</span>
                        </button>
                        <button
                          disabled={isMutating}
                          onClick={() => handleDecision(req.pending_id, "reject")}
                          className="flex-1 xl:flex-none w-auto xl:w-20 h-16 xl:h-20 rounded-2xl xl:rounded-[32px] bg-white/5 border border-white/10 text-white/40 flex items-center justify-center hover:bg-red-500/20 hover:text-red-400 transition-all active:scale-95 disabled:opacity-50"
                          title="Reject Access"
                        >
                          <XCircle size={32} />
                          <span className="xl:hidden ml-2 font-bold uppercase tracking-wider">Reject</span>
                        </button>
                      </div>
                    </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Security Footer */}
      <div className="glass-card p-12 relative overflow-hidden bg-white/5 border-teal-500/10">
        <div className="absolute right-0 top-1/2 -translate-y-1/2 opacity-5 pointer-events-none">
          <ShieldCheck size={400} />
        </div>
        <div className="relative z-10 max-w-3xl space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-teal-500/20 flex items-center justify-center mb-6">
            <ShieldCheck size={32} className="text-teal-400" />
          </div>
          <h3 className="text-3xl font-black italic tracking-tighter uppercase">Protocol Alpha Authorized</h3>
          <p className="text-white/40 font-bold uppercase tracking-widest text-[11px] leading-loose">
            Validation of a service point initializes a global network broadcast. The shop profile will be indexed into the regional directory with 99.9% replication stability across all connected client nodes.
          </p>
          <div className="inline-flex px-6 py-3 bg-white/5 rounded-xl border border-white/5 text-[9px] font-black uppercase tracking-[0.3em] text-teal-400">
            Secure Pipeline Enabled
          </div>
        </div>
      </div>

      {/* Image Lightbox Modal */}
      {selectedImage && (
        <div 
          className="fixed inset-0 z-[100] flex items-center justify-center p-8 bg-black/90 backdrop-blur-md animate-in fade-in duration-300"
          onClick={() => setSelectedImage(null)}
        >
          <div className="absolute top-8 right-8 text-white/40 hover:text-white cursor-pointer transition-colors">
            <XCircle size={40} />
          </div>
          <div className="relative max-w-5xl max-h-full rounded-2xl overflow-hidden border border-white/10 shadow-2xl animate-in zoom-in-95 duration-300">
            <img 
              src={selectedImage} 
              alt="Verification Document" 
              className="w-full h-full object-contain" 
            />
          </div>
          <div className="absolute bottom-8 left-1/2 -translate-x-1/2 text-[10px] font-black text-white/20 uppercase tracking-[0.4em]">
            Click anywhere to exit
          </div>
        </div>
      )}
    </div>
  );
}
