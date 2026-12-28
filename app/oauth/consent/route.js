import { renderConsent } from '../../../lib/oauth-consent';
import { publicSettings } from '../../../lib/settings';

export const dynamic = 'force-dynamic';

export async function GET() {
  return renderConsent(await publicSettings());
}
