import {brandFavicon} from '../design/brand-symbol';

export const dynamic = 'force-static';

export function GET() {
  return new Response(brandFavicon(), {
    headers: {'Content-Type': 'image/svg+xml'}
  });
}
