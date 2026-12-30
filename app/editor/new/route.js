import { renderWorkspace } from '../../../lib/workspace-shell';

export const dynamic = 'force-dynamic';

export async function GET() {
  return renderWorkspace('새 글', {compose:true});
}
