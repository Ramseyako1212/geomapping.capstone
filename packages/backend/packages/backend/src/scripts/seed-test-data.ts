import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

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

    for (let i = 0; i < ownerEmails.length; i++) {
      const email = ownerEmails[i];
      const googleId = `test-owner-${i + 1}-google-id`;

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
        console.error(`  ❌ Error checking user ${email}:`, checkError.message);
        continue;
      } else {
        // Create new user with google_id
        const { data: newUser, error: userError } = await supabase
          .from('users')
          .insert({
            email: email,
            role: 'owner',
            google_id: googleId,
            is_email_verified: true,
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
            full_name: `Test Owner ${i + 1}`,
            contact_number: `+63 900 ${String(1000000 + i).slice(-7)}`,
            date_registered: new Date().toISOString(),
          } as any)
          .select('owner_id')
          .single();

        if (profileError) {
          console.error(`  ❌ Failed to create profile for ${email}:`, profileError.message);
          continue;
        }

        ownerIds.push(ownerProfile.owner_id);
        console.log(`  ✓ Created owner ${email}`);
      }
    }

    // Step 2: Create pending shop registrations and approve them
    console.log('\n🏪 Creating and approving test shops...');
    let createdCount = 0;

    for (let shopIndex = 0; shopIndex < Math.min(testShops.length, ownerIds.length); shopIndex++) {
      const shop = testShops[shopIndex];
      const ownerId = ownerIds[shopIndex];

      try {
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
            status: 'approved',
            submission_date: new Date().toISOString(),
            review_notes: 'Auto-approved for testing',
          } as any)
          .select('pending_id')
          .single();

        if (pendingError) {
          console.error(`  ❌ Pending reg error for ${shop.shop_name}:`, pendingError.message);
          continue;
        }

        // Create approved business record
        const { data: business, error: businessError } = await supabase
          .from('approved_business_records')
          .insert({
            owner_id: ownerId,
            registration_id: pending.pending_id,
            approval_date: new Date().toISOString(),
            approved_by_admin_id: 'seed-script',
          } as any)
          .select('business_id')
          .single();

        if (businessError) {
          console.error(`  ❌ Business record error for ${shop.shop_name}:`, businessError.message);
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
          } as any)
          .select('shop_id')
          .single();

        if (shopError) {
          console.error(`  ❌ Shop profile error for ${shop.shop_name}:`, shopError.message);
          continue;
        }

        // Add test feedbacks for ratings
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
          ] as any);

        console.log(`  ✓ Created shop: ${shop.shop_name}`);
        createdCount++;
      } catch (e) {
        console.error(`  ❌ Failed to create shop ${shop.shop_name}:`, e);
      }
    }

    console.log('\n✅ Test data seeding complete!');
    console.log(`📊 Created ${ownerIds.length} owner accounts`);
    console.log(`🏪 Created ${createdCount} approved carwash shops`);
    console.log('\n📍 Shops are now visible on the mobile app map!');
  } catch (error) {
    console.error('❌ Fatal error during seeding:', error);
    process.exit(1);
  }
}

seedTestData();
