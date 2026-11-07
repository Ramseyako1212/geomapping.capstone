const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: 'packages/backend/.env' });

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

const diverseServices = [
  // 1. DON'S JDM AUTOSPA (e9f86559-3dae-4b66-bac1-f9aa26a18c08)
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
  {
    shop_id: 'e9f86559-3dae-4b66-bac1-f9aa26a18c08',
    service_name: 'Sedan JDM Gloss Foam & Wax',
    service_description: 'Sedan only: pH-neutral snow foam wash, two-bucket hand wash, microfiber drying, and Carnauba car wax finish.',
    price: 250,
    estimated_duration_minutes: 30,
    is_active: true,
    reward_points: 10,
  },
  {
    shop_id: 'e9f86559-3dae-4b66-bac1-f9aa26a18c08',
    service_name: 'Hatchback City Compact Express Wash',
    service_description: 'Hatchback and compact cars: Fast exterior pressure wash, rim cleaning, and streak-free window wipe.',
    price: 160,
    estimated_duration_minutes: 20,
    is_active: true,
    reward_points: 6,
  },

  // 2. AUTO CENTRIC (e0c682ec-c123-490e-804e-c75319f27600)
  {
    shop_id: 'e0c682ec-c123-490e-804e-c75319f27600',
    service_name: 'SUV Executive 3-Row Interior Deep Clean',
    service_description: 'SUV only: 3-row deep vacuuming, leather seat conditioner, trunk sanitization, and antibacterial fogging.',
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
  {
    shop_id: 'e0c682ec-c123-490e-804e-c75319f27600',
    service_name: 'Van 12-15 Seater Complete Interior Steam & Disinfection',
    service_description: 'Van only: Heavy-duty multi-row vacuum, high-temperature steam extraction for all 12-15 passenger seats, aircon vent deodorizer.',
    price: 850,
    estimated_duration_minutes: 60,
    is_active: true,
    reward_points: 35,
  },
  {
    shop_id: 'e0c682ec-c123-490e-804e-c75319f27600',
    service_name: 'Pickup 4x4 Underchassis Mud Blast & Degrease',
    service_description: 'Pickup truck only: Ramp lift underwash, suspension mud blast, bed liner debris pressure flush, and tire silicone dressing.',
    price: 420,
    estimated_duration_minutes: 40,
    is_active: true,
    reward_points: 18,
  },

  // 3. AUTO DOCS (be996fb5-63de-4374-b610-c45c2596bf92)
  {
    shop_id: 'be996fb5-63de-4374-b610-c45c2596bf92',
    service_name: 'SUV All-Terrain Underwash & Rust Shield',
    service_description: 'SUV and 4x4 only: Ramp underwash, rust inhibitor spray, mud flap cleaning, and engine bay wash.',
    price: 450,
    estimated_duration_minutes: 40,
    is_active: true,
    reward_points: 20,
  },
  {
    shop_id: 'be996fb5-63de-4374-b610-c45c2596bf92',
    service_name: 'Pickup Truck Heavy Bed Rinse & High-Pressure Wash',
    service_description: 'Pickup only: High-pressure truck cargo bed rinse, tailgate hinge wash, exterior foam soak, and all-terrain tire dressing.',
    price: 380,
    estimated_duration_minutes: 35,
    is_active: true,
    reward_points: 16,
  },
  {
    shop_id: 'be996fb5-63de-4374-b610-c45c2596bf92',
    service_name: 'Sedan Precision Engine Bay Steam Clean',
    service_description: 'Sedan only: Low-moisture electrical-safe engine steam cleaning, grease removal, and plastic trim dressing.',
    price: 320,
    estimated_duration_minutes: 30,
    is_active: true,
    reward_points: 12,
  },

  // 4. EZE CARWASH AND DETAILING SERVICES (63c0e0c5-39ab-41d8-a290-2aade2c09992)
  {
    shop_id: '63c0e0c5-39ab-41d8-a290-2aade2c09992',
    service_name: 'SUV Ceramic Foam & Rain Repel',
    service_description: 'SUV only: High foam shampoo with infused SiO2 ceramic sealant and water-repellent glass treatment.',
    price: 500,
    estimated_duration_minutes: 45,
    is_active: true,
    reward_points: 22,
  },
  {
    shop_id: '63c0e0c5-39ab-41d8-a290-2aade2c09992',
    service_name: 'Sedan Mirror Finish Detailing & Polish',
    service_description: 'Sedan only: One-step machine polish to eliminate swirl marks, followed by synthetic ceramic glaze protection.',
    price: 750,
    estimated_duration_minutes: 60,
    is_active: true,
    reward_points: 30,
  },
  {
    shop_id: '63c0e0c5-39ab-41d8-a290-2aade2c09992',
    service_name: 'Van Family Road-Trip Deep Wash & Vacuum',
    service_description: 'Van only: Complete interior vacuum, crumb extraction from folding seats, exterior wash, and odor neutralizer.',
    price: 600,
    estimated_duration_minutes: 50,
    is_active: true,
    reward_points: 24,
  },

  // 5. SPEEDSHOCK CARWASH & CAFE (9607754f-23ea-45c6-bcba-e91be67aeb35)
  {
    shop_id: '9607754f-23ea-45c6-bcba-e91be67aeb35',
    service_name: 'SUV Speed Wash & Tire Armor',
    service_description: 'SUV only: Double-gun exterior wash, wheel well degreasing, and premium silicone tire armor.',
    price: 320,
    estimated_duration_minutes: 30,
    is_active: true,
    reward_points: 12,
  },
  {
    shop_id: '9607754f-23ea-45c6-bcba-e91be67aeb35',
    service_name: 'Sedan Express Foam & Quick Dry',
    service_description: 'Sedan only: 20-minute rapid turnaround foam wash and forced air drying while you relax at the cafe.',
    price: 190,
    estimated_duration_minutes: 20,
    is_active: true,
    reward_points: 8,
  },
  {
    shop_id: '9607754f-23ea-45c6-bcba-e91be67aeb35',
    service_name: 'Motorcycle Big Bike Foam Wash & Exhaust Polish',
    service_description: 'Motorcycle only: Premium foam shampoo, chain de-grime, spoke polishing, and chrome exhaust pipe shine.',
    price: 220,
    estimated_duration_minutes: 25,
    is_active: true,
    reward_points: 10,
  },

  // 6. JAMSE CARWASH (a4f341a0-f7f2-4ddb-9f43-61f9ee806842)
  {
    shop_id: 'a4f341a0-f7f2-4ddb-9f43-61f9ee806842',
    service_name: 'SUV Chassis Wash & Degrease',
    service_description: 'Heavy SUV chassis pressure wash and degreaser spray.',
    price: 300,
    estimated_duration_minutes: 35,
    is_active: true,
    reward_points: 14,
  },
  {
    shop_id: 'a4f341a0-f7f2-4ddb-9f43-61f9ee806842',
    service_name: 'Pickup Bedliner Deep Scrub & Armor Shine',
    service_description: 'Pickup only: High-pressure chemical scrub of bedliner, cargo hooks de-rusting, and wheel treatment.',
    price: 360,
    estimated_duration_minutes: 35,
    is_active: true,
    reward_points: 15,
  },

  // 7. RVS MOTORSHOP AND CARWASH (8310959b-0cdd-4c47-b368-3bad5d6054d0)
  {
    shop_id: '8310959b-0cdd-4c47-b368-3bad5d6054d0',
    service_name: 'Motorcycle Deep Degrease & Ceramic Wax',
    service_description: 'Motorcycle only: Complete fairing removal rinse, engine block degrease, chain lube, and spray ceramic wax.',
    price: 280,
    estimated_duration_minutes: 30,
    is_active: true,
    reward_points: 12,
  },
  {
    shop_id: '8310959b-0cdd-4c47-b368-3bad5d6054d0',
    service_name: 'Scooter & Underbone Express Shampoo',
    service_description: 'Motorcycle and scooter: 15-minute quick foam wash, seat wipe down, and air blow dry.',
    price: 100,
    estimated_duration_minutes: 15,
    is_active: true,
    reward_points: 5,
  },

  // 8. BIGBOIZ AUTOSPA CARWASH (19f70468-4cd3-4828-bde1-f047466d05d1)
  {
    shop_id: '19f70468-4cd3-4828-bde1-f047466d05d1',
    service_name: 'SUV Big Boy Master Wash & Undercoat',
    service_description: 'Large SUV only: Complete underbody ramp wash, mud arch detailing, triple-foam shampoo, and UV interior wipe down.',
    price: 480,
    estimated_duration_minutes: 45,
    is_active: true,
    reward_points: 20,
  },
  {
    shop_id: '19f70468-4cd3-4828-bde1-f047466d05d1',
    service_name: 'Pickup Heavy Hauler Exterior & Bed Wash',
    service_description: 'Pickup only: Pressure wash cargo bed, mud flaps, wheels, and dual-action hand wash.',
    price: 390,
    estimated_duration_minutes: 35,
    is_active: true,
    reward_points: 16,
  },
  {
    shop_id: '19f70468-4cd3-4828-bde1-f047466d05d1',
    service_name: 'Sedan Executive Interior Sanitization & Ozone',
    service_description: 'Sedan only: Antibacterial ozone air purification, leather moisturization, and dashboard UV protectant.',
    price: 450,
    estimated_duration_minutes: 35,
    is_active: true,
    reward_points: 18,
  },
];

async function seed() {
  console.log('Seeding diverse car type services into database...');
  let inserted = 0;
  let updated = 0;

  for (const s of diverseServices) {
    const { data: existing } = await supabase
      .from('services')
      .select('service_id')
      .eq('shop_id', s.shop_id)
      .eq('service_name', s.service_name)
      .maybeSingle();

    if (existing) {
      await supabase.from('services').update(s).eq('service_id', existing.service_id);
      updated++;
    } else {
      const { data, error } = await supabase.from('services').insert(s).select();
      if (error) {
        console.error(`Failed to insert "${s.service_name}":`, error.message);
      } else {
        inserted++;
      }
    }
  }

  console.log(`Seeding complete! Inserted: ${inserted}, Updated: ${updated}, Total: ${diverseServices.length}`);
}

seed().catch(console.error);
