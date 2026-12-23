import { useEffect, useState } from 'react';
import { LABEL_NAMES, type TopicSetting } from '@ts/core';
import { api } from '../api/client';

/** Переключатели тем (только админ). Выключенная тема убирает непроверенные анекдоты из лент всех пользователей. */
export function Topics({ onClose }: { onClose: () => void }) {
  const [topics, setTopics] = useState<TopicSetting[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    api.topics().then(setTopics).catch(() => setError(true));
  }, []);

  const toggle = async (t: TopicSetting) => {
    const enabled = !t.enabled;
    setTopics((list) => list?.map((x) => (x.label === t.label ? { ...x, enabled } : x)) ?? null);
    try {
      await api.setTopic(t.label, enabled);
    } catch {
      setTopics((list) => list?.map((x) => (x.label === t.label ? { ...x, enabled: t.enabled } : x)) ?? null);
      setError(true);
    }
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Темы</h2>
        <button className="back" onClick={onClose}>← Настройки</button>
      </div>
      <p className="panel-note">Выключенная тема скрывает у клиентов её непроверенные анекдоты. Проверенные админом или модератором видны всегда.</p>
      {error && <p className="error">Не удалось сохранить или загрузить. Попробуйте ещё раз.</p>}
      {!topics && !error && <p>Загрузка…</p>}
      {topics?.map((t) => (
        <label key={t.label} className="topic">
          <span>
            <b>{LABEL_NAMES[t.label] ?? t.label}</b>
            <small>{t.count.toLocaleString('ru')} анекдотов{t.enabled ? '' : ' · скрыты у клиентов'}</small>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={t.enabled} onChange={() => toggle(t)} />
        </label>
      ))}
    </section>
  );
}
