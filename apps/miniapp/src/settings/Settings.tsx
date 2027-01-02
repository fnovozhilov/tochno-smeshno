import { useEffect, useState } from 'react';
import type { SwipeMode, UserSettings } from '@ts/core';
import { api, ApiError, NO_WRITE_ACCESS } from '../api/client';
import { platform } from '../platform';

/** Настройки: режим перелистывания, подписка на «Топ анекдот дня»; у админа — раздел «Админка». */
export function Settings({
  settings,
  onChange,
  onBack,
  isAdmin,
  onOpenAdmin,
  canMessage,
  onCanMessage,
  onOpenAbout,
}: {
  settings: UserSettings;
  onChange: (s: UserSettings) => void;
  onBack: () => void;
  isAdmin: boolean;
  onOpenAdmin: (p: 'stats' | 'topics') => void;
  canMessage: boolean;
  onCanMessage: () => void;
  onOpenAbout: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [dtBusy, setDtBusy] = useState(false);
  const [dtEnabled, setDtEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    if (isAdmin && platform.kind !== 'vk') api.dailyTopAdmin().then((r) => setDtEnabled(r.enabled)).catch(() => setDtEnabled(null));
  }, [isAdmin]);

  const choose = async (swipeMode: SwipeMode) => {
    if (swipeMode === settings.swipeMode) return;
    const prev = settings;
    onChange({ ...settings, swipeMode });
    setError(null);
    try {
      onChange(await api.setSwipeMode(swipeMode));
    } catch {
      onChange(prev);
      setError('Не удалось сохранить. Попробуйте ещё раз.');
    }
  };

  const isVk = platform.kind === 'vk';
  const subscribed = settings.dailyTop === 'on';
  const chooseDailyTop = async (on: boolean) => {
    if (on === subscribed || dtBusy) return;
    setError(null);
    setDtBusy(true);
    try {
      // Боту нужно разрешение писать — если его нет, Telegram покажет системное окно.
      const writeAccess = on && !canMessage ? await platform.requestWriteAccess() : false;
      if (on && !canMessage && !writeAccess) {
        setError('Без разрешения боту писать рассылка не сможет приходить.');
        return;
      }
      const s = await api.setDailyTop(on ? 'on' : 'off', writeAccess);
      if (writeAccess) onCanMessage();
      onChange(s);
    } catch (e) {
      setError(e instanceof ApiError && e.status === NO_WRITE_ACCESS ? 'Бот не может тебе писать: нажми /start в чате с ботом и попробуй снова.' : 'Не удалось сохранить. Попробуйте ещё раз.');
    } finally {
      setDtBusy(false);
    }
  };

  const toggleMailing = async () => {
    if (dtEnabled === null) return;
    const next = !dtEnabled;
    setDtEnabled(next);
    try {
      setDtEnabled((await api.setDailyTopAdmin(next)).enabled);
    } catch {
      setDtEnabled(!next);
      setError('Не удалось переключить рассылку.');
    }
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Настройки</h2>
        <button className="back" onClick={onBack}>Назад</button>
      </div>
      <h3>Как листать анекдоты</h3>
      <div className="choice" role="radiogroup" aria-label="Режим перелистывания">
        <label className={settings.swipeMode === 'swipe' ? 'on' : ''}>
          <input type="radio" name="swipe" checked={settings.swipeMode === 'swipe'} onChange={() => choose('swipe')} />
          <span>
            <b>Свайпы</b>
            <small>Вправо — смешно, влево — не смешно</small>
          </span>
        </label>
        <label className={settings.swipeMode === 'buttons' ? 'on' : ''}>
          <input type="radio" name="swipe" checked={settings.swipeMode === 'buttons'} onChange={() => choose('buttons')} />
          <span>
            <b>Кнопки-стрелки</b>
            <small>Зелёная «Смешно →» и красная «← Не смешно». Свайпы при этом выключены</small>
          </span>
        </label>
      </div>
      {!isVk && (<>
      <h3>🎯 Топ анекдот дня</h3>
      <div className="choice" role="radiogroup" aria-label="Топ анекдот дня">
        <label className={subscribed ? 'on' : ''}>
          <input type="radio" name="dailytop" checked={subscribed} disabled={dtBusy} onChange={() => chooseDailyTop(true)} />
          <span>
            <b>Присылать</b>
            <small>Бот присылает один лучший анекдот каждое утро, без звука</small>
          </span>
        </label>
        <label className={!subscribed ? 'on' : ''}>
          <input type="radio" name="dailytop" checked={!subscribed} disabled={dtBusy} onChange={() => chooseDailyTop(false)} />
          <span>
            <b>Не присылать</b>
          </span>
        </label>
      </div>
      </>)}
      {error && <p className="error">{error}</p>}
      {isAdmin && (
        <>
          <h3>Админка <span className="admin-note">— видна только админу</span></h3>
          <div className="admin-menu">
            <button onClick={() => onOpenAdmin('stats')}>📊 Статистика</button>
            <button onClick={() => onOpenAdmin('topics')}>🏷️ Темы</button>
          </div>
          {!isVk && (<label className="setting-row">
            <span>
              <b>Рассылка «Топ анекдот дня»</b>
              <small>{dtEnabled === null ? 'Загрузка…' : dtEnabled ? 'Включена: выбор кандидата в 00:05, рассылка в 04:00' : 'Выключена: кандидат не выбирается, рассылки нет'}</small>
            </span>
            <input type="checkbox" role="switch" className="switch" checked={!!dtEnabled} disabled={dtEnabled === null} onChange={toggleMailing} aria-label="Рассылка «Топ анекдот дня»" />
          </label>)}
        </>
      )}
      <div className="admin-menu">
        <button onClick={onOpenAbout}>ℹ️ О приложении</button>
      </div>
    </section>
  );
}
