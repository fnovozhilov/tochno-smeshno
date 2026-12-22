import { useEffect, useState } from 'react';
import type { FeedMode, MeResponse } from '@ts/core';
import { api, ApiError } from './api/client';
import { platform } from './platform';
import { Feed } from './feed/Feed';
import { Topics } from './admin/Topics';
import { Stats } from './admin/Stats';
import { Saved } from './saved/Saved';

type State = { kind: 'loading' } | { kind: 'ok'; me: MeResponse } | { kind: 'outside' } | { kind: 'error'; text: string };

export function App() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [mode, setMode] = useState<FeedMode>('normal');
  const [panel, setPanel] = useState<'topics' | 'stats' | 'saved' | null>(null);

  useEffect(() => {
    platform.ready();
    if (!platform.authHeader()) return setState({ kind: 'outside' });
    api
      .me()
      .then((me) => setState({ kind: 'ok', me }))
      .catch((e) => setState({ kind: 'error', text: e instanceof ApiError ? `Ошибка входа (${e.status})` : 'Сервер недоступен' }));
  }, []);

  const me = state.kind === 'ok' ? state.me : null;
  const isAdmin = !!me?.roles.includes('admin');
  const isStaff = isAdmin || !!me?.roles.includes('moderator');

  return (
    <main className={`screen ${platform.colorScheme()}`}>
      <header className="topbar">
        <span className="logo">Точно смешно</span>
        {me && me.env !== 'production' && <span className="env">{me.env}</span>}
        <span className="top-right">
        {isAdmin && (
          <span className="admin-links">
            <button className="link" onClick={() => setPanel(panel === 'stats' ? null : 'stats')}>Статистика</button>
            <button className="link" onClick={() => setPanel(panel === 'topics' ? null : 'topics')}>Темы</button>
          </span>
        )}
        {me && (
          <button className="icon-btn" onClick={() => setPanel(panel === 'saved' ? null : 'saved')} aria-label="Сохранённые анекдоты">
            ⭐
          </button>
        )}
        </span>
      </header>
      {isStaff && !panel && (
        <div className="modes" role="tablist" aria-label="Режим ленты">
          <button role="tab" aria-selected={mode === 'normal'} className={mode === 'normal' ? 'on' : ''} onClick={() => setMode('normal')}>
            Лента
          </button>
          <button role="tab" aria-selected={mode === 'recheck'} className={mode === 'recheck' ? 'on' : ''} onClick={() => setMode('recheck')}>
            Перепроверка
          </button>
        </div>
      )}
      {state.kind === 'loading' && <p className="center">Загрузка…</p>}
      {state.kind === 'outside' && <p className="center">Откройте приложение через бота в Telegram.</p>}
      {state.kind === 'error' && <p className="center error">{state.text}</p>}
      {me && panel === 'topics' && <Topics onClose={() => setPanel(null)} />}
      {me && panel === 'stats' && <Stats onClose={() => setPanel(null)} />}
      {me && panel === 'saved' && <Saved onBack={() => setPanel(null)} />}
      {me && (
        // Лента не размонтируется при открытии экранов — «Назад» возвращает на то же место.
        // key: при смене режима лента начинается заново.
        <div className="feed-wrap" hidden={!!panel}>
        <Feed key={mode} prefetchAt={me.config.feedPrefetchAt} first={mode === 'normal' ? me.sharedCard : null} mode={mode} staff={isStaff} />
        </div>
      )}
    </main>
  );
}
