# Оптимизация v1.4.1 - Фильтрация по Swimlane через JQL

## Проблема

При проверке правил подсчета задач по swimlanes происходило следующее:

1. Загружались все задачи с доски с фильтром только по статусам:
   ```
   /rest/agile/1.0/board/2603/issue?jql=status IN ("Анализ","Ожидание тест-кейсов",...)
   ```

2. Затем в памяти JavaScript фильтровались задачи по swimlane:
   - Для каждой задачи вызывался метод `_isIssueInSwimlane()`
   - Проверялось соответствие задачи swimlane query через парсинг JQL в памяти

**Результат:** Избыточная загрузка данных и лишняя фильтрация в памяти.

### Пример

Для swimlane "Ошибки" с query `type = Ошибка`:
- **Раньше:** Загружали 50-100+ задач, затем фильтровали в памяти
- **Теперь:** Загружаем сразу нужные задачи через JQL

## Решение

### 1. Обновлен метод `getBoardIssues()` в `jira-api.js`

Добавлен параметр `swimlaneQuery` для включения фильтра в JQL запрос:

```javascript
async getBoardIssues(boardId, expandChangelog = true, statusNames = null, swimlaneQuery = null)
```

**Формирование JQL:**
```javascript
const jqlConditions = [];

// Добавляем фильтр по статусам
if (statusNames && statusNames.length > 0) {
  jqlConditions.push(`status IN (${statusJql})`);
}

// Добавляем фильтр по swimlane query
if (swimlaneQuery && swimlaneQuery.trim()) {
  jqlConditions.push(`(${cleanQuery})`);
}

const jqlParam = jqlConditions.length > 0 ? `&jql=${jqlConditions.join(' AND ')}` : '';
```

**Пример результата:**
```
/rest/agile/1.0/board/2603/issue?jql=status IN ("Анализ",...) AND (type = Ошибка)
```

### 2. Обновлена логика в `background.js` и `swimlane-monitor.js`

При проверке правил подсчета:

```javascript
// Ищем swimlane query для оптимизации
let swimlaneQuery = null;
if (swimlanesConfig && rule.swimlaneName) {
  const swimlane = swimlanesConfig.find(s => 
    s.name.toLowerCase() === rule.swimlaneName.toLowerCase()
  );
  
  if (swimlane && swimlane.query) {
    swimlaneQuery = swimlane.query;
    console.log(`[COUNT] Найден query для swimlane "${rule.swimlaneName}": ${swimlaneQuery}`);
  }
}

// Загружаем задачи с фильтром
const issues = await jiraApi.getBoardIssues(boardId, false, statusNamesArray, swimlaneQuery);
```

### 3. Оптимизирован метод `countIssuesInSwimlaneColumns()`

Добавлен параметр `alreadyFilteredBySwimlane` для пропуска фильтрации в памяти:

```javascript
static countIssuesInSwimlaneColumns(
  issues, 
  swimlaneName, 
  columnNames, 
  columnToStatuses, 
  swimlanesConfig = null, 
  alreadyFilteredBySwimlane = false
)
```

**Логика:**
```javascript
// Фильтр по swimlane (пропускаем если уже отфильтровано через JQL)
if (swimlaneName && !alreadyFilteredBySwimlane) {
  // Фильтрация в памяти
  // ...
} else if (swimlaneName && alreadyFilteredBySwimlane) {
  console.log(`[SWIMLANE] ⚡ Фильтрация пропущена (уже отфильтровано через JQL)`);
}
```

## Результаты

### До оптимизации

```
[COUNT] Загрузка задач для статусов: [Анализ, Ожидание тест-кейсов, ...]
[COUNT] Загружено задач: 87
[SWIMLANE] Подсчет задач: swimlane="Ошибки", колонки=[...]
[SWIMLANE] Всего задач для проверки: 87
[SWIMLANE] Начинаем фильтрацию по swimlane "Ошибки"...
[SWIMLANE] Проверка 87 задач по query...
[SWIMLANE] Найдено задач в swimlane "Ошибки": 12
```

### После оптимизации

```
[COUNT] Найден query для swimlane "Ошибки": type = Ошибка
[COUNT] Полный JQL: status IN ("Анализ",...) AND (type = Ошибка)
[COUNT] Загружено задач: 12 ⚡ (с оптимизацией через JQL)
[SWIMLANE] Подсчет задач: swimlane="Ошибки", колонки=[...]
[SWIMLANE] ⚡ Оптимизация: задачи уже отфильтрованы по swimlane через JQL
[SWIMLANE] ⚡ Фильтрация пропущена (уже отфильтровано через JQL)
[SWIMLANE] Итоговый результат: 12 задач
```

## Преимущества

1. **Меньше данных от API:** Вместо 87 задач загружается только 12
2. **Экономия трафика:** Уменьшение объема передаваемых данных в ~7 раз
3. **Быстрее обработка:** Нет необходимости парсить и проверять JQL в памяти
4. **Меньше нагрузка на Jira:** API делает фильтрацию на стороне сервера

## Совместимость

### Обратная совместимость

Оптимизация работает только для swimlanes с `query`:
- Если у swimlane есть query → используется оптимизация через JQL
- Если query нет → используется старая логика фильтрации в памяти

### Field-based swimlanes

Для swimlanes на основе полей (без query) фильтрация продолжает работать в памяти как раньше.

## Затронутые файлы

1. **jira-api.js** - добавлен параметр `swimlaneQuery` в `getBoardIssues()`
2. **background.js** - поиск и передача swimlane query при загрузке задач
3. **swimlane-monitor.js** - поиск swimlane query и пропуск фильтрации в памяти

## Дальнейшие улучшения

1. Кэширование swimlane queries для избежания повторного поиска
2. Оптимизация для field-based swimlanes (конвертация в JQL если возможно)
3. Батчинг запросов для нескольких swimlanes на одной доске

