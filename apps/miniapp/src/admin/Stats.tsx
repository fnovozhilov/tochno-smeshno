import { useEffect, useState } from 'react';
import { LABEL_NAMES, type StatsPeriod, type StatsResponse } from '@ts/core';
import { api } from '../api/client';

const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toFixed(1).replace('.', ',')}%`);
const num = (v: number | null, digits = 0) => (v === null ? '—' : v.toLocaleString('ru', { maximumFractionDigits: digits }));
const DT_STATUS: Record<string, string> = { candidate: 'ждёт проверки', approved: 'подтверждён', sending: 'идёт рассылка', sent: 'разослан', skipped: 'пропущен' };
const PERIODS: [StatsPeriod, string][] = [['today', 'Сегодня'], ['7d', '7 дней'], ['30d', '30 дней']];

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="tile">
      <div className="tile-value">{value}</div>
      <div className="tile-label">{label}</div>
      {note && <div className="tile-note">{note}</div>}
    </div>
  );
}

/** Экран статистики админа (ТЗ, раздел 4.7). */
export function Stats({ onClose }: { onClose: () => void }) {
  const [period, setPeriod] = useState<StatsPeriod>('today');
  const [s, setS] = useState<StatsResponse | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    setS(null);
    setError(false);
    api.stats(period).then(setS).catch(() => setError(true));
  }, [period]);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Статистика</h2>
        <button className="back" onClick={onClose}>← Настройки</button>
      </div>
      <div className="modes small" role="tablist" aria-label="Период">
        {PERIODS.map(([p, t]) => (
          <button key={p} role="tab" aria-selected={period === p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>
            {t}
          </button>
        ))}
      </div>
      {error && <p className="error">Не удалось загрузить статистику.</p>}
      {!s && !error && <p>Считаем…</p>}
      {s && (
        <>
          <h3>Пользователи</h3>
          <div className="tiles">
            <Tile label="Всего" value={num(s.users.total)} />
            <Tile label="Новые" value={num(s.users.new)} />
            <Tile label="Новые по ссылке" value={num(s.users.newViaLink)} />
          </div>
          <h3>Активность</h3>
          <div className="tiles">
            <Tile label={s.period === 'today' ? 'DAU' : 'DAU (в среднем)'} value={num(s.activity.dau, 1)} />
            <Tile label="WAU" value={num(s.activity.wau)} note="последние 7 дней" />
            <Tile label="Активных за период" value={num(s.activity.activeInPeriod)} />
            <Tile label="Удержание D1" value={pct(s.activity.d1.rate)} note={`из ${s.activity.d1.cohort} новых`} />
            <Tile label="Удержание D7" value={pct(s.activity.d7.rate)} note={`из ${s.activity.d7.cohort} новых`} />
          </div>
          <h3>Вовлечённость</h3>
          <div className="tiles">
            <Tile label="Показов" value={num(s.engagement.views)} />
            <Tile label="Показов на пользователя в день" value={num(s.engagement.viewsPerUserDay, 1)} />
            <Tile label="Доля лайков" value={pct(s.engagement.likeRate)} note={`${num(s.engagement.likes)} / ${num(s.engagement.dislikes)}`} />
            <Tile label="Пересылок" value={num(s.engagement.shares)} />
            <Tile label="Пересылок на пользователя" value={num(s.engagement.sharesPerUser, 2)} />
            <Tile label="Доля пересылок" value={pct(s.engagement.shareRate)} note="от показов" />
            <Tile label="Сохранений" value={num(s.engagement.saves)} />
            <Tile label="Доля сохранений" value={pct(s.engagement.saveRate)} note="от показов" />
          </div>
          <h3>Виральность</h3>
          <div className="tiles">
            <Tile label="Переходов по ссылкам" value={num(s.virality.referralOpens)} />
            <Tile label="Приглашений отправлено" value={num(s.virality.invitesSent)} />
            <Tile label="K-фактор" value={num(s.virality.kFactor, 2)} note="новые по ссылке / активные" />
          </div>
          <h3>🎯 Топ дня {!s.dailyTop.enabled && <span className="admin-note">— рассылка выключена</span>}</h3>
          <div className="tiles">
            <Tile label="Подписчиков" value={num(s.dailyTop.subscribers)} note={`доступно для рассылки: ${num(s.dailyTop.reachable)}`} />
            <Tile label="Доставлено" value={num(s.dailyTop.delivered)} note={`не доставлено: ${num(s.dailyTop.failed)}`} />
            <Tile label="Нажали «Ещё смешнее →»" value={num(s.dailyTop.opens)} note={`${pct(s.dailyTop.openRate)} от доставленных`} />
            <Tile label="Отписались" value={num(s.dailyTop.unsubscribes)} note="в Настройках" />
            <Tile label="Вопрос показан" value={num(s.dailyTop.asked)} note={`ответили «Да»: ${num(s.dailyTop.answeredYes)}`} />
          </div>
          {s.dailyTop.recent.length > 0 && (
            <table className="stats-table">
              <caption>Последние рассылки</caption>
              <thead>
                <tr><th>Дата</th><th>Статус</th><th>Доставлено</th><th>Нажатий</th></tr>
              </thead>
              <tbody>
                {s.dailyTop.recent.map((r) => (
                  <tr key={r.date} title={r.text ?? ''}>
                    <td>{r.date.slice(8, 10)}.{r.date.slice(5, 7)}</td>
                    <td>{DT_STATUS[r.status] ?? r.status}</td>
                    <td>{num(r.delivered)}</td>
                    <td>{num(r.opens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h3>Модерация</h3>
          <div className="tiles">
            <Tile label="Жалоб" value={num(s.moderation.reports)} note={`из них на проверенные: ${s.moderation.reportsAfterReview}`} />
            <Tile label="Очередь жалоб сейчас" value={num(s.moderation.queueNow)} />
            <Tile label="Проверено админом" value={pct(s.moderation.reviewedShare)} note="доля базы" />
            <Tile label="Заблокировано" value={num(s.moderation.blocked)} />
          </div>
          {s.moderation.recheck.length > 0 && (
            <table className="stats-table">
              <caption>Перепроверка за период</caption>
              <thead><tr><th>Тема</th><th>Вернули</th><th>Запрещенка</th><th>Ошибки автоматики</th></tr></thead>
              <tbody>
                {s.moderation.recheck.map((r) => (
                  <tr key={r.label}>
                    <td>{LABEL_NAMES[r.label] ?? r.label}</td><td>{r.returned}</td><td>{r.blocked}</td>
                    <td>{pct(r.returned + r.blocked ? r.returned / (r.returned + r.blocked) : null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h3>База</h3>
          <div className="tiles">
            <Tile label="Доступно к показу" value={num(s.base.available)} note={`из ${num(s.base.total)}`} />
            <Tile label="Скрыто: выключенные темы" value={num(s.base.hiddenTopics)} />
            <Tile label="Скрыто: длинные" value={num(s.base.long)} />
            <Tile label="Заблокировано" value={num(s.base.blocked)} />
            {s.base.pendingModeration > 0 && <Tile label="Ждут разметки" value={num(s.base.pendingModeration)} />}
          </div>
          <table className="stats-table">
            <caption>Темы (за всё время)</caption>
            <thead><tr><th>Тема</th><th>Анекдотов</th><th>Показов</th><th>Лайков</th><th>Пересылок на 100 показов</th><th>Сохранений на 100 показов</th><th>Жалоб</th><th>Блок</th></tr></thead>
            <tbody>
              {[...s.topics].sort((a, b) => (a.label === '_none' ? 1 : b.label === '_none' ? -1 : b.items - a.items)).map((t) => (
                <tr key={t.label} className={t.label === '_none' ? 'muted' : ''}>
                  <td>{t.label === '_none' ? 'Без тем' : `${LABEL_NAMES[t.label] ?? t.label}${t.enabled ? '' : ' (выкл.)'}`}</td>
                  <td>{num(t.items)}</td><td>{num(t.views)}</td><td>{pct(t.likeRate)}</td>
                  <td>{num(t.sharesPer100Views, 2)}</td><td>{num(t.savesPer100Views, 2)}</td><td>{num(t.reports)}</td><td>{num(t.blocked)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Топ-10 по рейтингу</h3>
          {s.top.length === 0 ? (
            <p className="panel-note">Пока нет анекдотов, набравших 20 показов.</p>
          ) : (
            <ol className="top-list">
              {s.top.map((t) => (
                <li key={t.shortId}>
                  <div className="top-text">{t.text}</div>
                  <div className="top-meta">рейтинг {t.rating.toFixed(2)} · показов {t.views} · лайков {t.likes} · пересылок {t.shares} · сохранений {t.saves}</div>
                </li>
              ))}
            </ol>
          )}
          <p className="panel-note">Границы дней — по времени {s.timezone}. Начало периода: {new Date(s.from).toLocaleString('ru')}.</p>
        </>
      )}
    </section>
  );
}
