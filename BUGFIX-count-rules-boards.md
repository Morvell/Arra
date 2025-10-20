# Исправление: Новая доска не появляется в правилах подсчета

## Дата: 18 октября 2025

## Проблема

После добавления новой доски и загрузки для неё колонок, при создании правила подсчета в выпадающем списке досок новая доска не появлялась или отображалась с пустым ID.

### Воспроизведение:

1. Нажать "➕ Добавить доску"
2. Ввести ID доски (например, `3456`)
3. Ввести название (например, "Проектная доска")
4. Нажать "🔄 Загрузить колонки"
5. Нажать "➕ Добавить правило подсчета"
6. ❌ В выпадающем списке "Доска" новая доска отображается как "(ID: )" или с пустым названием

## Причина

Глобальная переменная `boards` не синхронизировалась с актуальными данными из UI-полей. При добавлении новой доски создавался объект с пустым ID:

```javascript
const newBoard = {
  id: '',  // пустая строка!
  name: 'Новая доска',
  isDefault: false
};
```

Когда пользователь вводил ID и название в поля, эти изменения оставались только в DOM, но не обновлялись в массиве `boards`. 

При создании правила подсчета функция `addCountRuleToUI()` использовала старые данные из массива `boards`:

```javascript
// Старый код
function addCountRuleToUI(countRule = null) {
  // boards[0].id = '' - пустая строка!
  const boardId = countRule?.boardId || (boards.length > 0 ? boards[0].id : '');
  // ...
}
```

## Решение

### 1. Создана функция синхронизации

Добавлена функция `syncBoardsFromUI()`, которая читает актуальные данные из DOM и обновляет массив `boards`:

```javascript
/**
 * Синхронизирует массив boards с актуальными данными из UI
 */
function syncBoardsFromUI() {
  const boardElements = document.querySelectorAll('.board-item');
  
  boardElements.forEach((boardElement, index) => {
    const id = boardElement.querySelector('.board-id-input').value.trim();
    const name = boardElement.querySelector('.board-name-input').value.trim();
    const isDefault = boardElement.querySelector('.board-default-checkbox').checked;
    
    if (boards[index]) {
      boards[index].id = id;
      boards[index].name = name || `Доска ${id}`;
      boards[index].isDefault = isDefault;
    }
  });
}
```

### 2. Синхронизация вызывается в ключевых местах

#### A. При добавлении правила подсчета:

```javascript
function addCountRuleToUI(countRule = null) {
  // Сначала синхронизируем массив boards с актуальными данными из UI
  syncBoardsFromUI();
  
  // Теперь boards содержит актуальные данные!
  const boardId = countRule?.boardId || (boards.length > 0 ? boards[0].id : '');
  // ...
}
```

#### B. После загрузки колонок:

```javascript
async function loadBoardColumnsForBoard(boardId, statusElement) {
  // ...
  if (response.success && response.columns) {
    // ...
    
    // Синхронизируем актуальные данные досок из UI
    syncBoardsFromUI();
    
    // Обновляем списки досок во всех правилах подсчета
    updateAllCountRulesBoards();
  }
}
```

#### C. После загрузки swimlanes:

```javascript
async function loadBoardSwimlanes(boardId, statusElement) {
  // ...
  if (response.success) {
    // ...
    
    // Синхронизируем актуальные данные досок из UI
    syncBoardsFromUI();
    
    // Обновляем списки досок во всех правилах подсчета
    updateAllCountRulesBoards();
  }
}
```

#### D. При обновлении списков досок в правилах:

```javascript
function updateAllCountRulesBoards() {
  // Сначала синхронизируем данные
  syncBoardsFromUI();
  
  // Теперь обновляем UI с актуальными данными
  const countRuleElements = document.querySelectorAll('.count-rule-item');
  countRuleElements.forEach(ruleElement => {
    // ...
    boardSelect.innerHTML = boards.map(board => `
      <option value="${board.id}">
        ${board.name || 'Доска ' + board.id} (ID: ${board.id})
      </option>
    `).join('');
  });
}
```

## Затронутые файлы

- `options.js`:
  - Добавлена функция `syncBoardsFromUI()`
  - Обновлена функция `addCountRuleToUI()`
  - Обновлена функция `updateAllCountRulesBoards()`
  - Обновлена функция `loadBoardColumnsForBoard()`
  - Обновлена функция `loadBoardSwimlanes()`

## Тестирование

После исправления:

### Сценарий 1: Добавление новой доски

1. ✅ Нажать "➕ Добавить доску"
2. ✅ Ввести ID доски: `3456`
3. ✅ Ввести название: "Проектная доска"
4. ✅ Нажать "🔄 Загрузить колонки"
5. ✅ Нажать "➕ Добавить правило подсчета"
6. ✅ В выпадающем списке "Доска" отображается: "Проектная доска (ID: 3456)"

### Сценарий 2: Редактирование существующей доски

1. ✅ Изменить ID существующей доски
2. ✅ Изменить название существующей доски
3. ✅ Нажать "➕ Добавить правило подсчета"
4. ✅ В списке досок отображаются актуальные данные

### Сценарий 3: Обновление существующих правил

1. ✅ Добавить правило подсчета для доски A
2. ✅ Изменить название доски A
3. ✅ Загрузить колонки для доски A
4. ✅ Выпадающий список в существующем правиле обновляется с новым названием

## Дополнительные улучшения

### Защита от пустых названий

В функции `updateAllCountRulesBoards()` добавлена защита от пустых названий:

```javascript
boardSelect.innerHTML = boards.map(board => `
  <option value="${board.id}">
    ${board.name || 'Доска ' + board.id} (ID: ${board.id})
  </option>
`).join('');
```

Если название не указано, отображается: "Доска 3456 (ID: 3456)"

## Обратная совместимость

✅ Все существующие функции продолжают работать
✅ Сохраненные настройки не затронуты
✅ Правила приоритетов работают корректно
✅ Правила подсчета работают корректно

## Связанные исправления

- BUGFIX-board-loading.md - Исправление загрузки колонок для новых досок

## Рекомендации для дальнейшей разработки

Для избежания подобных проблем в будущем рекомендуется:

1. **Использовать реактивность**: При изменении полей ввода автоматически обновлять массив `boards`
2. **Централизовать состояние**: Использовать единый источник истины (либо DOM, либо JS-объект)
3. **Валидация**: Добавить валидацию полей перед сохранением

Пример реактивного подхода:

```javascript
// Добавить обработчики на поля ввода
const boardIdInput = boardElement.querySelector('.board-id-input');
boardIdInput.addEventListener('input', (e) => {
  syncBoardsFromUI();
  updateAllCountRulesBoards();
});
```

Это обеспечит автоматическое обновление всех зависимых компонентов при изменении данных.

---

**Версия**: 1.5.0  
**Статус**: Исправлено  
**Приоритет**: High

