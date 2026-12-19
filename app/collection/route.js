import { renderWorkspace } from '../../lib/workspace-shell';

export const dynamic = 'force-dynamic';

export async function GET() {
  return renderWorkspace('데이터 수집 관제');
}
