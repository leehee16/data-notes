// 클립보드는 메시지함·보관함처럼 보던 화면 위의 팝업으로 연다. 주소(/clipboard/)는 그대로 두고, 직접 들어와도 그 주소로 팝업을 연다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { featureFolders } from '../scripts/workspace-features.mjs';

test('클립보드는 팝업으로 열고 화면을 바꾸지 않는다', async () => {
  const features = await featureFolders();
  const clipboard = features.find(feature => feature.key === 'clipboard');
  assert.equal(clipboard.popup, true);
  assert.equal(clipboard.href, '/clipboard/');
  assert.equal(clipboard.keepBehindPersistent, undefined);
  // 대시보드 카드는 그대로 남는다.
  assert.equal(typeof clipboard.widgets, 'function');
});
