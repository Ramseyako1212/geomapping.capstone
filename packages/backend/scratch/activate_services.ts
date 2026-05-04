import 'dotenv/config';
import { supabase } from '../src/config/supabase';

async function update() {
  const { data, error } = await supabase
    .from('services')
    .update({ is_active: true })
    .eq('shop_id', 'f1cd014f-67af-4b02-b5ed-4ff946d6097d');
  
  if (error) {
    console.error('Error updating services:', error);
  } else {
    console.log('Successfully activated services for Jimber Carwash');
  }
}

update();
