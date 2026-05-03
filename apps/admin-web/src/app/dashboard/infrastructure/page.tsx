"use client";

import { useEffect, useState, useMemo } from "react";
import { 
  Droplets, Coins, Plus, Search, MapPin, 
  Trash2, Edit3, Loader2, AlertCircle, X, 
  CheckCircle2, Filter, Zap, LayoutGrid
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

type InfraNode = {
  layer_id: string;
  layer_type: 'public_restroom' | 'peso_vendo' | 'fuel_station' | 'atm' | 'convenience_store';
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  notes: string | null;
  is_active: boolean;
  created_at: string;
};

export default function InfrastructurePage() {
  const { token, user } = useAuth();
  const [nodes, setNodes] = useState<InfraNode[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<string>("all");
  
  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [currentNode, setCurrentNode] = useState<Partial<InfraNode>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

  const fetchNodes = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_URL}/admin/infrastructure`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      if (data.success) {
        setNodes(data.data);
      } else {
        setError("Satellite sync failed.");
      }
    } catch (err) {
      setError("Network cluster unreachable.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (token) fetchNodes();
  }, [token]);

  const filteredNodes = useMemo(() => {
    return nodes.filter(node => {
      const matchesSearch = node.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            node.address.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesTab = activeTab === "all" || 
                         (activeTab === "pee" && node.layer_type === "public_restroom") ||
                         (activeTab === "vendo" && node.layer_type === "peso_vendo");
      return matchesSearch && matchesTab;
    });
  }, [nodes, searchQuery, activeTab]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const method = isEditing ? 'PATCH' : 'POST';
      const url = isEditing 
        ? `${API_URL}/admin/infrastructure/${currentNode.layer_id}`
        : `${API_URL}/admin/infrastructure`;

      const payload = {
        ...currentNode,
        admin_user_id: user?.user_id
      };

      const response = await fetch(url, {
        method,
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json();
      if (data.success) {
        setIsModalOpen(false);
        fetchNodes();
      } else {
        alert(data.error || "Operation failed.");
      }
    } catch (err: any) {
      console.error("Infrastructure Sync Error:", err);
      alert(`System communication error: ${err.message || "Network Cluster Offline"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to decommission this node?")) return;
    try {
      const response = await fetch(`${API_URL}/admin/infrastructure/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      if (data.success) fetchNodes();
    } catch (err) {
      alert("Decommissioning failed.");
    }
  };

  const openAddModal = () => {
    setIsEditing(false);
    setCurrentNode({
      layer_type: 'public_restroom',
      is_active: true,
      name: '',
      address: '',
      latitude: 10.69,
      longitude: 122.95,
      notes: ''
    });
    setIsModalOpen(true);
  };

  const openEditModal = (node: InfraNode) => {
    setIsEditing(true);
    setCurrentNode(node);
    setIsModalOpen(true);
  };

  const tabs = [
    { id: "all", label: "ALL NODES", icon: LayoutGrid },
    { id: "pee", label: "PEE STATIONS", icon: Droplets },
    { id: "vendo", label: "PESO VENDO", icon: Coins },
  ];

  return (
    <div className="p-10 space-y-12 animate-in">
      {/* Header */}
      <div className="flex items-end justify-between border-b border-white/5 pb-8">
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-teal-400">
            <Zap size={16} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">Infrastructure Matrix Active</span>
          </div>
          <h1 className="text-5xl font-black italic tracking-tighter uppercase leading-none">Infrastructure Hub</h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">Auxiliary Service Node Network Control</p>
        </div>
        <button 
          onClick={openAddModal}
          className="bg-white text-teal-900 px-8 py-4 rounded-2xl font-black text-xs tracking-widest uppercase hover:scale-105 transition-all active:scale-95 flex items-center gap-3 shadow-xl shadow-teal-500/20"
        >
          <Plus size={18} strokeWidth={3} />
          Initialize Node
        </button>
      </div>

      {/* Stats & Filters */}
      <div className="flex flex-col lg:flex-row gap-8 items-start">
        <div className="flex gap-2 p-1.5 bg-white/5 rounded-[20px] border border-white/5 shrink-0">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-3 px-6 py-3 rounded-2xl text-[10px] font-black tracking-widest transition-all ${
                activeTab === tab.id ? "bg-white text-teal-900 shadow-lg" : "text-white/40 hover:text-white hover:bg-white/5"
              }`}
            >
              <tab.icon size={14} />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 w-full lg:max-w-md">
          <Search className="absolute left-6 top-1/2 -translate-y-1/2 text-white/20" size={18} />
          <input 
            type="text" 
            placeholder="Search Global Infrastructure..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white/5 border border-white/5 rounded-2xl py-4 pl-16 pr-6 text-sm font-bold placeholder:text-white/10 focus:outline-none focus:ring-2 focus:ring-teal-500/20 transition-all"
          />
        </div>
      </div>

      {/* Main Grid */}
      {isLoading ? (
        <div className="p-24 flex flex-col items-center justify-center gap-6 opacity-40">
          <Loader2 className="w-12 h-12 animate-spin text-teal-500" />
          <span className="text-[10px] font-black tracking-[0.3em] uppercase">Syncing Matrix...</span>
        </div>
      ) : filteredNodes.length === 0 ? (
        <div className="p-24 glass-card text-center space-y-6 opacity-40">
          <LayoutGrid size={64} className="mx-auto text-teal-500/20" />
          <div className="text-[10px] font-black tracking-[0.4em] uppercase">No Auxiliary Nodes Detected</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {filteredNodes.map(node => (
            <div key={node.layer_id} className="glass-card group hover:bg-white/5 transition-all p-8 relative overflow-hidden">
              <div className="absolute top-0 right-0 p-8 opacity-0 group-hover:opacity-100 transition-opacity flex gap-2">
                <button 
                  onClick={() => openEditModal(node)}
                  className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white text-white hover:text-teal-900 flex items-center justify-center transition-all"
                >
                  <Edit3 size={16} />
                </button>
                <button 
                  onClick={() => handleDelete(node.layer_id)}
                  className="w-10 h-10 rounded-xl bg-white/10 hover:bg-red-500 text-white flex items-center justify-center transition-all"
                >
                  <Trash2 size={16} />
                </button>
              </div>

              <div className="flex items-start gap-6 mb-8">
                <div className={`w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg ${
                  node.layer_type === 'public_restroom' ? 'bg-blue-600' : 'bg-amber-600'
                }`}>
                  {node.layer_type === 'public_restroom' ? <Droplets className="text-white" /> : <Coins className="text-white" />}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-2xl font-black italic tracking-tighter uppercase truncate mb-1 group-hover:text-teal-400 transition-colors">
                    {node.name}
                  </h3>
                  <div className="flex items-center gap-2 text-[9px] font-black tracking-widest text-white/30 uppercase">
                    <MapPin size={10} />
                    {node.address}
                  </div>
                </div>
              </div>

              <div className="space-y-4 border-t border-white/5 pt-6">
                <div className="flex justify-between items-center text-[10px] font-black">
                  <span className="text-white/20 tracking-widest uppercase">Coordinates</span>
                  <span className="text-teal-500">{node.latitude.toFixed(5)}, {node.longitude.toFixed(5)}</span>
                </div>
                <div className="flex justify-between items-center text-[10px] font-black">
                  <span className="text-white/20 tracking-widest uppercase">Network Status</span>
                  <span className={node.is_active ? "text-green-500" : "text-red-500"}>
                    {node.is_active ? "OPERATIONAL" : "OFFLINE"}
                  </span>
                </div>
                {node.notes && (
                  <div className="p-4 bg-white/5 rounded-xl text-[10px] font-bold text-white/40 leading-relaxed italic">
                    "{node.notes}"
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center p-6">
          <div className="absolute inset-0 bg-teal-950/80 backdrop-blur-xl" onClick={() => setIsModalOpen(false)} />
          <div className="relative glass-card w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in duration-300">
            <div className="p-8 border-b border-white/5 flex items-center justify-between bg-white/5">
              <div className="space-y-1">
                <h2 className="text-2xl font-black italic uppercase tracking-tighter">
                  {isEditing ? "Modify Protocol" : "Initialize New Node"}
                </h2>
                <p className="text-[10px] font-black text-teal-400 tracking-widest uppercase">System Layer Integration</p>
              </div>
              <button onClick={() => setIsModalOpen(false)} className="text-white/20 hover:text-white transition-colors">
                <X size={24} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-8 space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">Node Name</label>
                  <input 
                    required
                    value={currentNode.name}
                    onChange={e => setCurrentNode({...currentNode, name: e.target.value})}
                    placeholder="E.g. Central Plaza Vendo"
                    className="w-full bg-white/5 border border-white/5 rounded-xl py-4 px-6 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">Node Type</label>
                  <select 
                    value={currentNode.layer_type}
                    onChange={e => setCurrentNode({...currentNode, layer_type: e.target.value as any})}
                    className="w-full bg-white/5 border border-white/5 rounded-xl py-4 px-6 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none appearance-none cursor-pointer"
                  >
                    <option value="public_restroom">Pee Station (Restroom)</option>
                    <option value="peso_vendo">Peso Vendo (Kiosk)</option>
                    <option value="fuel_station">Fuel Station</option>
                    <option value="atm">ATM Node</option>
                  </select>
                </div>
                <div className="space-y-2 md:col-span-2">
                  <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">Network Address</label>
                  <input 
                    required
                    value={currentNode.address}
                    onChange={e => setCurrentNode({...currentNode, address: e.target.value})}
                    placeholder="E.g. Main Street, Sector 7"
                    className="w-full bg-white/5 border border-white/5 rounded-xl py-4 px-6 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">Latitude</label>
                  <input 
                    type="number" step="any" required
                    value={currentNode.latitude}
                    onChange={e => setCurrentNode({...currentNode, latitude: parseFloat(e.target.value)})}
                    className="w-full bg-white/5 border border-white/5 rounded-xl py-4 px-6 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">Longitude</label>
                  <input 
                    type="number" step="any" required
                    value={currentNode.longitude}
                    onChange={e => setCurrentNode({...currentNode, longitude: parseFloat(e.target.value)})}
                    className="w-full bg-white/5 border border-white/5 rounded-xl py-4 px-6 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none"
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <label className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase">System Notes</label>
                  <textarea 
                    value={currentNode.notes || ''}
                    onChange={e => setCurrentNode({...currentNode, notes: e.target.value})}
                    rows={3}
                    placeholder="Operational remarks..."
                    className="w-full bg-white/5 border border-white/5 rounded-xl py-4 px-6 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 outline-none resize-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-6 border-t border-white/5">
                <label className="flex items-center gap-4 cursor-pointer group">
                  <div className={`w-12 h-6 rounded-full p-1 transition-all ${currentNode.is_active ? 'bg-teal-500' : 'bg-white/10'}`}>
                    <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-all ${currentNode.is_active ? 'translate-x-6' : 'translate-x-0'}`} />
                  </div>
                  <input 
                    type="checkbox" 
                    className="hidden"
                    checked={currentNode.is_active}
                    onChange={e => setCurrentNode({...currentNode, is_active: e.target.checked})}
                  />
                  <span className="text-[10px] font-black tracking-widest uppercase text-white/40 group-hover:text-white transition-colors">
                    Broadcast Node Active
                  </span>
                </label>

                <div className="flex gap-4">
                  <button 
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-8 py-4 rounded-xl font-black text-[10px] tracking-widest uppercase hover:bg-white/5 transition-all"
                  >
                    Abort
                  </button>
                  <button 
                    type="submit"
                    disabled={isSubmitting}
                    className="bg-white text-teal-900 px-10 py-4 rounded-xl font-black text-[10px] tracking-widest uppercase hover:scale-105 transition-all active:scale-95 disabled:opacity-50"
                  >
                    {isSubmitting ? "Processing..." : isEditing ? "Update Core" : "Confirm Sync"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
