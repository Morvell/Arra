# BUGFIX: Ошибка "Unexpected end of JSON input" при обновлении приоритета

## Дата: 18 октября 2025

## Проблема:

При попытке обновить приоритет задачи возникала ошибка:
```
Jira API request failed: 
{
  url: 'https://jira.tochka.com/rest/api/2/issue/SLR-1058',
  endpoint: '/rest/api/2/issue/SLR-1058',
  error: 'Unexpected end of JSON input'
}
```

**Причина:** 
- Jira API возвращает статус `204 No Content` при успешном обновлении задачи (без тела ответа)
- Код пытался распарсить пустой ответ как JSON: `await response.json()`
- Это вызывало ошибку `SyntaxError: Unexpected end of JSON input`

## Решение:

Обновлен метод `request()` в `jira-api.js` для корректной обработки пустых ответов:

### Было:
```javascript
if (!response.ok) {
  // обработка ошибок
}

const data = await response.json(); // ❌ Ошибка при пустом ответе!
return data;
```

### Стало:
```javascript
if (!response.ok) {
  // обработка ошибок
}

// Проверяем, есть ли контент в ответе
if (response.status === 204 || response.headers.get('content-length') === '0') {
  console.log(`Запрос успешен, контента нет (статус ${response.status})`);
  return null; // ✅ Возвращаем null для пустых ответов
}

// Проверяем, что ответ содержит JSON
const contentType = response.headers.get('content-type');
if (contentType && contentType.includes('application/json')) {
  const data = await response.json();
  return data;
} else {
  // Если не JSON, возвращаем текст
  const text = await response.text();
  return text || null;
}
```

## Что теперь работает:

### 1. Обновление приоритета (PUT /rest/api/2/issue/{key})
```
Статус: 204 No Content
Результат: return null ✅
```

### 2. Переход статуса (POST /rest/api/2/issue/{key}/transitions)
```
Статус: 204 No Content
Результат: return null ✅
```

### 3. Добавление комментария (POST /rest/api/2/issue/{key}/comment)
```
Статус: 201 Created
Content-Type: application/json
Результат: return { id: "...", ... } ✅
```

### 4. Получение данных (GET /rest/api/2/issue/{key})
```
Статус: 200 OK
Content-Type: application/json
Результат: return { key: "...", fields: {...} } ✅
```

## Логи до исправления:

```
Jira API запрос: https://jira.tochka.com/rest/api/2/issue/SLR-1058
Отправка запроса к /rest/api/2/issue/SLR-1058...
Ответ получен. Статус: 204
❌ Jira API request failed: Unexpected end of JSON input
```

## Логи после исправления:

```
Jira API запрос: https://jira.tochka.com/rest/api/2/issue/SLR-1058
Отправка запроса к /rest/api/2/issue/SLR-1058...
Ответ получен. Статус: 204
✅ Запрос успешен, контента нет (статус 204)
Изменение приоритета для SLR-1058: Низкий → Высокий
```

## Влияние:

### До исправления:
- ❌ Обновление приоритета - **не работало**
- ❌ Перевод в другой статус - **не работало**
- ❌ Добавление комментария - работало (возвращает JSON)
- ✅ Получение данных - работало

### После исправления:
- ✅ Обновление приоритета - **работает**
- ✅ Перевод в другой статус - **работает**
- ✅ Добавление комментария - работает
- ✅ Получение данных - работает

## Обработка различных случаев:

1. **Статус 204 No Content** → `return null`
2. **Content-Length: 0** → `return null`
3. **Content-Type: application/json** → `return await response.json()`
4. **Другой Content-Type** → `return await response.text()`
5. **Пустое тело** → `return null`

## Измененные файлы:

- ✅ `jira-api.js` - метод `request()` (строки 79-96)

## Тестирование:

### 1. Обновление приоритета:
```javascript
await jiraApi.updateIssuePriority('SLR-1058', '2');
// Было: ❌ Error: Unexpected end of JSON input
// Стало: ✅ null (успех)
```

### 2. Перевод статуса:
```javascript
await jiraApi.moveIssueToStatus('SLR-1058', 'Готово');
// Было: ❌ Error: Unexpected end of JSON input
// Стало: ✅ true (успех)
```

### 3. Добавление комментария:
```javascript
const comment = await jiraApi.addComment('SLR-1058', 'Тест');
// Было: ✅ { id: "123", ... }
// Стало: ✅ { id: "123", ... } (не изменилось)
```

## Совместимость:

✅ Обратная совместимость сохранена
✅ Методы, которые ожидают данные, получат `null` при пустом ответе
✅ Все существующие вызовы продолжат работать

## Версия:

Критическое исправление, не требует изменения версии (1.3.4)

---

**Теперь обновление приоритетов и переводы статусов работают корректно!** ✅

