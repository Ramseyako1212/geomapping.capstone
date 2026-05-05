import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';

// Load environment variables
dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY || '';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function checkSchema() {
  console.log('🔍 Checking services table schema...');

  try {
    const { data: services, error } = await supabase
      .from('services')
      .select('*')
      .limit(1);

    if (error) throw error;

    if (services && services.length > 0) {
      console.log('Columns found:', Object.keys(services[0]));
    } else {
      console.log('No services found to check schema. Trying a generic query...');
      // This is a hacky way to check if a column exists
      const { error: testError } = await supabase
        .from('services')
        .select('reward_points')
        .limit(1);
      
      if (testError) {
        console.log('reward_points column probably DOES NOT exist.');
      } else {
        console.log('reward_points column EXISTS.');
      }
    }

  } catch (error: any) {
    console.error('❌ Error:', error.message);
  }
}

checkSchema();
