import { useEffect, useState } from 'react';
import type { DailyTopClientInfo, FeedMode, MeResponse, UserSettings } from '@ts/core';
import { api, ApiError } from './api/client';
import { platform } from './platform';
import { Feed } from './feed/Feed';
import { Topics } from './admin/Topics';
import { Stats } from './admin/Stats';
import { Saved } from './saved/Saved';
import { Settings } from './settings/Settings';
import { About } from './about/About';
import { inviteFriend } from './feed/share';
import { DailyTopAsk } from './dailyTop/Ask';

type State = { kind: 'loading' } | { kind: 'ok'; me: MeResponse } | { kind: 'outside' } | { kind: 'error'; text: string };

export function App() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [mode, setMode] = useState<FeedMode>('normal');
  const [panel, setPanel] = useState<'topics' | 'stats' | 'saved' | 'settings' | 'about' | null>(null);
  const [settings, setSettings] = useState<UserSettings>({ swipeMode: 'swipe', dailyTop: 'not_asked' });
  const [toast, setToast] = useState<string | null>(null);
  // «Топ анекдот дня»: вопрос после N лайков (если бот может писать и вопрос ещё не задавался).
  const [dt, setDt] = useState<DailyTopClientInfo | null>(null);
  const [asking, setAsking] = useState(false);
  const [answering, setAnswering] = useState(false);

  useEffect(() => {
    platform.ready();
    if (!platform.authHeader()) return setState({ kind: 'outside' });
    api
      .me()
      .then((me) => {
        setSettings(me.settings);
        setDt(me.dailyTop);
        setState({ kind: 'ok', me });
      })
      .catch((e) => setState({ kind: 'error', text: e instanceof ApiError ? `Ошибка входа (${e.status})` : 'Сервер недоступен' }));
  }, []);

  const me = state.kind === 'ok' ? state.me : null;
  const isAdmin = !!me?.roles.includes('admin');
  const isStaff = isAdmin || !!me?.roles.includes('moderator');

  const flash = (t: string, ms = 2500) => {
    setToast(t);
    setTimeout(() => setToast(null), ms);
  };

  const onLike = () => {
    setDt((d) => {
      if (!d) return d;
      const next = { ...d, likes: d.likes + 1 };
      if (next.enabled && next.canMessage && !next.asked && next.likes >= next.askAfterLikes) {
        next.asked = true;
        api.dailyTopAsked(next.likes);
        setAsking(true);
      }
      return next;
    });
  };

  const onAnswer = async (yes: boolean) => {
    setAnswering(true);
    try {
      const s = await api.dailyTopAnswer(yes ? 'yes' : 'no');
      setSettings(s);
      if (yes) flash(s.dailyTop === 'on' ? 'Готово! Топ анекдот дня — каждое утро 🎯' : 'Не получилось — включи в ⚙️ Настройках');
    } catch {
      if (yes) flash('Не получилось — включи в ⚙️ Настройках');
    } finally {
      setAnswering(false);
      setAsking(false);
    }
  };

  const onInvite = async () => {
    const r = await inviteFriend();
    if (r === 'sent') setToast('Приглашение отправлено!');
    if (r === 'error') setToast('Не получилось, попробуй ещё раз');
    if (r === 'sent' || r === 'error') setTimeout(() => setToast(null), 2000);
  };

  return (
    <main className="screen">
      <header className="topbar">
        <span className="logo">Точно смешно🎯😂</span>
        {me && me.env !== 'production' && <span className="env">{me.env}</span>}
        {me && (
          <span className="top-right">
            <button className="icon-btn" onClick={onInvite} aria-label="Пригласить друга">➕</button>
            <button className={`icon-btn${panel === 'saved' ? ' on' : ''}`} onClick={() => setPanel(panel === 'saved' ? null : 'saved')} aria-label="Сохранённые анекдоты">⭐</button>
            <button className={`icon-btn${panel && panel !== 'saved' ? ' on' : ''}`} onClick={() => setPanel(panel === 'settings' ? null : 'settings')} aria-label="Настройки">⚙️</button>
          </span>
        )}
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
      {state.kind === 'outside' && <p className="center">Откройте приложение внутри Telegram или ВКонтакте.</p>}
      {state.kind === 'error' && <p className="center error">{state.text}</p>}
      {me && panel === 'topics' && <Topics onClose={() => setPanel('settings')} />}
      {me && panel === 'stats' && <Stats onClose={() => setPanel('settings')} />}
      {me && panel === 'settings' && (
        <Settings
          settings={settings}
          onChange={setSettings}
          onBack={() => setPanel(null)}
          isAdmin={isAdmin}
          onOpenAdmin={setPanel}
          canMessage={!!dt?.canMessage}
          onCanMessage={() => setDt((d) => (d ? { ...d, canMessage: true } : d))}
          onOpenAbout={() => setPanel('about')}
        />
      )}
      {me && panel === 'saved' && <Saved onBack={() => setPanel(null)} />}
      {me && panel === 'about' && <About onBack={() => setPanel('settings')} />}
      {me && (
        // Лента не размонтируется при открытии экранов — «Назад» возвращает на то же место.
        // key: при смене режима лента начинается заново.
        <div className="feed-wrap" hidden={!!panel}>
        <Feed key={mode} prefetchAt={me.config.feedPrefetchAt} first={mode === 'normal' ? me.sharedCard : null} mode={mode} staff={isStaff} swipeMode={settings.swipeMode} onInvite={onInvite} onLike={onLike} />
        </div>
      )}
      {asking && <DailyTopAsk onAnswer={onAnswer} busy={answering} />}
      {toast && <div className="toast top">{toast}</div>}
    </main>
  );
}
