# Развёртывание в Railway

Две среды в одном проекте: **staging** (ветка `staging`, бот @tochno_smeshno_test_bot) и **production** (ветка `main`, бот @tochno_smeshno_bot). Запуск production — в [PRODUCTION.md](PRODUCTION.md), резервные копии — в [BACKUP.md](BACKUP.md), рассылка «Топ анекдот дня» (сервис `daily-top` в каждой среде) — в [DAILY_TOP.md](DAILY_TOP.md).

## Настройки сервиса приложения (Settings)

Файл `railway.json` больше не используется: Railway объявил его устаревшим (новые сервисы его не читают, старые — до 01.01.2027). Всё задаётся в интерфейсе:

| Настройка | Значение |
|---|---|
| Source → Branch | `staging` или `main` |
| Build / Start command | пусто (Railway сам берёт `npm run build` и `npm start` из package.json) |
| Healthcheck Path | `/health` |
| Restart Policy | On Failure |
| Region | EU West |
| Networking | Generate Domain |

## Переменные сервиса

| Переменная | staging | production | Откуда |
|---|---|---|---|
| `APP_ENV` | `staging` | `production` | вручную |
| `BOT_TOKEN` | токен @tochno_smeshno_test_bot | токен @tochno_smeshno_bot | @BotFather (секрет) |
| `BOT_USERNAME` | `tochno_smeshno_test_bot` | `tochno_smeshno_bot` | вручную |
| `MINIAPP_SHORT_NAME` | `app` | `app` | как в /newapp у BotFather |
| `ADMIN_TELEGRAM_IDS` | `449335755` | `449335755` | вручную |
| `MODERATOR_TELEGRAM_IDS` | по желанию | по желанию | вручную, через запятую |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` | `${{Postgres.DATABASE_URL}}` | ссылка на сервис Postgres своей среды |

`PORT` и `RAILWAY_PUBLIC_DOMAIN` Railway подставляет сам. Адрес Mini App, кнопку меню и вебхук бота сервер настраивает при запуске.

## Как понять, что всё работает

1. В логах деплоя есть строки `server started` и `webhook set`.
2. `https://<домен>/health` отвечает `{"ok":true,"env":"production"}` (или `staging`).
3. В боте `/start` → «Открыть» показывает ленту.

## Частые проблемы

- **Деплой упал на старте с «Ошибка в переменных окружения»** — не задана переменная из таблицы.
- **Бот не отвечает на /start** — нет публичного домена (Settings → Networking → Generate Domain) или в логах нет `webhook set`.
- **«Ошибка входа (401)»** — в `BOT_TOKEN` токен другого бота.
- **Ссылки «Поделиться» открывают «приложение не найдено»** — у бота не создан Mini App с коротким именем `app` (BotFather → /newapp).
