# Исправление: Ошибка при загрузке колонок для новой доски

## Дата: 18 октября 2025

## Проблема

При добавлении новой доски и попытке загрузить колонки появлялась ошибка:
```
❌ Укажите URL Jira и ID доски
```

Даже если ID был введен в поле.

## Причина

При добавлении новой доски объект создавался с пустым ID:
```javascript
const newBoard = {
  id: '',  // пустой ID
  name: 'Новая доска',
  isDefault: false
};
```

Обработчики кнопок "Загрузить колонки" и "Загрузить swimlanes" получали значение из объекта доски (`board.id`), которое было пустой строкой, а не актуальное значение из input поля.

```javascript
// Старый код (не работал)
loadColumnsBtn.addEventListener('click', () => loadBoardColumnsForBoard(board.id));
// board.id = '' - пустая строка!
```

## Решение

### 1. Изменена структура идентификаторов

Вместо использования `board.id` для внутренних идентификаторов DOM элементов теперь используется индекс доски:

```javascript
// Было:
<div class="board-status" id="board-status-${board.id}"></div>

// Стало:
<div class="board-status" id="board-status-${index}"></div>
```

### 2. Обработчики читают актуальное значение

Обработчики кнопок теперь читают актуальное значение из input поля:

```javascript
const loadColumnsBtn = boardElement.querySelector('.btn-load-columns');
loadColumnsBtn.addEventListener('click', () => {
  // Читаем актуальное значение ID из input поля
  const actualBoardId = boardElement.querySelector('.board-id-input').value.trim();
  const statusElement = document.getElementById(`board-status-${index}`);
  
  if (actualBoardId) {
    loadBoardColumnsForBoard(actualBoardId, statusElement);
  } else {
    showStatusInline(statusElement, 'error', '❌ Сначала укажите ID доски');
  }
});
```

### 3. Обновлены сигнатуры функций

Функции теперь принимают `statusElement` как параметр:

```javascript
// Было:
async function loadBoardColumnsForBoard(boardId) {
  const statusElement = document.getElementById(`board-status-${boardId}`);
  // ...
}

// Стало:
async function loadBoardColumnsForBoard(boardId, statusElement) {
  // statusElement передается напрямую
  // ...
}
```

### 4. Обновлена функция удаления доски

Вместо поиска доски по ID теперь используется индекс:

```javascript
// Было:
function removeBoard(boardId) {
  const index = boards.findIndex(b => b.id === boardId);
  // ...
}

// Стало:
function removeBoardByIndex(index) {
  if (index >= 0 && index < boards.length) {
    // ...
  }
}
```

## Затронутые файлы

- `options.js` - функции `updateBoardsUI()`, `removeBoardByIndex()`, `loadBoardColumnsForBoard()`, `loadBoardSwimlanes()`

## Тестирование

После исправления:

1. ✅ Добавление новой доски
2. ✅ Ввод ID доски в поле
3. ✅ Нажатие "Загрузить колонки" - колонки загружаются успешно
4. ✅ Нажатие "Загрузить swimlanes" - swimlanes загружаются успешно
5. ✅ Отображение статуса загрузки в правильном месте
6. ✅ Удаление досок работает корректно

## Обратная совместимость

Изменения не влияют на:
- Сохраненные настройки
- Существующие доски
- Правила мониторинга
- Правила подсчета

Все существующие функции продолжают работать корректно.

---

**Версия**: 1.5.0  
**Статус**: Исправлено  
**Приоритет**: High

