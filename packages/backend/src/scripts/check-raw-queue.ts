import * as dotenv from 'dotenv';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_KEY || '';

const supabase = createClient(supabaseUrl, supabaseKey);

async function run() {
  const { data, error } = await supabase
    .from('queue')
    .select('*');

  if (error) {
    console.error('Error:', error);
    return;
  }
  
  console.log('Total queue rows:', data?.length);
  console.log('Sample data:', (data || []).slice(0, 3));
}

run();
