/** Вопрос о подписке на «Топ анекдот дня» (после N лайков, один раз). */
export function DailyTopAsk({ onAnswer, busy }: { onAnswer: (yes: boolean) => void; busy: boolean }) {
  return (
    <div className="coach ask" role="dialog" aria-modal="true" aria-labelledby="dt-title">
      <div className="coach-card">
        <h2 id="dt-title">Присылать 🎯топ анекдот дня?</h2>
        <p className="ask-note">Всегда можно будет отписаться в Настройках</p>
        <div className="ask-actions">
          <button className="btn" onClick={() => onAnswer(true)} disabled={busy} autoFocus>
            Да
          </button>
          <button className="pill outline" onClick={() => onAnswer(false)} disabled={busy}>
            Нет
          </button>
        </div>
      </div>
    </div>
  );
}
