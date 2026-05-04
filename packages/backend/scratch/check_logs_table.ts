import 'dotenv/config';
import { supabase } from '../src/config/supabase';

async function listTables() {
  const { data, error } = await supabase
    .rpc('get_tables_info'); // Use an RPC if available, or just try to fetch a common one
  
  // If RPC fails, we'll try a direct meta query via raw SQL if we can, 
  // but Supabase usually doesn't allow raw SQL from client easily without a function.
  // Let's try to fetch from a hypothesized 'system_logs' table first.
  
  const { data: logs, error: logsErr } = await supabase
    .from('system_logs')
    .select('*')
    .limit(1);

  if (logsErr) {
    console.log('system_logs table does not exist.');
  } else {
    console.log('system_logs table exists!');
  }
}

listTables();
