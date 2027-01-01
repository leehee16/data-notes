import {renderWorkspace} from '../../lib/workspace-shell';
export const dynamic='force-dynamic';
export async function GET(){return renderWorkspace('분류 편집기');}
