/**
 * One-time backfill: link existing feedback rows to appointments.
 * Run after packages/backend/sql/add_feedbacks_appointment_id.sql
 *
 *   npx ts-node src/scripts/backfill-feedback-appointments.ts
 */
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_KEY || '',
);

async function main() {
  const probe = await supabase.from('feedbacks').select('appointment_id').limit(1);
  if (probe.error?.message?.includes('appointment_id does not exist')) {
    console.error(
      'Run packages/backend/sql/add_feedbacks_appointment_id.sql in Supabase SQL editor first.',
    );
    process.exit(1);
  }

  const { data: unlinked, error } = await supabase
    .from('feedbacks')
    .select('feedback_id, customer_id, shop_id, submitted_at')
    .is('appointment_id', null)
    .order('submitted_at', { ascending: true });

  if (error) throw error;
  if (!unlinked?.length) {
    console.log('No unlinked feedback rows.');
    return;
  }

  let linked = 0;
  for (const fb of unlinked) {
    const { data: appts } = await supabase
      .from('appointments')
      .select('appointment_id, created_at, updated_at')
      .eq('customer_id', fb.customer_id)
      .eq('shop_id', fb.shop_id)
      .in('status', ['completed', 'done'])
      .gte('updated_at', fb.submitted_at)
      .order('updated_at', { ascending: true })
      .limit(5);

    const candidates = (appts ?? []).filter((a) => {
      const submitted = new Date(fb.submitted_at).getTime();
      const created = new Date(a.created_at).getTime();
      const updated = new Date(a.updated_at).getTime();
      return submitted >= created && submitted <= updated + 2 * 60 * 60 * 1000;
    });

    const best = candidates.sort((a, b) => {
      const fbTime = new Date(fb.submitted_at).getTime();
      const aDiff = Math.abs(new Date(a.updated_at).getTime() - fbTime);
      const bDiff = Math.abs(new Date(b.updated_at).getTime() - fbTime);
      return aDiff - bDiff;
    })[0];

    if (!best) continue;

    const { error: updErr } = await supabase
      .from('feedbacks')
      .update({ appointment_id: best.appointment_id })
      .eq('feedback_id', fb.feedback_id)
      .is('appointment_id', null);

    if (updErr) {
      if (updErr.code === '23505') {
        console.warn(`Skipped duplicate link for feedback ${fb.feedback_id}`);
        continue;
      }
      throw updErr;
    }

    linked += 1;
    console.log(`Linked feedback ${fb.feedback_id} → appointment ${best.appointment_id}`);
  }

  console.log(`Done. Linked ${linked} feedback row(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
