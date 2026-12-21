import { useEffect, useState } from 'react';
import type { MeResponse } from '@ts/core';
import { api, ApiError } from './api/client';
import { platform } from './platform';
import { Feed } from './feed/Feed';

type State = { kind: 'loading' } | { kind: 'ok'; me: MeResponse } | { kind: 'outside' } | { kind: 'error'; text: string };

export function App() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    platform.ready();
    if (!platform.authHeader()) return setState({ kind: 'outside' });
    api
      .me()
      .then((me) => setState({ kind: 'ok', me }))
      .catch((e) => setState({ kind: 'error', text: e instanceof ApiError ? `Ошибка входа (${e.status})` : 'Сервер недоступен' }));
  }, []);

  return (
    <main className={`screen ${platform.colorScheme()}`}>
      <header className="topbar">
        <span className="logo">Точно смешно</span>
        {state.kind === 'ok' && state.me.env !== 'production' && <span className="env">{state.me.env}</span>}
      </header>
      {state.kind === 'loading' && <p className="center">Загрузка…</p>}
      {state.kind === 'outside' && <p className="center">Откройте приложение через бота в Telegram.</p>}
      {state.kind === 'error' && <p className="center error">{state.text}</p>}
      {state.kind === 'ok' && <Feed prefetchAt={state.me.config.feedPrefetchAt} first={state.me.sharedCard} />}
    </main>
  );
}
