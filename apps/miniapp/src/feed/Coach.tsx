const KEY = 'ts_coach_v1';

/** Видел ли пользователь подсказку на этом устройстве. Хранилище может быть недоступно — тогда считаем, что видел. */
export function coachSeen(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return true;
  }
}

function markSeen() {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    /* не страшно: подсказка покажется ещё раз */
  }
}

/**
 * Подсказка новичку при первом входе: что значат круглые кнопки внизу и как листать.
 * Закрывается кнопкой «Понятно» или нажатием на затемнение.
 */
export function Coach({ staff, swipes, onClose }: { staff: boolean; swipes: boolean; onClose: () => void }) {
  const close = () => {
    markSeen();
    onClose();
  };
  return (
    <div className="coach" role="dialog" aria-modal="true" aria-labelledby="coach-title" onClick={close}>
      <div className="coach-card" onClick={(e) => e.stopPropagation()}>
        <h2 id="coach-title">Как это работает</h2>
        <ul>
          {swipes ? (
            <li><span aria-hidden="true">👉</span> Свайп вправо — смешно, влево — не смешно. Лента подстраивается под тебя.</li>
          ) : (
            <li><span aria-hidden="true">👉</span> Зелёная кнопка — смешно, красная — не смешно. Лента подстраивается под тебя.</li>
          )}
          <li><span aria-hidden="true">✉️</span> «Поделиться» — отправить анекдот другу картинкой.</li>
          <li><span aria-hidden="true">⭐</span> Сохранить себе. Все сохранённые — под звёздочкой вверху.</li>
          <li>
            <span aria-hidden="true">⛔️</span> {staff ? 'Запрещенка! — заблокировать анекдот навсегда.' : 'Запрещенка! — пожаловаться, если анекдот недопустимый.'}
          </li>
        </ul>
        <button className="btn" onClick={close} autoFocus>
          Понятно
        </button>
      </div>
      <div className="coach-tips" aria-hidden="true">
        <span className="coach-tip left">⛔️ Запрещенка!</span>
        <span className="coach-tip right">⭐ Сохранить</span>
      </div>
    </div>
  );
}
