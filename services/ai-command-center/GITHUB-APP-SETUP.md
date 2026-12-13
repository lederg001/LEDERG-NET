# Подключение LEDERG NET через GitHub App

GitHub App заменяет постоянный пользовательский токен для серверных операций AI Factory. Отдельные аккаунты, автоматическая регистрация и чтение кодов подтверждения не нужны: приложение устанавливается в рамках существующего GitHub-аккаунта владельца.

## 1. Создать приложение

Открой [GitHub → New GitHub App](https://github.com/settings/apps/new).

- GitHub App name: `LEDERG NET Storage` (или другое свободное имя).
- Homepage URL: `https://lederg-net.cc.cd`.
- Webhook: отключить — текущей интеграции входящие webhook-события не требуются.
- Where can this GitHub App be installed: **Only on this account**.

В разделе **Repository permissions** установи ровно:

| Permission | Access |
|---|---|
| Contents | Read and write |
| Pull requests | Read and write |
| Metadata | Read-only (обязательное базовое право) |

Не добавляй Administration, Actions, Workflows, Secrets, Members или права организации.

Создай приложение.

## 2. Установить только на LEDERG-NET

На странице созданного приложения нажми **Install App** и выбери только репозиторий:

`lederg001/LEDERG-NET`

Не выбирай все репозитории. После установки открой страницу установленного приложения: GitHub URL содержит Installation ID. App ID отображается в настройках самого GitHub App.

## 3. Создать private key

В настройках GitHub App открой **Private keys → Generate a private key** и скачай PEM-файл.

Private key — главный секрет приложения. Не загружай его в репозиторий, не отправляй в LEDERG MAIL и не включай в сообщения AI-команде.

## 4. Подключить в LEDERG NET

Открой админ-панель LEDERG NET → AI FACTORY → **ПОДКЛЮЧЕНИЕ GITHUB**.

В форме GitHub App укажи:

1. App ID.
2. Installation ID.
3. Содержимое скачанного PEM-файла целиком, включая строки BEGIN/END.

Нажми **ПРОВЕРИТЬ И ПОДКЛЮЧИТЬ GITHUB APP**. Worker проверит подпись JWT, Installation ID, доступ к точному репозиторию и выданные права. Private key будет зашифрован через `FACTORY_VAULT_KEY`, а сам PEM удалится из браузерного поля после отправки.

## 5. Как работает доступ

- При подключении запрашивается installation token только для `LEDERG-NET`.
- Токен ограничен `Contents: write` и `Pull requests: write`; GitHub автоматически добавляет только обязательный Metadata read.
- Installation token действует около одного часа. Worker кеширует его в зашифрованном виде и автоматически получает новый перед истечением срока.
- AI Factory использует этот доступ для чтения репозитория, хранения предлагаемых файлов в отдельной ветке, коммитов и создания Pull Request.
- PR не сливается автоматически в `main`. Публикация остаётся подтверждаемым действием владельца.
- Старый PAT после успешного подключения GitHub App удаляется из AI Factory. Отключение стирает App-конфигурацию и кешированный installation token.

Документация GitHub:
- [Installation access tokens](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)
- [Choosing GitHub App permissions](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app)
- [Repository contents API](https://docs.github.com/en/rest/repos/contents)

## Важное разделение

Эта интеграция переводит Git-операции AI Factory на GitHub App. Отдельные операции загрузки файлов через LEDERG CORE (старый `GITHUB_TOKEN` Worker secret) в этой версии пока не мигрируются и не меняются. Их нужно переключить отдельным этапом, после чего старый Core token можно безопасно отозвать. До этого существующая загрузка пользовательских файлов продолжает работать по прежнему контуру.
