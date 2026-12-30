import { renderWorkspace } from '../../lib/workspace-shell';

export const dynamic = 'force-dynamic';

export async function GET() {
  return renderWorkspace('쿼리 편집기');
}
