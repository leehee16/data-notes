import {renderWorkspace} from '../../lib/workspace-shell';
export const dynamic='force-dynamic';
export async function GET(){return renderWorkspace('택배 추적');}
