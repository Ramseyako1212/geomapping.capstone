
const { createClient } = require('@supabase/supabase-js');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
const http = require('http');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

function checkStatus() {
  return new Promise((resolve, reject) => {
    http.get('http://localhost:3001/api/auth/status', (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        resolve({ status: res.statusCode, data: JSON.parse(data) });
      });
    }).on('error', reject);
  });
}

async function testToggle() {
  console.log('🧪 Starting Maintenance Mode Toggle Test...');

  try {
    // 1. Set to ON
    console.log('\nStep 1: Turning maintenance ON in DB...');
    await supabase
      .from('system_settings')
      .upsert({ 
        key: 'maintenance_mode', 
        value: { enabled: true, message: 'Test Maintenance ON' } 
      }, { onConflict: 'key' });

    console.log('Waiting 1.5s for cache TTL...');
    await new Promise(resolve => setTimeout(resolve, 1500));

    console.log('Checking API status (expecting 503)...');
    const onRes = await checkStatus();
    if (onRes.status === 503 && onRes.data.maintenance === true) {
      console.log('✅ SUCCESS: Received 503 with:', JSON.stringify(onRes.data));
    } else {
      console.log('❌ Error: Expected 503/maintenance=true but got:', onRes.status, JSON.stringify(onRes.data));
    }

    // 2. Set to OFF
    console.log('\nStep 2: Turning maintenance OFF in DB...');
    await supabase
      .from('system_settings')
      .upsert({ 
        key: 'maintenance_mode', 
        value: { enabled: false, message: 'Test Maintenance OFF' } 
      }, { onConflict: 'key' });

    console.log('Waiting 1.5s for cache TTL...');
    await new Promise(resolve => setTimeout(resolve, 1500));

    console.log('Checking API status (expecting 200)...');
    const offRes = await checkStatus();
    if (offRes.status === 200 && offRes.data.maintenance === false) {
      console.log('✅ SUCCESS: Received 200 with:', JSON.stringify(offRes.data));
    } else {
      console.log('❌ Error: Expected 200/maintenance=false but got:', offRes.status, JSON.stringify(offRes.data));
    }

    console.log('\n🧪 Test Completed.');
  } catch (err) {
    console.error('❌ Test failed with error:', err);
  }
}

testToggle();
