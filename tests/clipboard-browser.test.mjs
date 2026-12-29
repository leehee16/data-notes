// 저장할 때 적는 기기 정보(브라우저, OS, PC인지 휴대폰인지)
import test from 'node:test';
import assert from 'node:assert/strict';
import { browserDetails, whereOf } from '../admin/features/clipboard/browser-details.js';

const chrome = 'Chrome/140.0.0.0 Safari/537.36';
const seen = client => { const {source, browser, os} = browserDetails(client); return [source, browser, os]; };

test('PC의 브라우저와 OS', () => {
  const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ', mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ';
  assert.deepEqual(seen({userAgent:windows + chrome, platform:'Win32'}), ['desktop_web', 'Chrome', 'Windows']);
  assert.deepEqual(seen({userAgent:windows + chrome + ' Edg/140.0', platform:'Win32'}), ['desktop_web', 'Edge', 'Windows']);
  assert.deepEqual(seen({userAgent:windows + chrome + ' OPR/120.0', platform:'Win32'}), ['desktop_web', 'Opera', 'Windows']);
  assert.deepEqual(seen({userAgent:mac + 'AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', platform:'MacIntel', maxTouchPoints:0}), ['desktop_web', 'Safari', 'macOS']);
  assert.deepEqual(seen({userAgent:'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', platform:'Linux x86_64'}), ['desktop_web', 'Firefox', 'Linux']);
  assert.deepEqual(seen({userAgent:'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) ' + chrome, platform:'Linux x86_64'}), ['desktop_web', 'Chrome', 'ChromeOS']);
});

test('휴대폰과 태블릿. 아이패드는 맥이라고 알려도 터치로 알아본다', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 ', android = 'Mozilla/5.0 (Linux; Android 15; SM-S931N) AppleWebKit/537.36 ';
  assert.deepEqual(seen({userAgent:iphone + 'Version/18.0 Mobile/15E148 Safari/604.1', platform:'iPhone'}), ['mobile_web', 'Safari', 'iOS']);
  assert.deepEqual(seen({userAgent:iphone + 'CriOS/140.0 Mobile/15E148 Safari/604.1', platform:'iPhone'}), ['mobile_web', 'Chrome', 'iOS']);
  assert.deepEqual(seen({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15', platform:'MacIntel', maxTouchPoints:5}), ['mobile_web', 'Safari', 'iPadOS']);
  assert.deepEqual(seen({userAgent:android + chrome.replace(' ', ' Mobile '), platform:'Linux armv81'}), ['mobile_web', 'Chrome', 'Android']);
  assert.deepEqual(seen({userAgent:android + 'SamsungBrowser/28.0 ' + chrome, platform:'Linux armv81'}), ['mobile_web', 'Samsung Internet', 'Android']);
});

test('userAgentData가 있으면 플랫폼과 브랜드를 같이 본다', () => {
  const data = (platform, brand, mobile = false) => ({platform, mobile, brands:[{brand:'Not=A?Brand'}, {brand}]});
  assert.deepEqual(seen({userAgent:chrome, platform:'', userAgentData:data('macOS', 'Brave')}), ['desktop_web', 'Brave', 'macOS']);
  assert.deepEqual(seen({userAgent:'', userAgentData:data('Windows', 'Microsoft Edge')}), ['desktop_web', 'Edge', 'Windows']);
  assert.deepEqual(seen({userAgent:'', userAgentData:data('Linux', 'Chromium', true)}), ['mobile_web', 'Chromium', 'Linux']);
});

test('알 수 없으면 브라우저와 OS는 null', () => {
  assert.deepEqual(seen({}), ['desktop_web', null, null]);
  assert.deepEqual(seen({userAgent:'curl/8.0', platform:'Plan9'}), ['desktop_web', null, null]);
});

test('줄에는 브라우저와 OS, 둘 다 모르면 PC인지 휴대폰인지만 적는다', () => {
  assert.equal(whereOf({browser:'Chrome', os:'Windows', source:'desktop_web'}), 'Chrome · Windows');
  assert.equal(whereOf({browser:null, os:'iOS', source:'mobile_web'}), 'iOS');
  assert.equal(whereOf({browser:null, os:null, source:'mobile_web'}), '모바일 브라우저');
  assert.deepEqual([whereOf({source:'toString'}), whereOf({source:null})], ['', '']);
});
