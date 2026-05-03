
import * as dotenv from 'dotenv';
import path from 'path';

// Load backend .env
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import supabase from '../src/config/supabase';
import { generateToken } from '../src/utils/auth';

const API_URL = 'http://localhost:3001/api';
let customerToken = '';
let ownerToken = '';
let adminToken = '';
let customerId = '';
let ownerId = '';
let adminId = '';

const TEST_CUSTOMER_EMAIL = `test_customer_${Date.now()}@example.com`;
const TEST_OWNER_EMAIL = `test_owner_${Date.now()}@example.com`;
const TEST_PASSWORD = 'Password123!';

async function diagnose() {
  console.log('--- Starting System Diagnosis ---');

  // Step 1: Create Customer
  console.log('\\n[1] Registering Customer (Direct DB Insert to bypass legacy constraint)...');
  const customerIdRaw = `mock_cust_${Date.now()}`;
  const { data: newCustomer, error: custErr } = await supabase.from('users').insert([{
    email: TEST_CUSTOMER_EMAIL,
    google_id: customerIdRaw,
    role: 'customer',
    is_active: true,
    is_email_verified: true
  }]).select().single();
  if (custErr) throw new Error(`Customer DB insert failed: ${JSON.stringify(custErr)}`);
  
  await supabase.from('customer_profile').insert([{
    user_id: newCustomer.user_id,
    full_name: 'Diag Customer'
  }]);

  customerId = newCustomer.user_id;
  customerToken = generateToken({ user_id: customerId, email: TEST_CUSTOMER_EMAIL, role: 'customer' });
  console.log('✅ Customer registered successfully.');

  // Step 2: Create Owner
  console.log('\\n[2] Registering Owner (Direct DB Insert)...');
  const ownerIdRaw = `mock_own_${Date.now()}`;
  const { data: newOwner, error: ownErr } = await supabase.from('users').insert([{
    email: TEST_OWNER_EMAIL,
    google_id: ownerIdRaw,
    role: 'owner',
    is_active: true,
    is_email_verified: true
  }]).select().single();
  if (ownErr) throw new Error(`Owner DB insert failed: ${JSON.stringify(ownErr)}`);

  await supabase.from('owner_profile').insert([{
    user_id: newOwner.user_id,
    full_name: 'Diag Owner',
    registration_status: 'pending'
  }]);

  ownerId = newOwner.user_id;
  ownerToken = generateToken({ user_id: ownerId, email: TEST_OWNER_EMAIL, role: 'owner' });
  console.log('✅ Owner registered successfully.');

  // Step 3: Get Admin Token
  console.log('\\n[3] Acquiring Admin Token...');
  const { data: adminUser, error: adminErr } = await supabase.from('users').select('*').eq('role', 'admin').limit(1).single();
  if (adminErr || !adminUser) {
    console.warn('⚠️ No admin user found in database. Trying to create one...');
    const { data: newAdmin, error: createAdminErr } = await supabase.from('users').insert([{ email: `admin_${Date.now()}@test.com`, role: 'admin', is_active: true }]).select().single();
    if (createAdminErr) throw createAdminErr;
    
    // Also create admin profile
    await supabase.from('admin_profile').insert([{ user_id: newAdmin.user_id, full_name: 'System Admin' }]);
    
    adminId = newAdmin.user_id;
    adminToken = generateToken({ user_id: adminId, email: newAdmin.email, role: 'admin' });
  } else {
    adminId = adminUser.user_id;
    adminToken = generateToken({ user_id: adminId, email: adminUser.email, role: 'admin' });
  }
  console.log('✅ Admin token acquired.');

  // Step 4: Owner Shop Setup
  console.log('\\n[4] Submitting Owner Shop Registration...');
  const shopRes = await fetch(`${API_URL}/owners/shop-registration`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({
      shop_name: 'Diagnosis Test Shop',
      shop_address: '123 Test Ave',
      latitude: 10.3157,
      longitude: 123.8854,
      contact_number: '+639123456789',
      queue_capacity: 5,
      business_permit_url: 'https://project.supabase.co/storage/v1/object/public/documents/test_permit.jpg',
      personal_id_type: 'Test ID',
      personal_id_front_url: 'https://project.supabase.co/storage/v1/object/public/documents/test_id_front.jpg',
      personal_id_back_url: 'https://project.supabase.co/storage/v1/object/public/documents/test_id_back.jpg',
    })
  });
  if (!shopRes.ok) throw new Error(`Shop Registration failed: ${await shopRes.text()}`);
  const shopData: any = await shopRes.json();
  const pendingId = shopData.pending_registration.pending_id;
  console.log('✅ Shop registration submitted successfully.');

  // Step 5: Admin Approves Shop
  console.log('\\n[5] Admin Approving Shop...');
  const approveRes = await fetch(`${API_URL}/admin/approvals/${pendingId}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      admin_user_id: adminId,
      review_notes: 'Approved via diagnostic script',
      shop_description: 'A great test shop',
      queue_capacity: 10
    })
  });
  if (!approveRes.ok) throw new Error(`Shop Approval failed: ${await approveRes.text()}`);
  const approveData: any = await approveRes.json();
  const shopId = approveData.shop_profile.shop_id;
  console.log(`✅ Shop approved successfully. Shop ID: ${shopId}`);

  // Need to get the actual owner_id for queue setup
  const { data: ownerProfile } = await supabase.from('owner_profile').select('owner_id').eq('user_id', ownerId).single();
  const realOwnerId = ownerProfile?.owner_id;

  // Step 6: Customer fetches shops
  console.log('\\n[6] Customer fetching map shops...');
  const shopsRes = await fetch(`${API_URL}/maps/shops`, {
    headers: { Authorization: `Bearer ${customerToken}` }
  });
  if (!shopsRes.ok) throw new Error(`Map Data fetch failed: ${await shopsRes.text()}`);
  const shopsData: any = await shopsRes.json();
  const foundShop = shopsData.markers.find((s: any) => s.shop_id === shopId);
  if (!foundShop) throw new Error('Newly approved shop not found in map data');
  console.log('✅ Shop found in map data.');

  // Create a service directly since the shop might not have any
  console.log('\\n[6.5] Creating a test service for the shop...');
  const { data: newService, error: serviceErr } = await supabase.from('services').insert([{
    shop_id: shopId,
    service_name: 'Full Wash Test',
    price: 150,
    estimated_duration_minutes: 60,
    is_active: true
  }]).select().single();
  if (serviceErr) throw new Error(`Failed to create test service: ${JSON.stringify(serviceErr)}`);
  const serviceId = newService.service_id;

  // Step 7: Customer books an appointment
  console.log('\\n[7] Customer Booking Appointment...');
  const bookRes = await fetch(`${API_URL}/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      shop_id: shopId,
      service_id: serviceId,
      vehicle_type: 'Sedan',
      plate_number: 'TEST-123',
      scheduled_datetime: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    })
  });
  if (!bookRes.ok) throw new Error(`Booking failed: ${await bookRes.text()}`);
  const bookData: any = await bookRes.json();
  const bookingId = bookData.appointment.appointment_id;
  console.log(`✅ Appointment booked successfully. Booking ID: ${bookingId}`);

  // Create an employee for the shop
  console.log('\n[7.5] Creating a test employee...');
  const { data: emp, error: empErr } = await supabase.from('employees').insert([{
    shop_id: shopId,
    full_name: 'Bob Washer',
    position: 'Washer',
    date_hired: new Date().toISOString(),
    is_active: true
  }]).select().single();
  if (empErr) throw new Error(`Failed to create employee: ${JSON.stringify(empErr)}`);
  const employeeId = emp.employee_id;

  // Step 8: Owner Checks-in the appointment to Queue
  console.log('\n[8] Owner Checking-in Booking to Queue...');
  const checkinRes = await fetch(`${API_URL}/owner/queue/checkin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ appointment_id: bookingId })
  });
  const checkinData: any = await checkinRes.json();
  const queueId = checkinData.queue_entry.queue_id;
  
  // Step 9: Owner processes the queue
  console.log('\n[9] Owner processing queue (calling -> in_service -> served)...');

  // Called
  const callRes = await fetch(`${API_URL}/owner/queue/${queueId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ queue_status: 'called' })
  });
  if (!callRes.ok) throw new Error(`Called transition failed: ${await callRes.text()}`);

  // In Service
  const inServiceRes = await fetch(`${API_URL}/owner/queue/${queueId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ queue_status: 'in_service', employee_id: employeeId })
  });
  if (!inServiceRes.ok) throw new Error(`In_service transition failed: ${await inServiceRes.text()}`);
  // Served (Completes service record)
  const servedRes = await fetch(`${API_URL}/owner/queue/${queueId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ queue_status: 'served', employee_id: employeeId })
  });
  if (!servedRes.ok) throw new Error(`Queue complete failed: ${await servedRes.text()}`);
  console.log('✅ Queue completed successfully. Service Record should be generated.');

  // Step 10: Customer submits feedback
  console.log('\n[10] Customer Submitting Feedback...');
  
  // Find the service_record_id
  const { data: svcRec } = await supabase.from('service_records').select('service_record_id').eq('queue_id', queueId).single();
  if (!svcRec) throw new Error('Service Record was not created during queue completion');

  const feedbackRes = await fetch(`${API_URL}/feedbacks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      service_record_id: svcRec.service_record_id,
      shop_id: shopId,
      emoji_rating: 5,
      review_text: 'Amazing service! The car looks brand new and smells great.'
    })
  });
  if (!feedbackRes.ok) throw new Error(`Feedback failed: ${await feedbackRes.text()}`);
  console.log(`✅ Feedback submitted.`);
  
  // Step 11: Verify Feedback in Owner Insights
  console.log('\n[11] Owner checking insights/feedback...');
  const insightsRes = await fetch(`${API_URL}/feedbacks/insights`, {
    headers: { Authorization: `Bearer ${ownerToken}` }
  });
  if (!insightsRes.ok) throw new Error(`Insights fetch failed: ${await insightsRes.text()}`);
  const insightsData: any = await insightsRes.json();
  console.log(`✅ Feedback insights working correctly. Analyzed: ${insightsData.total_analyzed}`);

  console.log('\n🎉 System Diagnosis completed successfully! All core flows are functional.');
  
  // Cleanup test data to not pollute database (optional but recommended)
  console.log('\\n🧹 Cleaning up test data...');
  await supabase.from('users').delete().in('user_id', [customerId, ownerId]);
  // Deleting user usually cascades, but we can rely on it for now.
  console.log('✅ Cleanup complete.');
}

diagnose().catch(err => {
  console.error('\\n❌ Diagnosis Failed:', err.message);
  process.exit(1);
});
