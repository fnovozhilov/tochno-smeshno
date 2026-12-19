# Развёртывание в Railway (staging)

## Переменные сервиса

| Переменная | staging | Откуда |
|---|---|---|
| `APP_ENV` | `staging` | вручную |
| `BOT_TOKEN` | токен @tochno_smeshno_test_bot | @BotFather (секрет) |
| `BOT_USERNAME` | `tochno_smeshno_test_bot` | вручную |
| `ADMIN_TELEGRAM_IDS` | `449335755` | вручную |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` | ссылка на сервис Postgres |

`PORT` и `RAILWAY_PUBLIC_DOMAIN` Railway подставляет сам. Адрес Mini App и вебхук бота сервер настраивает при запуске.

## Как понять, что всё работает

1. В логах деплоя есть строки `server started` и `webhook set`.
2. `https://<домен>/health` отвечает `{"ok":true,"env":"staging"}`.
3. В тестовом боте `/start` → «Открыть» показывает экран «Каркас работает» с ролями `client, admin`.

## Частые проблемы

- **Деплой упал на старте с «Ошибка в переменных окружения»** — не задана переменная из таблицы.
- **Бот не отвечает на /start** — нет публичного домена (Settings → Networking → Generate Domain) или в логах нет `webhook set`.
- **«Ошибка входа (401)»** — в `BOT_TOKEN` токен другого бота.
