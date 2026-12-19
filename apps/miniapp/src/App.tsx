import { useEffect, useState } from 'react';
import type { MeResponse } from '@ts/core';
import { api, ApiError } from './api/client';
import { platform } from './platform';

type State = { kind: 'loading' } | { kind: 'ok'; me: MeResponse } | { kind: 'outside' } | { kind: 'error'; text: string };

/** Этап 1: экран-проверка «кто я». Лента появится на этапе 4. */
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
      <h1>Точно смешно</h1>
      {state.kind === 'loading' && <p>Загрузка…</p>}
      {state.kind === 'outside' && <p>Откройте приложение через бота в Telegram.</p>}
      {state.kind === 'error' && <p className="error">{state.text}</p>}
      {state.kind === 'ok' && (
        <section className="card">
          <p className="hello">Привет{state.me.displayName ? `, ${state.me.displayName}` : ''}!</p>
          <p>Каркас работает: вход через Telegram прошёл проверку.</p>
          <dl>
            <dt>Твой ID в базе</dt>
            <dd>{state.me.userId}</dd>
            <dt>Роли</dt>
            <dd>{state.me.roles.join(', ')}</dd>
            <dt>Новый пользователь</dt>
            <dd>{state.me.isNewUser ? 'да' : 'нет'}</dd>
            <dt>Среда</dt>
            <dd>{state.me.env}</dd>
            <dt>Платформа</dt>
            <dd>{platform.kind}</dd>
          </dl>
        </section>
      )}
    </main>
  );
}
