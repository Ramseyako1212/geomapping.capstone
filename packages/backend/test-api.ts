import http from 'http';
import https from 'https';

async function testApi(url: string) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    
    client.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          resolve({ status: res.statusCode, data: json });
        } catch (e) {
          resolve({ status: res.statusCode, data: data });
        }
      });
    }).on('error', reject);
  });
}

async function test() {
  console.log('Testing backend API endpoints...\n');

  const basePath = 'http://localhost:3001/api';

  try {
    console.log('1️⃣  Testing /maps/shops...');
    const shopsResult = await testApi(`${basePath}/maps/shops`) as any;
    console.log(`   Status: ${shopsResult.status}`);
    console.log(`   Markers: ${shopsResult.data?.markers?.length || 0}`);
    if (shopsResult.data?.markers && shopsResult.data.markers.length > 0) {
      console.log(`   First marker: ${shopsResult.data.markers[0].shop_name}`);
    }

    console.log('\n2️⃣  Testing /maps/layers...');
    const layersResult = await testApi(`${basePath}/maps/layers`) as any;
    console.log(`   Status: ${layersResult.status}`);
    console.log(`   Markers: ${layersResult.data?.markers?.length || 0}`);

  } catch (error) {
    console.error('❌ Connection Error:', error instanceof Error ? error.message : error);
    console.log('\n⚠️  Is the backend running? Make sure to run:');
    console.log('   cd packages/backend && npm run dev');
  }
}

test();
