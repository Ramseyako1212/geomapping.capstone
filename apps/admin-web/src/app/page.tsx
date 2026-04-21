import Link from "next/link";
import { Store, ShieldCheck } from "lucide-react";

export default function Home() {
  return (
    <div className="flex h-screen bg-gray-50 items-center justify-center">
      <div className="bg-white p-10 rounded-2xl shadow-xl w-full max-w-md border border-gray-100 flex flex-col items-center">
        <div className="bg-blue-100 p-4 rounded-full mb-6">
          <Store className="w-10 h-10 text-blue-600" />
        </div>

        <h1 className="text-2xl font-bold text-gray-900 mb-2 text-center">Admin Portal</h1>
        <p className="text-gray-500 mb-8 text-center text-sm">Car Wash Queuing & Geomapping</p>

        <form className="flex flex-col gap-5 w-full">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-gray-700">Admin Email</label>
            <input
              type="email"
              placeholder="admin@platform.com"
              className="border border-gray-300 px-4 py-3 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all bg-gray-50 focus:bg-white"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-gray-700">Password</label>
            <input
              type="password"
              placeholder="••••••••"
              className="border border-gray-300 px-4 py-3 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all bg-gray-50 focus:bg-white"
            />
          </div>

          <Link href="/dashboard" className="w-full">
            <button type="button" className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 rounded-lg mt-2 shadow-sm shadow-blue-200 transition-colors">
              <ShieldCheck className="w-5 h-5" />
              Sign in as Admin
            </button>
          </Link>
        </form>

        <div className="mt-6 w-full border-t border-gray-200 pt-6">
          <Link href="/dashboard" className="w-full">
            <button type="button" className="w-full py-2 px-4 bg-gray-200 hover:bg-gray-300 text-gray-800 font-semibold rounded-lg transition-colors text-sm">
              Bypass Login
            </button>
          </Link>
        </div>
      </div>
    </div>
  );
}
