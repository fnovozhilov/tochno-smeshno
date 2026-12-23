import { useState } from 'react';
import type { SwipeMode, UserSettings } from '@ts/core';
import { api } from '../api/client';

/** Настройки: режим перелистывания (свайпы или стрелки); у админа — раздел «Админка». */
export function Settings({
  settings,
  onChange,
  onBack,
  isAdmin,
  onOpenAdmin,
}: {
  settings: UserSettings;
  onChange: (s: UserSettings) => void;
  onBack: () => void;
  isAdmin: boolean;
  onOpenAdmin: (p: 'stats' | 'topics') => void;
}) {
  const [error, setError] = useState(false);
  const choose = async (swipeMode: SwipeMode) => {
    if (swipeMode === settings.swipeMode) return;
    const prev = settings;
    onChange({ ...settings, swipeMode });
    setError(false);
    try {
      onChange(await api.setSwipeMode(swipeMode));
    } catch {
      onChange(prev);
      setError(true);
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
      {error && <p className="error">Не удалось сохранить. Попробуйте ещё раз.</p>}
      {isAdmin && (
        <>
          <h3>Админка <span className="admin-note">— видна только админу</span></h3>
          <div className="admin-menu">
            <button onClick={() => onOpenAdmin('stats')}>📊 Статистика</button>
            <button onClick={() => onOpenAdmin('topics')}>🏷️ Темы</button>
          </div>
        </>
      )}
    </section>
  );
}
