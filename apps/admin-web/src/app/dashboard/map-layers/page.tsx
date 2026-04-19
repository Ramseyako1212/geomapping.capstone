export default function MapLayersPage() {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-bold text-gray-900">Map Layers Registration</h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        
        {/* Register Pee Station */}
        <div className="bg-white shadow-sm border border-gray-100 rounded-xl p-6">
          <h2 className="text-xl font-bold text-green-700 mb-4">Register Public Pee Station</h2>
          <form className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-gray-700">Location Name</label>
              <input type="text" placeholder="e.g., Gas Station Restroom" className="border px-3 py-2 rounded-lg outline-none focus:ring-2 focus:border-blue-500 transition"/>
            </div>
            
            <div className="flex gap-4">
              <div className="flex flex-col gap-1 flex-1">
                <label className="text-sm font-medium text-gray-700">Latitude</label>
                <input type="text" placeholder="14.5995" className="border px-3 py-2 rounded-lg outline-none focus:ring-2 focus:border-blue-500 transition"/>
              </div>
              <div className="flex flex-col gap-1 flex-1">
                <label className="text-sm font-medium text-gray-700">Longitude</label>
                <input type="text" placeholder="120.9842" className="border px-3 py-2 rounded-lg outline-none focus:ring-2 focus:border-blue-500 transition"/>
              </div>
            </div>

            <button type="button" className="bg-green-600 hover:bg-green-700 text-white font-medium py-2 rounded-lg mt-2">
              Save Pee Station
            </button>
          </form>
        </div>

        {/* Register Pisonet */}
        <div className="bg-white shadow-sm border border-gray-100 rounded-xl p-6">
          <h2 className="text-xl font-bold text-blue-700 mb-4">Register Pisonet / Self-Service Wash</h2>
          <form className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-gray-700">Business Name</label>
              <input type="text" placeholder="e.g., Coinslot Carwash Hub" className="border px-3 py-2 rounded-lg outline-none focus:ring-2 focus:border-blue-500 transition"/>
            </div>
            
            <div className="flex gap-4">
              <div className="flex flex-col gap-1 flex-1">
                <label className="text-sm font-medium text-gray-700">Latitude</label>
                <input type="text" placeholder="14.5995" className="border px-3 py-2 rounded-lg outline-none focus:ring-2 focus:border-blue-500 transition"/>
              </div>
              <div className="flex flex-col gap-1 flex-1">
                <label className="text-sm font-medium text-gray-700">Longitude</label>
                <input type="text" placeholder="120.9842" className="border px-3 py-2 rounded-lg outline-none focus:ring-2 focus:border-blue-500 transition"/>
              </div>
            </div>

            <button type="button" className="bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 rounded-lg mt-2">
              Save Self-Service Location
            </button>
          </form>
        </div>
      </div>

    </div>
  );
}
