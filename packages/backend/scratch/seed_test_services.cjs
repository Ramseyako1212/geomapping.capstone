const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: 'packages/backend/.env' });

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

const newServices = [
  // 1. DON'S JDM AUTOSPA
  {
    shop_id: 'e9f86559-3dae-4b66-bac1-f9aa26a18c08',
    service_name: 'SUV Heavy-Duty Mud Wash',
    service_description: 'Designed exclusively for SUVs: High pressure underbody blast, wheel arch mud removal, snow foam shampoo, and hydrophobic spray wax.',
    price: 350,
    estimated_duration_minutes: 45,
    is_active: true,
    reward_points: 15,
  },
  {
    shop_id: 'e9f86559-3dae-4b66-bac1-f9aa26a18c08',
    service_name: 'Motorcycle Quick Rinse & Chain Lube',
    service_description: 'Motorcycle only: Gentle foam wash, compressed air dry, wheel spoke cleaning, and chain lubrication.',
    price: 120,
    estimated_duration_minutes: 20,
    is_active: true,
    reward_points: 5,
  },
  // 2. AUTO CENTRIC
  {
    shop_id: 'e0c682ec-c123-490e-804e-c75319f27600',
    service_name: 'SUV Executive 3-Row Interior Deep Clean',
    service_description: 'SUV & Van only: 3-row deep vacuuming, leather seat conditioner, trunk sanitization, and antibacterial fogging.',
    price: 650,
    estimated_duration_minutes: 50,
    is_active: true,
    reward_points: 25,
  },
  {
    shop_id: 'e0c682ec-c123-490e-804e-c75319f27600',
    service_name: 'Sedan Daily Commute Express',
    service_description: 'Sedan only: Fast exterior wash, windshield de-grease, floor mat quick wash, and tire shine.',
    price: 180,
    estimated_duration_minutes: 25,
    is_active: true,
    reward_points: 8,
  },
  // 3. AUTO DOCS
  {
    shop_id: 'be996fb5-63de-4374-b610-c45c2596bf92',
    service_name: 'SUV All-Terrain Underwash & Rust Shield',
    service_description: 'SUV and 4x4 only: Ramp underwash, rust inhibitor spray, mud flap cleaning, and engine bay wash.',
    price: 450,
    estimated_duration_minutes: 40,
    is_active: true,
    reward_points: 20,
  },
  // 4. EZE CARWASH AND DETAILING SERVICES
  {
    shop_id: '63c0e0c5-39ab-41d8-a290-2aade2c09992',
    service_name: 'SUV Ceramic Foam & Rain Repel',
    service_description: 'SUV only: High foam shampoo with infused SiO2 ceramic sealant and water-repellent glass treatment.',
    price: 500,
    estimated_duration_minutes: 45,
    is_active: true,
    reward_points: 22,
  },
  // 5. SPEEDSHOCK CARWASH & CAFE
  {
    shop_id: '9607754f-23ea-45c6-bcba-e91be67aeb35',
    service_name: 'SUV Speed Wash & Tire Armor',
    service_description: 'SUV only: Double-gun exterior wash, wheel well degreasing, and premium silicone tire armor.',
    price: 320,
    estimated_duration_minutes: 30,
    is_active: true,
    reward_points: 12,
  },
  // 6. JAMSE CARWASH
  {
    shop_id: 'a4f341a0-f7f2-4ddb-9f43-61f9ee806842',
    service_name: 'SUV Chassis Wash & Degrease',
    service_description: 'Heavy SUV chassis pressure wash and degreaser spray.',
    price: 300,
    estimated_duration_minutes: 35,
    is_active: true,
    reward_points: 14,
  },
];

async function seed() {
  console.log('Seeding test services into database...');
  for (const s of newServices) {
    // Check if already exists to prevent duplicate insertion
    const { data: existing } = await supabase
      .from('services')
      .select('service_id')
      .eq('shop_id', s.shop_id)
      .eq('service_name', s.service_name)
      .maybeSingle();

    if (existing) {
      console.log(`Service "${s.service_name}" already exists, updating...`);
      await supabase.from('services').update(s).eq('service_id', existing.service_id);
    } else {
      const { data, error } = await supabase.from('services').insert(s).select();
      if (error) {
        console.error(`Failed to insert "${s.service_name}":`, error.message);
      } else {
        console.log(`Inserted service "${s.service_name}" with ID: ${data[0].service_id}`);
      }
    }
  }
  console.log('Seeding complete!');
}

seed();
