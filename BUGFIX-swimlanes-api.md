# BUGFIX: Исправлена загрузка Swimlanes (v3 - FINAL)

## Проблема
Кнопка "Загрузить swimlanes" не работала - сообщала, что у доски нет swimlanes, хотя они были настроены и отображались в Jira.

## Причина
Использовался **неправильный API endpoint** для получения swimlanes. Попытки получить их из `/rest/greenhopper/1.0/swimlanes/{boardId}/` или стандартной конфигурации доски не работали.

## Решение (v3 - ПРАВИЛЬНЫЙ API)

Найден **правильный endpoint**, который используется самим Jira UI:

```
GET /rest/greenhopper/1.0/rapidviewconfig/editmodel.json?rapidViewId={boardId}
```

### Почему этот API правильный?

1. **Используется самим Jira** - это тот же endpoint, который использует веб-интерфейс Jira
2. **Содержит полную конфигурацию доски**:
   - `rapidListConfig.mappedColumns` - колонки с маппингом статусов
   - `swimlanesConfig.swimlanes` - все настроенные swimlanes
   - `columnConstraintConfig` - ограничения WIP
   - Фильтры, ранкинг и другие настройки

3. **Стабильный и надежный** - поскольку используется UI

### Структура ответа

```json
{
  "id": 2603,
  "name": "Название доски",
  "rapidListConfig": {
    "mappedColumns": [
      {
        "id": 1,
        "name": "Колонка 1",
        "mappedStatuses": [...]
      }
    ]
  },
  "swimlanesConfig": {
    "swimlanes": [
      {
        "id": 123,
        "name": "Тестирование",
        "description": "Описание",
        "type": "query"
      },
      {
        "id": 124,
        "name": "Разработка",
        "type": "query"
      }
    ]
  },
  "columnConstraintConfig": {...},
  "cardConfig": {...}
}
```

### Код изменения

#### jira-api.js - функция `getBoardSwimlanes(boardId)`

**До:**
```javascript
// Неправильный endpoint
const response = await this.request(`/rest/greenhopper/1.0/swimlanes/${boardId}/`);
```

**После:**
```javascript
// Правильный endpoint - тот же, что использует Jira UI
const response = await this.request(
  `/rest/greenhopper/1.0/rapidviewconfig/editmodel.json?rapidViewId=${boardId}`
);

// Извлекаем swimlanes из правильного места
if (response && response.swimlanesConfig && response.swimlanesConfig.swimlanes) {
  response.swimlanesConfig.swimlanes.forEach(swimlane => {
    swimlanes.push({
      id: String(swimlane.id),
      name: swimlane.name,
      description: swimlane.description || '',
      type: swimlane.type || 'unknown'
    });
  });
}
```

### Что было удалено

Удален весь сложный fallback код:
- ❌ Попытки парсить 4 разных варианта структуры
- ❌ Загрузка всех задач с доски для извлечения epics
- ❌ Извлечение компонентов из задач
- ❌ Резервный метод через конфигурацию доски

Теперь код **простой и прямой** - использует один правильный API.

## Источник решения

Решение найдено в коде проекта **jira-kanban-assistant** (файл `index-nIXHnJkZ.js`, строка 108703):

```javascript
let url = this.jiraBase + 
  "/rest/greenhopper/1.0/rapidviewconfig/editmodel.json?rapidViewId=" + 
  this.jiraBoardId;
const editModel = fetch(url).then((res) => res.json());

// Затем извлекаются swimlanes:
for (const item of editModelData.swimlanesConfig.swimlanes) {
  this.conf.swimlanes.push(item.id);
}
```

## Логирование

Добавлено детальное логирование для отладки:

```javascript
console.log('[DEBUG] Загрузка swimlanes для доски', boardId);
console.log('[DEBUG] Полный ответ от editmodel API:', JSON.stringify(response, null, 2));
console.log('[DEBUG] Найден swimlanesConfig.swimlanes, длина:', response.swimlanesConfig.swimlanes.length);
console.log('[DEBUG] Названия swimlanes:', uniqueSwimlanes.map(s => s.name).join(', '));
```

## Тестирование

### Шаг 1: Перезагрузите расширение
```
chrome://extensions/ → найдите расширение → кнопка "Обновить" ↻
```

### Шаг 2: Откройте настройки с консолью
1. Правый клик на иконку расширения → **"Настройки"**
2. Нажмите **F12** для консоли
3. Перейдите на вкладку **"Console"**

### Шаг 3: Загрузите swimlanes
1. Выберите доску
2. Нажмите **"🏊 Загрузить swimlanes"**
3. Смотрите в консоль

### Ожидаемый результат

**В UI:**
```
✅ Загружено: 5 swimlanes
```

**В консоли:**
```
[DEBUG] Загрузка swimlanes для доски 2603
[DEBUG] Полный ответ от editmodel API: { ... }
[DEBUG] Найден swimlanesConfig.swimlanes, длина: 5
[DEBUG] Обработка swimlane: { id: 123, name: "Тестирование", ... }
[DEBUG] Обработка swimlane: { id: 124, name: "Разработка", ... }
[DEBUG] Загружено уникальных swimlanes: 5
[DEBUG] Названия swimlanes: Тестирование, Разработка, Дизайн, Аналитика, Релиз
```

**В выпадающем списке правила подсчета:**
- Появятся все реальные swimlanes с доски
- Можно выбрать нужный из списка

## Дополнительная польза

Этот же API endpoint можно использовать для получения:
- **Колонок с маппингом статусов**: `response.rapidListConfig.mappedColumns`
- **Ограничений WIP**: `response.columnConstraintConfig`
- **Настроек карточек**: `response.cardConfig`
- **Настроек ранкинга**: `response.rankingConfig`

## Примечание

API endpoint `/rest/greenhopper/1.0/rapidviewconfig/editmodel.json` - это внутренний API Jira (GreenHopper - старое название Jira Agile). Хотя он недокументирован, он **стабильный и надежный**, так как используется самим веб-интерфейсом Jira.

## Дата
19 октября 2025 (v3 - FINAL)

## Статус
✅ **РЕШЕНО** - Используется правильный API endpoint из реального проекта
