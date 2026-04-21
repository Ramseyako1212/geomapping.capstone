"use client";

import { Coins } from "lucide-react";

export default function PesoVendoPage() {
  return (
    <div className="p-8 h-full overflow-y-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold italic mb-2">PESO VENDO</h1>
        <p className="text-gray-500 tracking-wide font-medium text-xs">PREPAID CARD & PAYMENT NETWORK</p>
      </div>

      <div className="bg-white rounded-[24px] p-8 border border-gray-100 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          <Coins className="w-6 h-6 text-blue-600" />
          <h2 className="text-xl font-bold text-gray-900">Peso Vendo Management</h2>
        </div>
        <p className="text-gray-500">Peso Vendo payment system coming soon...</p>
      </div>
    </div>
  );
}
