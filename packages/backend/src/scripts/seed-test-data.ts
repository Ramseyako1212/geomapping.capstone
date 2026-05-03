import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY!;
const supabase = createClient(supabaseUrl, supabaseKey);

async function seedTestData() {
  console.log('🌱 Seeding test carwash data for Negros region...\n');

  try {
    // Test locations in Negros (Bacolod, Silay, Himamaylan area)
    const testShops = [
      {
        shop_name: 'Bacolod Prime Carwash',
        shop_address: 'HK Subdivision, North Drive, Bacolod',
        latitude: 10.3957,
        longitude: 123.0054,
        contact_number: '+63 34 704 1234',
        queue_capacity: 15,
        shop_photo_url: 'https://images.unsplash.com/photo-1612318151449-ee7e4946ec46?w=400'
      },
      {
        shop_name: 'Silay Express Wash',
        shop_address: 'Rizal Street, Silay City',
        latitude: 10.5568,
        longitude: 123.4320,
        contact_number: '+63 34 495 5678',
        queue_capacity: 12,
        shop_photo_url: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=400'
      },
      {
        shop_name: 'Himamaylan Auto Care',
        shop_address: 'Bonifacio Street, Himamaylan',
        latitude: 10.2356,
        longitude: 123.1902,
        contact_number: '+63 34 729 9012',
        queue_capacity: 10,
        shop_photo_url: 'https://images.unsplash.com/photo-1626537408941-5f00a49f4b8f?w=400'
      },
      {
        shop_name: 'MO Carwash & Detailing',
        shop_address: 'Lacson Avenue, Bacolod',
        latitude: 10.4001,
        longitude: 123.0120,
        contact_number: '+63 34 701 3456',
        queue_capacity: 20,
        shop_photo_url: 'https://images.unsplash.com/photo-1559027615-cditz4f4dfd0?w=400'
      },
      {
        shop_name: 'Speedway Auto Spa',
        shop_address: 'Bago Bantay, Bacolod',
        latitude: 10.4150,
        longitude: 123.0050,
        contact_number: '+63 34 702 7890',
        queue_capacity: 18,
        shop_photo_url: 'https://images.unsplash.com/photo-1552821554-5fefe8c9ef14?w=400'
      },
    ];

    // Step 1: Create test owner users
    console.log('📝 Creating test owner accounts...');
    const ownerEmails = ['owner1@test.com', 'owner2@test.com', 'owner3@test.com', 'owner4@test.com', 'owner5@test.com'];
    const ownerIds: string[] = [];

    for (const email of ownerEmails) {
      // Check if user exists
      const { data: existingUser, error: checkError } = await supabase
        .from('users')
        .select('user_id')
        .eq('email', email)
        .single();

      if (existingUser) {
        ownerIds.push(existingUser.user_id);
        console.log(`  ✓ Owner ${email} already exists`);
      } else if (checkError && checkError.code !== 'PGRST116') {
        // PGRST116 = no rows returned, which is expected for new users
        console.error(`  ❌ Error checking user ${email}:`, checkError.message);
        continue;
      } else {
        // Create new user with password hash
        const hashedPassword = await bcrypt.hash('TestPassword123', 10);

        const { data: newUser, error: userError } = await supabase
          .from('users')
          .insert({
            email: email,
            role: 'owner',
            is_email_verified: true,
            password_hash: hashedPassword,
            created_at: new Date().toISOString(),
          } as any)
          .select('user_id')
          .single();

        if (userError) {
          console.error(`  ❌ Failed to create user ${email}:`, userError.message);
          continue;
        }

        // Create owner profile and get the owner_id
        const { data: ownerProfile, error: profileError } = await supabase
          .from('owner_profile')
          .insert({
            user_id: newUser.user_id,
            full_name: `Test Owner ${ownerEmails.indexOf(email) + 1}`,
            contact_number: `+63 900 ${String(1000000 + ownerEmails.indexOf(email)).slice(-7)}`,
            date_registered: new Date().toISOString(),
          } as any)
          .select('owner_id')
          .single();

        if (profileError) {
          console.error(`  ❌ Failed to create profile for ${email}:`, profileError.message);
          continue;
        }

        ownerIds.push(ownerProfile.owner_id);
        console.log(`  ✓ Created owner ${email} with password`);
      }
    }

    // Step 2: Create pending shop registrations and approve them
    console.log('\n🏪 Creating and approving test shops...');
    let shopIndex = 0;

    for (const shop of testShops) {
      if (shopIndex >= ownerIds.length) break;
      const ownerId = ownerIds[shopIndex];

      // Create pending registration
      const { data: pending, error: pendingError } = await supabase
        .from('pending_shop_registrations')
        .insert({
          owner_id: ownerId,
          shop_name: shop.shop_name,
          shop_address: shop.shop_address,
          latitude: shop.latitude,
          longitude: shop.longitude,
          contact_number: shop.contact_number,
          status: 'approved', // Skip approval step for test
          submitted_at: new Date().toISOString(),
          reviewed_at: new Date().toISOString(),
          reviewed_by_admin_id: 'admin-test-id',
        })
        .select('shop_registration_id')
        .single();

      if (pendingError) {
        console.error(`  ❌ Failed to create pending registration for ${shop.shop_name}:`, pendingError.message);
        shopIndex++;
        continue;
      }

      // Create approved business record
      const { data: business, error: businessError } = await supabase
        .from('approved_business_records')
        .insert({
          owner_id: ownerId,
          registration_id: pending.shop_registration_id,
          approval_date: new Date().toISOString(),
          approved_by_admin_id: 'admin-test-id',
        })
        .select('business_id')
        .single();

      if (businessError) {
        console.error(`  ❌ Failed to create business record for ${shop.shop_name}:`, businessError.message);
        shopIndex++;
        continue;
      }

      // Create shop profile
      const { data: shopProfile, error: shopError } = await supabase
        .from('shop_profiles')
        .insert({
          business_id: business.business_id,
          shop_name: shop.shop_name,
          shop_address: shop.shop_address,
          latitude: shop.latitude,
          longitude: shop.longitude,
          contact_number: shop.contact_number,
          queue_capacity: shop.queue_capacity,
          shop_photo_url: shop.shop_photo_url,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .select('shop_id')
        .single();

      if (shopError) {
        console.error(`  ❌ Failed to create shop profile for ${shop.shop_name}:`, shopError.message);
      } else {
        console.log(`  ✓ Created approved shop: ${shop.shop_name}`);

        // Add some test feedback for ratings
        await supabase
          .from('feedbacks')
          .insert([
            {
              shop_id: shopProfile.shop_id,
              customer_id: 'test-customer-1',
              emoji_rating: '😊',
              comment: 'Great service!',
              created_at: new Date().toISOString(),
            },
            {
              shop_id: shopProfile.shop_id,
              customer_id: 'test-customer-2',
              emoji_rating: '😊',
              comment: 'Quick and efficient',
              created_at: new Date().toISOString(),
            },
            {
              shop_id: shopProfile.shop_id,
              customer_id: 'test-customer-3',
              emoji_rating: '😍',
              comment: 'Excellent quality!',
              created_at: new Date().toISOString(),
            },
          ]);
      }

      shopIndex++;
    }

    console.log('\n✅ Test data seeding complete!');
    console.log(`📊 Created ${ownerIds.length} owner accounts`);
    console.log(`🏪 Created ${Math.min(shopIndex, testShops.length)} carwash shops`);
    console.log('\n📍 Test shops are now visible on the mobile app map!');

  } catch (error) {
    console.error('❌ Fatal error during seeding:', error);
    process.exit(1);
  }
}

seedTestData();
