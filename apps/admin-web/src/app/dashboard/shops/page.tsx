export default function ShopsPage() {
  return (
    <div className="dashboard-page">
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
            <tr>
              <td colSpan={5} className="px-6 py-12 text-center text-gray-400 italic">
                No pending shop registrations found.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
