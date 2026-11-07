const http = require('http');

function getShops() {
  return new Promise((resolve, reject) => {
    http.get('http://localhost:3001/api/maps/shops', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

async function run() {
  const data = await getShops();
  const shops = data.markers || [];
  console.log('Total live shops fetched from API:', shops.length);

  const vehicleTypes = ['SUV', 'Sedan', 'Pickup', 'Van', 'Motorcycle', 'Hatchback'];
  for (const vt of vehicleTypes) {
    const matching = shops.filter(s =>
      (s.catered_vehicles && s.catered_vehicles.some(cv => cv.toLowerCase().includes(vt.toLowerCase()))) ||
      (s.service_names && s.service_names.some(sn => sn.toLowerCase().includes(vt.toLowerCase())))
    );
    console.log(`\n=== Vehicle Type: "${vt}" ===`);
    console.log(`Matching shops count: ${matching.length}`);
    for (const shop of matching) {
      const relevantServices = (shop.service_names || []).filter(sn => sn.toLowerCase().includes(vt.toLowerCase()));
      if (relevantServices.length > 0) {
        console.log(`  * ${shop.shop_name} -> ${relevantServices.join(' | ')}`);
      }
    }
  }
}

run().catch(console.error);
