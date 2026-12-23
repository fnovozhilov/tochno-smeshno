import { useEffect, useState } from 'react';
import type { SavedItem } from '@ts/core';
import { api } from '../api/client';
import { shareCard } from '../feed/share';

/** Экран «Сохранённые» (ТЗ, раздел 4.4а): сверху последние, полный текст, «Поделиться» и «Убрать». */
export function Saved({ onBack }: { onBack: () => void }) {
  const [items, setItems] = useState<SavedItem[] | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    api.saved().then(setItems).catch(() => setError(true));
  }, []);

  const flash = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(null), 1800);
  };

  const remove = async (it: SavedItem) => {
    setItems((list) => list?.filter((x) => x.card.id !== it.card.id) ?? null);
    try {
      await api.setSaved(it.card.id, false, 'saved');
    } catch {
      setItems((list) => (list ? [it, ...list].sort((a, b) => b.savedAt.localeCompare(a.savedAt)) : list));
      flash('Не получилось убрать');
    }
  };

  const share = async (it: SavedItem) => {
    setBusy(it.card.id);
    const r = await shareCard(it.card);
    setBusy(null);
    if (r === 'sent') flash('Отправлено!');
    if (r === 'error') flash('Не получилось, попробуй ещё раз');
  };

  return (
    <section className="panel saved">
      <div className="panel-head">
        <h2>Сохранённые</h2>
        <button className="back" onClick={onBack}>Назад</button>
      </div>
      {items && items.length > 0 && <p className="panel-note">Сверху — последние сохранённые</p>}
      {error && <p className="error">Не удалось загрузить сохранённые.</p>}
      {!items && !error && <p>Загрузка…</p>}
      {items && items.length === 0 && <p className="panel-note">Здесь будут анекдоты, которые ты сохранишь кнопкой ⭐ Сохранить.</p>}
      {items?.map((it) => (
        <article key={it.card.id} className="saved-item">
          <div className="saved-text">{it.card.text}</div>
          <div className="saved-actions">
            <button className="pill outline" onClick={() => share(it)} disabled={busy === it.card.id}>
              {busy === it.card.id ? '…' : '✉️ Поделиться'}
            </button>
            <button className="pill outline" onClick={() => remove(it)}>🗑️ Убрать</button>
          </div>
        </article>
      ))}
      {toast && <div className="toast">{toast}</div>}
    </section>
  );
}
