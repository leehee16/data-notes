import { publicSettings } from '../../../lib/settings';
import { readWorkLedger } from '../../../lib/work-ledger.mjs';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  return readWorkLedger(request, { settings: publicSettings });
}
