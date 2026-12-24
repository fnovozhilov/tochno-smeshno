# Запуск production (этап 9)

Production — отдельная среда Railway: свой сервис приложения (ветка `main`), своя база Postgres, свой бакет для копий и свой бот @tochno_smeshno_bot. Staging и production друг о друге не знают.

## 1. Среда и сервисы в Railway

1. Вверху проекта — переключатель сред. Выберите **production** (если её нет: **+ New Environment** → Empty → имя `production`).
2. **Postgres:** **+ Create** → Database → PostgreSQL. В его Settings → Region — **EU West**.
3. **Приложение:** **+ Create** → GitHub Repo → `fnovozhilov/tochno-smeshno`. Settings:
   - Source → Branch: **main**
   - Region: **EU West**
   - Healthcheck Path: `/health`
   - Restart Policy: On Failure
4. Variables приложения — см. таблицу в [DEPLOY.md](DEPLOY.md), столбец production. `BOT_TOKEN` вставляете сами, в чат не присылаете.
5. Settings → Networking → **Generate Domain**.
6. Проверка: `https://<домен>/health` → `{"ok":true,"env":"production"}`, в логах `webhook set`.

## 2. Бот @tochno_smeshno_bot в BotFather

1. `/newapp` → выбрать @tochno_smeshno_bot → название `Точно смешно` → описание → картинка 640×360 → GIF пропустить (`/empty`) → URL `https://<домен production>/` → короткое имя **`app`**.
2. `/setuserpic` — аватарка (мишень-смайл).
3. `/setdescription` и `/setabouttext` — по желанию.

## 3. Полная база анекдотов

1. Postgres (production) → Settings → Networking → включить публичный доступ (TCP Proxy). Variables → скопировать `DATABASE_PUBLIC_URL`.
2. В PowerShell в папке проекта:
   ```
   $env:DATABASE_URL="<DATABASE_PUBLIC_URL>"
   npm run import -- igorktech-anekdots "C:\путь\к\anekdots.json"
   ```
   Переменная из PowerShell главнее `.env`, поэтому `.env` менять не нужно. После импорта закройте окно терминала (переменная исчезнет).
3. Импорт: ~497 тыс. анекдотов. Затем сервер production сам размечает темы (5–15 минут).
4. **Обязательно выключите публичный доступ** к базе (TCP Proxy → удалить).
5. Проверка: в боте «⚙️ → Статистика» — раздел «База»: «Доступно к показу» ≈ 489 тыс., «Ждут разметки» исчезло.

## 4. Резервные копии

См. [BACKUP.md](BACKUP.md): бакет `backups` и сервис `backup` с расписанием `0 0 * * *`.

## 5. «Топ анекдот дня»

Сервис `daily-top` с расписанием `5 * * * *` — см. [DAILY_TOP.md](DAILY_TOP.md).

## 6. Как выкатывать изменения дальше

Теперь `main` = production: всё, что попадает в `main`, сразу уходит пользователям. Поэтому порядок меняется:

1. Новые изменения — в ветку **staging** (VS Code: имя ветки внизу слева → `staging`) → Commit → Sync.
2. Проверка в тестовом боте.
3. После проверки: переключиться на `main` → Source Control → `…` → Branch → **Merge…** → `staging` → Sync. Production обновится сам.
