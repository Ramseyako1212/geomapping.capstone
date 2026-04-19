export default function ShopsPage() {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-bold text-gray-900">Pending Shop Registrations</h1>
      </div>

      <div className="bg-white shadow-sm border border-gray-100 rounded-xl overflow-hidden">
        <table className="w-full text-sm text-left text-gray-500">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-4 font-medium text-gray-900">Shop Name</th>
              <th className="px-6 py-4 font-medium text-gray-900">Owner</th>
              <th className="px-6 py-4 font-medium text-gray-900">Location</th>
              <th className="px-6 py-4 font-medium text-gray-900">Date Submitted</th>
              <th className="px-6 py-4 font-medium text-gray-900">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b hover:bg-gray-50">
              <td className="px-6 py-4 font-medium text-gray-900">Magsaysay Premium Wash</td>
              <td className="px-6 py-4">Juan Dela Cruz</td>
              <td className="px-6 py-4">123 QC Street, Manila</td>
              <td className="px-6 py-4">April 14, 2026</td>
              <td className="px-6 py-4 flex gap-2">
                <button className="px-3 py-1 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-xs font-semibold">Approve</button>
                <button className="px-3 py-1 bg-red-100 text-red-600 rounded-md hover:bg-red-200 text-xs font-semibold">Reject</button>
              </td>
            </tr>
            <tr className="border-b hover:bg-gray-50">
              <td className="px-6 py-4 font-medium text-gray-900">Quick Clean Carwash</td>
              <td className="px-6 py-4">Maria Clara</td>
              <td className="px-6 py-4">456 EDSA, Makati</td>
              <td className="px-6 py-4">April 13, 2026</td>
              <td className="px-6 py-4 flex gap-2">
                <button className="px-3 py-1 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-xs font-semibold">Approve</button>
                <button className="px-3 py-1 bg-red-100 text-red-600 rounded-md hover:bg-red-200 text-xs font-semibold">Reject</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
