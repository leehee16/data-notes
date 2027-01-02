'use client';

import {useEffect, useRef, useState} from 'react';
import styles from './CopyArticleLink.module.css';

export default function CopyArticleLink({url}) {
  const [state, setState] = useState('ready');
  const resetTimer = useRef(null);
  const fallback = useRef(null);

  useEffect(() => () => clearTimeout(resetTimer.current), []);
  useEffect(() => {
    if (state === 'fallback') {
      fallback.current?.focus();
      fallback.current?.select();
    }
  }, [state]);

  async function copy() {
    clearTimeout(resetTimer.current);
    try {
      await navigator.clipboard.writeText(url);
      setState('copied');
      resetTimer.current = setTimeout(() => setState('ready'), 2200);
    } catch {
      setState('fallback');
    }
  }

  return <>
    <button type="button" className={'button button-icon ' + styles.copy}
      aria-label="글 링크 복사" title={state === 'copied' ? '링크 복사됨' : '글 링크 복사'}
      onClick={copy} data-copied={state === 'copied' ? 'true' : undefined}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"
        fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {state === 'copied'
          ? <path d="m5 12 4 4L19 6"/>
          : <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 4H6a2 2 0 0 0-2 2v10"/></>}
      </svg>
    </button>
    <span className="sr" role="status">
      {state === 'copied' ? '링크를 복사했습니다.'
        : state === 'fallback' ? '자동으로 복사하지 못했습니다. URL을 직접 복사할 수 있습니다.' : ''}
    </span>
    {state === 'fallback' && (
      <input ref={fallback} className={'control ' + styles.fallback} type="url"
        aria-label="직접 복사할 글 링크" value={url} readOnly onFocus={event => event.currentTarget.select()}/>
    )}
  </>;
}
