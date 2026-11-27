import { NextResponse } from 'next/server';
import { getCurrentOrg } from '@/lib/org';
import { createAdminClient } from '@/lib/supabase/admin';
import { collectExport, exportReadme } from '@/lib/account/export';
import { toCsv } from '@/lib/account/csv';
import { zipStore } from '@/lib/account/zip';

export const dynamic = 'force-dynamic';

/**
 * The owner's data as a zip of CSVs.
 *
 * Service role, not the cookie client: a table with RLS on and no read policy
 * (inventory_items) returns zero rows and NO error to a signed-in user, which
 * shipped as an empty CSV. Access is gated on the owner role, and every read is
 * filtered to this org (lib/account/export.ts checks each returned row too).
 * Secrets (bank details, POS tokens, devices) are not in EXPORT_TABLES.
 */
export async function GET() {
  const { org, role } = await getCurrentOrg();
  if (role !== 'owner') return NextResponse.json({ error: 'Only the owner can export' }, { status: 403 });

  const supabase = createAdminClient();

  const { data: orgRows, error: orgError } = await supabase.from('organizations')
    .select('id, name, slug, bar_settings, created_at').eq('id', org.id);
  if (orgError || !orgRows?.length) {
    console.error('[account] export org read failed', { orgId: org.id, message: orgError?.message });
    return NextResponse.json({ error: 'We could not read your bar to build the export.' }, { status: 500 });
  }

  const { files, report } = await collectExport(org.id, (table, column, values, from, to) =>
    // admin-scope-ok: `column` is organization_id with this org's id, or the parent key
    // of a child table limited to parent ids that were themselves read for this org.
    supabase.from(table).select('*').in(column, values).order('id').range(from, to));

  files.unshift(
    { name: 'README.txt', data: exportReadme(org.name, new Date(), report) },
    { name: 'organization.csv', data: toCsv(orgRows) },
  );

  console.info('[account] export', {
    orgId: org.id, tables: report.length, failed: report.filter((r) => r.status === 'failed').length,
  });
  const day = new Date().toISOString().slice(0, 10);
  const slug = org.slug.replace(/[^a-z0-9-]/gi, '');
  return new NextResponse(new Uint8Array(zipStore(files)), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="rail-export-${slug}-${day}.zip"`,
      'Cache-Control': 'no-store',
    },
  });
}
