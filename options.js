// Options page script

// SVG иконки приоритетов (в стиле Jira)
const PRIORITY_SVG = {
  // Английские названия
  'Highest': '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 2L12 6H9V8H7V6H4L8 2Z" fill="#DE350B"/><path d="M8 8L12 12H9V14H7V12H4L8 8Z" fill="#DE350B"/></svg>',
  'High': '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 3L12 7H9V13H7V7H4L8 3Z" fill="#FF5630"/></svg>',
  'Medium': '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7H13V9H3V7Z" fill="#FF991F"/></svg>',
  'Low': '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 13L4 9H7V3H9V9H12L8 13Z" fill="#00875A"/></svg>',
  'Lowest': '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 6L4 2H7V0H9V2H12L8 6Z" fill="#0065FF"/><path d="M8 14L4 10H7V8H9V10H12L8 14Z" fill="#0065FF"/></svg>',
  // Русские названия
  'Критический': '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 2L12 6H9V8H7V6H4L8 2Z" fill="#DE350B"/><path d="M8 8L12 12H9V14H7V12H4L8 8Z" fill="#DE350B"/></svg>',
  'Критичный': '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 2L12 6H9V8H7V6H4L8 2Z" fill="#DE350B"/><path d="M8 8L12 12H9V14H7V12H4L8 8Z" fill="#DE350B"/></svg>',
  'Высокий': '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 3L12 7H9V13H7V7H4L8 3Z" fill="#FF5630"/></svg>',
  'Средний': '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7H13V9H3V7Z" fill="#FF991F"/></svg>',
  'Низкий': '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 13L4 9H7V3H9V9H12L8 13Z" fill="#00875A"/></svg>',
  'Тривиальный': '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 6L4 2H7V0H9V2H12L8 6Z" fill="#0065FF"/><path d="M8 14L4 10H7V8H9V10H12L8 14Z" fill="#0065FF"/></svg>',
  'Минимальный': '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 6L4 2H7V0H9V2H12L8 6Z" fill="#0065FF"/><path d="M8 14L4 10H7V8H9V10H12L8 14Z" fill="#0065FF"/></svg>'
};

// Приоритеты Jira с иконками (будут заменены на реальные из Jira при загрузке)
let PRIORITIES = [
  { id: '1', name: 'Highest', color: '#DE350B' },
  { id: '2', name: 'High', color: '#FF5630' },
  { id: '3', name: 'Medium', color: '#FF991F' },
  { id: '4', name: 'Low', color: '#00875A' },
  { id: '5', name: 'Lowest', color: '#0065FF' }
];

// Получить HTML с иконкой приоритета (ОТКЛЮЧЕНО)
function getPriorityIconHtml(priorityName) {
  // Иконки отключены, возвращаем пустую строку
  return '';
}

// Получить data URL для SVG иконки (ОТКЛЮЧЕНО)
function getPriorityIconDataUrl(priorityName) {
  // Иконки отключены
  return '';
}

// Единицы времени
const TIME_UNITS = [
  { value: 'minutes', label: 'минут' },
  { value: 'hours', label: 'часов' },
  { value: 'days', label: 'дней' }
];

let ruleIdCounter = 0;
let boardColumns = []; // Хранилище для колонок доски
let boardStatuses = {}; // Хранилище для статусов по колонкам {columnName: [statuses]}

// Инициализация при загрузке страницы
document.addEventListener('DOMContentLoaded', async function() {
  await loadSettings();
  initializeEventListeners();
});

/**
 * Загружает сохраненные настройки
 */
async function loadSettings() {
  const result = await chrome.storage.sync.get(['settings', 'boardColumns', 'boardStatuses', 'priorities']);
  
  if (result.settings) {
    // Загружаем основные настройки
    document.getElementById('jiraUrl').value = result.settings.jiraUrl || 'https://jira.tochka.com/';
    document.getElementById('boardId').value = result.settings.boardId || '2358';
    
    // Загружаем настройки мониторинга
    const checkMode = result.settings.checkMode || 'auto';
    const checkInterval = result.settings.checkInterval || 15;
    
    document.getElementById('checkMode').value = checkMode;
    document.getElementById('checkInterval').value = checkInterval;
    
    // Показываем/скрываем поле интервала в зависимости от режима
    toggleCheckIntervalVisibility(checkMode);
    
    // Загружаем сохраненные колонки, если есть
    if (result.boardColumns && result.boardColumns.length > 0) {
      boardColumns = result.boardColumns;
      console.log('Загружены сохраненные колонки:', boardColumns.length);
      showStatusMini('columnsStatus', 'success', `✅ Загружено: ${boardColumns.length} колонок`);
    }
    
    // Загружаем сохраненные статусы, если есть
    if (result.boardStatuses) {
      boardStatuses = result.boardStatuses;
      console.log('Загружены сохраненные статусы');
    }
    
    // Загружаем сохраненные приоритеты, если есть
    if (result.priorities && result.priorities.length > 0) {
      PRIORITIES = result.priorities;
      console.log('Загружены сохраненные приоритеты:', PRIORITIES.length);
      showStatusMini('prioritiesStatus', 'success', `✅ Загружено: ${PRIORITIES.length} приоритетов (${PRIORITIES.map(p => p.name).join(', ')})`);
    }
    
    // Загружаем правила
    const rules = result.settings.rules || [];
    rules.forEach(rule => addRuleToUI(rule));
  }
  
  // Если нет правил, добавляем одно пустое
  if (document.querySelectorAll('.rule-item').length === 0) {
    addRuleToUI();
  }
}

/**
 * Инициализирует обработчики событий
 */
function initializeEventListeners() {
  document.getElementById('addRule').addEventListener('click', () => addRuleToUI());
  document.getElementById('saveSettings').addEventListener('click', saveSettings);
  document.getElementById('resetSettings').addEventListener('click', resetSettings);
  document.getElementById('testConnection').addEventListener('click', testConnection);
  document.getElementById('loadColumnsBtn').addEventListener('click', loadBoardColumns);
  document.getElementById('loadPrioritiesBtn').addEventListener('click', loadJiraPriorities);
  
  // Обработчик изменения режима проверки
  document.getElementById('checkMode').addEventListener('change', (e) => {
    toggleCheckIntervalVisibility(e.target.value);
  });
}

/**
 * Показывает/скрывает поле интервала проверки
 */
function toggleCheckIntervalVisibility(checkMode) {
  const intervalGroup = document.getElementById('checkIntervalGroup');
  if (checkMode === 'manual') {
    intervalGroup.style.display = 'none';
  } else {
    intervalGroup.style.display = 'block';
  }
}

/**
 * Добавляет правило в UI
 */
function addRuleToUI(rule = null) {
  const ruleId = ruleIdCounter++;
  const rulesContainer = document.getElementById('rulesContainer');
  
  const ruleElement = document.createElement('div');
  ruleElement.className = 'rule-item';
  ruleElement.dataset.ruleId = ruleId;
  
  const ruleType = rule?.ruleType || 'standard';
  const columnName = rule?.columnName || '';
  const sourceStatus = rule?.sourceStatus || '';
  const sourcePriority = rule?.sourcePriority || ''; // Начальный приоритет для фильтрации
  const maxTime = rule?.maxTime || '';
  const timeUnit = rule?.timeUnit || 'hours';
  const actionType = rule?.actionType || 'priority'; // 'priority', 'status', 'both'
  const targetStatus = rule?.targetStatus || '';
  const targetPriority = rule?.targetPriority || 'High';
  const steps = rule?.steps || [];
  
  // Получаем статусы для выбранной колонки
  const columnStatuses = columnName && boardStatuses[columnName] ? boardStatuses[columnName] : [];
  
  ruleElement.innerHTML = `
    <div class="rule-header">
      <h4>Правило ${rulesContainer.children.length + 1}</h4>
      <button class="btn-icon btn-remove" data-rule-id="${ruleId}" title="Удалить правило">
        🗑️
      </button>
    </div>
    
    <div class="rule-fields">
      <div class="form-group">
        <label>Тип правила:</label>
        <select class="rule-type">
          <option value="standard" ${ruleType === 'standard' ? 'selected' : ''}>Стандартное</option>
          <option value="priority-chain" ${ruleType === 'priority-chain' ? 'selected' : ''}>Цепочка приоритетов</option>
        </select>
        <small>Цепочка позволяет последовательно повышать приоритет</small>
      </div>
      
      <div class="form-group">
        <label>Колонка:</label>
        <select class="rule-column">
          <option value="">Выберите колонку...</option>
          ${boardColumns.map(col => `
            <option value="${col.name}" ${col.name === columnName ? 'selected' : ''}>
              ${col.name}
            </option>
          `).join('')}
        </select>
        ${boardColumns.length === 0 ? '<small class="column-hint">Сначала загрузите колонки, нажав кнопку "🔄 Загрузить колонки" выше</small>' : ''}
      </div>
      
      <div class="form-group">
        <label>Начальный статус (необязательно):</label>
        <select class="rule-source-status">
          <option value="">Любой статус в колонке</option>
          ${columnStatuses.map(status => `
            <option value="${status.name}" ${status.name === sourceStatus ? 'selected' : ''}>
              ${status.name}
            </option>
          `).join('')}
        </select>
        <small>Если не указан, правило применяется ко всем статусам в колонке</small>
      </div>
      
      <div class="form-group">
        <label>Начальный приоритет (необязательно):</label>
        <div class="custom-select rule-source-priority" data-value="${sourcePriority || ''}">
          <div class="custom-select-trigger">
            <span>${sourcePriority || 'Любой приоритет'}</span>
            <span class="arrow">▼</span>
          </div>
          <div class="custom-select-options">
            <div class="custom-select-option" data-value="">
              <span>Любой приоритет</span>
            </div>
            ${PRIORITIES.map(priority => `
              <div class="custom-select-option ${priority.name === sourcePriority ? 'selected' : ''}" data-value="${priority.name}">
                <span>${priority.name}</span>
              </div>
            `).join('')}
          </div>
        </div>
        <small>Правило сработает только для задач с этим приоритетом</small>
      </div>
      
      <div class="form-row">
        <div class="form-group">
          <label>Максимальное время:</label>
          <input 
            type="number" 
            class="rule-time" 
            placeholder="48"
            min="1"
            value="${maxTime}"
          >
        </div>
        
        <div class="form-group">
          <label>Единица:</label>
          <select class="rule-unit">
            ${TIME_UNITS.map(unit => `
              <option value="${unit.value}" ${timeUnit === unit.value ? 'selected' : ''}>
                ${unit.label}
              </option>
            `).join('')}
          </select>
        </div>
      </div>
      
      <div class="form-group">
        <label>Действие:</label>
        <select class="rule-action-type">
          <option value="priority" ${actionType === 'priority' ? 'selected' : ''}>Повысить приоритет</option>
          <option value="status" ${actionType === 'status' ? 'selected' : ''}>Переместить в статус</option>
          <option value="both" ${actionType === 'both' ? 'selected' : ''}>Оба действия</option>
        </select>
      </div>
      
      <div class="form-group rule-priority-group" style="display: ${actionType === 'priority' || actionType === 'both' ? 'block' : 'none'}">
        <label>Целевой приоритет:</label>
        <div class="custom-select rule-priority" data-value="${targetPriority}">
          <div class="custom-select-trigger">
            <span>${targetPriority}</span>
            <span class="arrow">▼</span>
          </div>
          <div class="custom-select-options">
            ${PRIORITIES.map(priority => `
              <div class="custom-select-option ${priority.name === targetPriority ? 'selected' : ''}" data-value="${priority.name}">
                <span>${priority.name}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
      
      <div class="form-group rule-status-group" style="display: ${actionType === 'status' || actionType === 'both' ? 'block' : 'none'}">
        <label>Целевой статус:</label>
        <select class="rule-target-status">
          <option value="">Выберите статус...</option>
          ${columnStatuses.map(status => `
            <option value="${status.name}" ${status.name === targetStatus ? 'selected' : ''}>
              ${status.name}
            </option>
          `).join('')}
        </select>
      </div>
      
      <div class="chain-steps-container" style="display: ${ruleType === 'priority-chain' ? 'block' : 'none'}">
        <label>Шаги цепочки:</label>
        <div class="chain-steps-list">
          <!-- Шаги добавляются динамически -->
        </div>
        <button type="button" class="btn-add-step btn btn-secondary">+ Добавить шаг</button>
      </div>
    </div>
  `;
  
  rulesContainer.appendChild(ruleElement);
  
  // Добавляем обработчик удаления
  const removeBtn = ruleElement.querySelector('.btn-remove');
  removeBtn.addEventListener('click', () => removeRule(ruleId));
  
  // Добавляем обработчик изменения типа правила
  const ruleTypeSelect = ruleElement.querySelector('.rule-type');
  const chainStepsContainer = ruleElement.querySelector('.chain-steps-container');
  const standardFields = [
    ruleElement.querySelector('.rule-source-priority').closest('.form-group'),
    ruleElement.querySelector('.rule-time').closest('.form-row'),
    ruleElement.querySelector('.rule-action-type').closest('.form-group'),
    ruleElement.querySelector('.rule-priority-group'),
    ruleElement.querySelector('.rule-status-group')
  ];
  
  ruleTypeSelect.addEventListener('change', (e) => {
    const isChain = e.target.value === 'priority-chain';
    
    // Показать/скрыть соответствующие поля
    chainStepsContainer.style.display = isChain ? 'block' : 'none';
    standardFields.forEach(field => {
      if (field) {
        field.style.display = isChain ? 'none' : 'block';
      }
    });
  });
  
  // Добавляем обработчик изменения типа действия
  const actionTypeSelect = ruleElement.querySelector('.rule-action-type');
  const priorityGroup = ruleElement.querySelector('.rule-priority-group');
  const statusGroup = ruleElement.querySelector('.rule-status-group');
  
  actionTypeSelect.addEventListener('change', (e) => {
    const value = e.target.value;
    priorityGroup.style.display = (value === 'priority' || value === 'both') ? 'block' : 'none';
    statusGroup.style.display = (value === 'status' || value === 'both') ? 'block' : 'none';
  });
  
  // Обработчик добавления шага цепочки
  const addStepBtn = ruleElement.querySelector('.btn-add-step');
  addStepBtn.addEventListener('click', () => addChainStep(ruleElement));
  
  // Добавляем обработчик изменения колонки - загружаем статусы
  const columnSelect = ruleElement.querySelector('.rule-column');
  columnSelect.addEventListener('change', (e) => {
    const columnName = e.target.value;
    if (columnName) {
      console.log(`Колонка изменена на "${columnName}", загружаем статусы...`);
      loadColumnStatuses(columnName, ruleElement);
    } else {
      // Если колонка очищена - очищаем статусы
      updateRuleStatusSelects(ruleElement, []);
    }
  });
  
  // Инициализируем кастомные select для приоритетов
  initCustomSelects(ruleElement);
  
  // Если правило уже имеет выбранную колонку, но статусы для нее не загружены - загрузим
  if (columnName && !boardStatuses[columnName]) {
    console.log(`Правило имеет колонку "${columnName}", но статусы не загружены. Загружаем...`);
    loadColumnStatuses(columnName, ruleElement);
  }
  
  // Если это правило цепочки и есть шаги - добавляем их
  if (ruleType === 'priority-chain' && steps.length > 0) {
    steps.forEach(step => addChainStep(ruleElement, step));
  }
}

/**
 * Добавляет шаг в цепочку приоритетов
 */
function addChainStep(ruleElement, step = null) {
  const stepsList = ruleElement.querySelector('.chain-steps-list');
  const stepIndex = stepsList.children.length;
  
  const sourcePriority = step?.sourcePriority || '';
  const targetPriority = step?.targetPriority || '';
  const maxTime = step?.maxTime || '';
  const timeUnit = step?.timeUnit || 'days';
  
  const stepElement = document.createElement('div');
  stepElement.className = 'chain-step';
  stepElement.innerHTML = `
    <div class="step-header">Шаг ${stepIndex + 1}</div>
    <div class="step-fields">
      <select class="step-source-priority">
        <option value="">Исходный приоритет</option>
        ${PRIORITIES.map(priority => `
          <option value="${priority.name}" ${priority.name === sourcePriority ? 'selected' : ''}>
            ${priority.name}
          </option>
        `).join('')}
      </select>
      <span class="step-arrow">→</span>
      <select class="step-target-priority">
        <option value="">Целевой приоритет</option>
        ${PRIORITIES.map(priority => `
          <option value="${priority.name}" ${priority.name === targetPriority ? 'selected' : ''}>
            ${priority.name}
          </option>
        `).join('')}
      </select>
      <input 
        type="number" 
        class="step-time" 
        placeholder="7"
        min="1"
        value="${maxTime}"
      >
      <select class="step-unit">
        ${TIME_UNITS.map(unit => `
          <option value="${unit.value}" ${timeUnit === unit.value ? 'selected' : ''}>
            ${unit.label}
          </option>
        `).join('')}
      </select>
      <button type="button" class="btn-remove-step" title="Удалить шаг">×</button>
    </div>
  `;
  
  // Обработчик удаления шага
  const removeStepBtn = stepElement.querySelector('.btn-remove-step');
  removeStepBtn.addEventListener('click', () => {
    stepElement.remove();
    updateStepNumbers(ruleElement);
  });
  
  stepsList.appendChild(stepElement);
  updateStepNumbers(ruleElement);
}

/**
 * Обновляет номера шагов в цепочке
 */
function updateStepNumbers(ruleElement) {
  const steps = ruleElement.querySelectorAll('.chain-step');
  steps.forEach((step, index) => {
    const header = step.querySelector('.step-header');
    header.textContent = `Шаг ${index + 1}`;
  });
}

/**
 * Инициализация кастомных select с иконками
 */
function initCustomSelects(container) {
  const customSelects = container.querySelectorAll('.custom-select');
  
  customSelects.forEach(select => {
    const trigger = select.querySelector('.custom-select-trigger');
    const options = select.querySelectorAll('.custom-select-option');
    
    // Открытие/закрытие dropdown
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      
      // Закрываем все другие открытые select
      document.querySelectorAll('.custom-select.open').forEach(s => {
        if (s !== select) s.classList.remove('open');
      });
      
      select.classList.toggle('open');
    });
    
    // Выбор опции
    options.forEach(option => {
      option.addEventListener('click', (e) => {
        e.stopPropagation();
        
        const value = option.dataset.value;
        const text = option.querySelector('span')?.textContent || '';
        
        // Обновляем trigger (без иконок)
        trigger.innerHTML = `<span>${text}</span><span class="arrow">▼</span>`;
        
        // Обновляем data-value
        select.dataset.value = value;
        
        // Убираем selected со всех и добавляем на выбранную
        options.forEach(opt => opt.classList.remove('selected'));
        option.classList.add('selected');
        
        // Закрываем dropdown
        select.classList.remove('open');
      });
    });
  });
}

// Закрытие при клике вне select
document.addEventListener('click', () => {
  document.querySelectorAll('.custom-select.open').forEach(s => {
    s.classList.remove('open');
  });
});

/**
 * Удаляет правило из UI
 */
function removeRule(ruleId) {
  const ruleElement = document.querySelector(`.rule-item[data-rule-id="${ruleId}"]`);
  if (ruleElement) {
    ruleElement.remove();
    updateRuleNumbers();
  }
  
  // Если не осталось правил, добавляем одно пустое
  if (document.querySelectorAll('.rule-item').length === 0) {
    addRuleToUI();
  }
}

/**
 * Обновляет номера правил после удаления
 */
function updateRuleNumbers() {
  const rules = document.querySelectorAll('.rule-item');
  rules.forEach((rule, index) => {
    const header = rule.querySelector('.rule-header h4');
    header.textContent = `Правило ${index + 1}`;
  });
}

/**
 * Собирает правила из UI
 */
function collectRules() {
  const rules = [];
  const ruleElements = document.querySelectorAll('.rule-item');
  
  ruleElements.forEach(ruleElement => {
    const ruleType = ruleElement.querySelector('.rule-type').value;
    const columnName = ruleElement.querySelector('.rule-column').value.trim();
    const sourceStatus = ruleElement.querySelector('.rule-source-status').value.trim();
    
    // Валидация колонки (обязательна для всех типов)
    if (!columnName) {
      return; // Пропускаем правило без колонки
    }
    
    if (ruleType === 'priority-chain') {
      // Собираем данные цепочки
      const steps = [];
      const stepElements = ruleElement.querySelectorAll('.chain-step');
      
      stepElements.forEach(stepEl => {
        const sourcePriority = stepEl.querySelector('.step-source-priority').value;
        const targetPriority = stepEl.querySelector('.step-target-priority').value;
        const maxTime = parseInt(stepEl.querySelector('.step-time').value);
        const timeUnit = stepEl.querySelector('.step-unit').value;
        
        // Валидация шага
        if (sourcePriority && targetPriority && maxTime && maxTime > 0) {
          steps.push({
            sourcePriority,
            targetPriority,
            maxTime,
            timeUnit
          });
        }
      });
      
      // Валидация: должен быть хотя бы один валидный шаг
      if (steps.length === 0) {
        return;
      }
      
      const rule = {
        ruleType: 'priority-chain',
        columnName,
        steps
      };
      
      // Добавляем опциональный sourceStatus
      if (sourceStatus) {
        rule.sourceStatus = sourceStatus;
      }
      
      rules.push(rule);
    } else {
      // Стандартное правило
      // Для кастомных select читаем из data-value
      const sourcePriority = ruleElement.querySelector('.rule-source-priority').dataset.value || '';
      const maxTime = parseInt(ruleElement.querySelector('.rule-time').value);
      const timeUnit = ruleElement.querySelector('.rule-unit').value;
      const actionType = ruleElement.querySelector('.rule-action-type').value;
      // Для кастомных select читаем из data-value
      const targetPriority = ruleElement.querySelector('.rule-priority').dataset.value;
      const targetStatus = ruleElement.querySelector('.rule-target-status').value.trim();
      
      // Валидация
      if (!maxTime || maxTime <= 0) {
        return; // Пропускаем невалидное правило
      }
      
      if (actionType === 'status' || actionType === 'both') {
        if (!targetStatus) {
          return; // Если действие "переместить в статус", целевой статус обязателен
        }
      }
      
      const rule = {
        columnName,
        maxTime,
        timeUnit,
        actionType
      };
      
      // Добавляем опциональные поля
      if (sourceStatus) {
        rule.sourceStatus = sourceStatus;
      }
      
      if (sourcePriority) {
        rule.sourcePriority = sourcePriority;
      }
      
      if (actionType === 'priority' || actionType === 'both') {
        rule.targetPriority = targetPriority;
      }
      
      if (actionType === 'status' || actionType === 'both') {
        rule.targetStatus = targetStatus;
      }
      
      rules.push(rule);
    }
  });
  
  return rules;
}

/**
 * Сохраняет настройки
 */
async function saveSettings() {
  const jiraUrl = document.getElementById('jiraUrl').value.trim();
  const boardId = document.getElementById('boardId').value.trim();
  const checkMode = document.getElementById('checkMode').value;
  const checkInterval = parseInt(document.getElementById('checkInterval').value);
  const rules = collectRules();
  
  // Валидация
  if (!jiraUrl) {
    showStatus('saveStatus', 'error', 'Пожалуйста, укажите URL Jira');
    return;
  }
  
  if (!boardId) {
    showStatus('saveStatus', 'error', 'Пожалуйста, укажите ID доски');
    return;
  }
  
  if (checkMode === 'auto') {
    if (!checkInterval || checkInterval < 1 || checkInterval > 1440) {
      showStatus('saveStatus', 'error', 'Укажите интервал проверки от 1 до 1440 минут');
      return;
    }
  }
  
  if (rules.length === 0) {
    showStatus('saveStatus', 'error', 'Добавьте хотя бы одно правило мониторинга');
    return;
  }
  
  const settings = {
    jiraUrl: jiraUrl.replace(/\/$/, ''), // Убираем trailing slash
    boardId,
    checkMode,
    checkInterval: checkMode === 'auto' ? checkInterval : 15, // Сохраняем интервал только для авто-режима
    rules
  };
  
  try {
    await chrome.storage.sync.set({ settings });
    
    let message = '✅ Настройки успешно сохранены!';
    if (checkMode === 'manual') {
      message += ' (Автоматическая проверка отключена)';
    } else {
      message += ` (Проверка каждые ${checkInterval} мин.)`;
    }
    
    showStatus('saveStatus', 'success', message);
    
    // Отправляем сообщение в background для перезапуска мониторинга
    chrome.runtime.sendMessage({ action: 'settingsUpdated' });
  } catch (error) {
    showStatus('saveStatus', 'error', `Ошибка сохранения: ${error.message}`);
  }
}

/**
 * Сбрасывает настройки к значениям по умолчанию
 */
async function resetSettings() {
  if (!confirm('Вы уверены, что хотите сбросить все настройки?')) {
    return;
  }
  
  await chrome.storage.sync.remove(['settings']);
  
  // Очищаем UI
  document.getElementById('jiraUrl').value = 'https://jira.tochka.com/';
  document.getElementById('boardId').value = '';
  document.getElementById('checkMode').value = 'auto';
  document.getElementById('checkInterval').value = '15';
  toggleCheckIntervalVisibility('auto');
  document.getElementById('rulesContainer').innerHTML = '';
  
  // Добавляем одно пустое правило
  addRuleToUI();
  
  showStatus('saveStatus', 'info', 'Настройки сброшены. Не забудьте сохранить!');
}

/**
 * Тестирует подключение к Jira
 */
async function testConnection() {
  const jiraUrl = document.getElementById('jiraUrl').value.trim();
  const boardId = document.getElementById('boardId').value.trim();
  
  if (!jiraUrl) {
    showStatus('connectionStatus', 'error', 'Укажите URL Jira');
    return;
  }
  
  showStatus('connectionStatus', 'info', '⏳ Проверка подключения...');
  
  try {
    // Отправляем сообщение в background для тестирования
    const response = await chrome.runtime.sendMessage({
      action: 'testConnection',
      jiraUrl,
      boardId
    });
    
    if (response.success) {
      const message = boardId 
        ? `✅ Подключение успешно! Доска: ${response.boardName || boardId}`
        : `✅ Подключение успешно! Пользователь: ${response.userName || 'Неизвестно'}`;
      showStatus('connectionStatus', 'success', message);
    } else {
      showStatus('connectionStatus', 'error', `❌ Ошибка: ${response.error}`);
    }
  } catch (error) {
    showStatus('connectionStatus', 'error', `❌ Ошибка: ${error.message}`);
  }
}

/**
 * Загружает колонки с доски
 */
async function loadBoardColumns() {
  const jiraUrl = document.getElementById('jiraUrl').value.trim();
  const boardId = document.getElementById('boardId').value.trim();
  const button = document.getElementById('loadColumnsBtn');
  const statusElement = document.getElementById('columnsStatus');
  
  if (!jiraUrl) {
    showStatusMini('columnsStatus', 'error', '❌ Укажите URL Jira');
    return;
  }
  
  if (!boardId) {
    showStatusMini('columnsStatus', 'error', '❌ Укажите ID доски');
    return;
  }
  
  try {
    button.disabled = true;
    button.innerHTML = '⏳ Загрузка...';
    showStatusMini('columnsStatus', 'info', '⏳ Загрузка колонок...');
    
    // Загружаем ТОЛЬКО колонки (без статусов)
    const columnsResponse = await chrome.runtime.sendMessage({
      action: 'loadBoardColumns',
      jiraUrl,
      boardId
    });
    
    if (columnsResponse.success && columnsResponse.columns) {
      boardColumns = columnsResponse.columns;
      console.log('Получены колонки:', boardColumns);
      console.log('Названия колонок:', boardColumns.map(c => c.name));
      
      // Сохраняем колонки в storage для последующего использования
      await chrome.storage.sync.set({ boardColumns });
      
      showStatusMini('columnsStatus', 'success', `✅ Загружено: ${boardColumns.length} колонок`);
      
      // Обновляем выпадающие списки колонок во всех правилах
      updateAllRuleColumnSelects();
    } else {
      showStatusMini('columnsStatus', 'warning', '⚠️ Колонки не найдены');
    }
  } catch (error) {
    showStatusMini('columnsStatus', 'error', `❌ Ошибка: ${error.message}`);
  } finally {
    button.disabled = false;
    button.innerHTML = '🔄 Загрузить колонки';
  }
}

/**
 * Загружает статусы для конкретной колонки
 */
async function loadColumnStatuses(columnName, ruleElement) {
  const jiraUrl = document.getElementById('jiraUrl').value.trim();
  const boardId = document.getElementById('boardId').value.trim();
  
  if (!jiraUrl || !boardId || !columnName) {
    return;
  }
  
  try {
    console.log(`Загрузка статусов для колонки "${columnName}"...`);
    
    const response = await chrome.runtime.sendMessage({
      action: 'loadColumnStatuses',
      jiraUrl,
      boardId,
      columnName
    });
    
    if (response.success && response.statuses) {
      console.log(`Получены статусы для "${columnName}":`, response.statuses);
      
      // Сохраняем статусы для этой колонки
      if (!boardStatuses) {
        boardStatuses = {};
      }
      boardStatuses[columnName] = response.statuses;
      
      // Сохраняем статусы в storage
      await chrome.storage.sync.set({ boardStatuses });
      
      // Обновляем выпадающие списки статусов в этом правиле
      updateRuleStatusSelects(ruleElement, response.statuses);
    }
  } catch (error) {
    console.error(`Ошибка загрузки статусов для "${columnName}":`, error);
  }
}

/**
 * Загружает приоритеты из Jira
 */
async function loadJiraPriorities() {
  const jiraUrl = document.getElementById('jiraUrl').value.trim();
  const button = document.getElementById('loadPrioritiesBtn');
  
  if (!jiraUrl) {
    showStatusMini('prioritiesStatus', 'error', '❌ Укажите URL Jira');
    return;
  }
  
  try {
    button.disabled = true;
    button.innerHTML = '⏳ Загрузка...';
    showStatusMini('prioritiesStatus', 'info', '⏳ Загрузка приоритетов...');
    
    const response = await chrome.runtime.sendMessage({
      action: 'loadPriorities',
      jiraUrl
    });
    
    if (response.success && response.priorities) {
      // Маппинг цветов для приоритетов (поддержка русских и английских названий)
      const colorMap = {
        // Английские
        'Highest': '#DE350B',
        'High': '#FF5630', 
        'Medium': '#FF991F',
        'Low': '#00875A',
        'Lowest': '#0065FF',
        // Русские
        'Критический': '#DE350B',
        'Критичный': '#DE350B',
        'Высокий': '#FF5630',
        'Средний': '#FF991F',
        'Низкий': '#00875A',
        'Тривиальный': '#0065FF',
        'Минимальный': '#0065FF'
      };
      
      // Обновляем глобальный массив приоритетов
      PRIORITIES = response.priorities.map(p => ({
        id: p.id,
        name: p.name,
        color: colorMap[p.name] || '#FF991F' // По умолчанию Medium цвет
      }));
      
      console.log('Приоритеты обновлены:', PRIORITIES);
      
      // Сохраняем приоритеты в storage для последующего использования
      await chrome.storage.sync.set({ priorities: PRIORITIES });
      
      showStatusMini('prioritiesStatus', 'success', `✅ Загружено: ${PRIORITIES.length} приоритетов (${PRIORITIES.map(p => p.name).join(', ')})`);
      
      // Обновляем все кастомные select с приоритетами
      updateAllPrioritySelects();
    } else {
      showStatusMini('prioritiesStatus', 'warning', '⚠️ Приоритеты не найдены');
    }
  } catch (error) {
    showStatusMini('prioritiesStatus', 'error', `❌ Ошибка: ${error.message}`);
  } finally {
    button.disabled = false;
    button.innerHTML = '⭐ Загрузить приоритеты';
  }
}

/**
 * Обновляет все кастомные select с приоритетами
 */
function updateAllPrioritySelects() {
  const ruleElements = document.querySelectorAll('.rule-item');
  
  console.log('Обновление всех select с приоритетами. Всего правил:', ruleElements.length);
  
  ruleElements.forEach((ruleElement, index) => {
    // Находим кастомные select с приоритетами
    const sourcePrioritySelect = ruleElement.querySelector('.rule-source-priority');
    const targetPrioritySelect = ruleElement.querySelector('.rule-priority');
    
    if (sourcePrioritySelect) {
      updatePrioritySelectOptions(sourcePrioritySelect, true);
    }
    
    if (targetPrioritySelect) {
      updatePrioritySelectOptions(targetPrioritySelect, false);
    }
    
    console.log(`Правило ${index + 1}: приоритеты обновлены`);
  });
  
  console.log('Все select с приоритетами обновлены');
}

/**
 * Обновляет опции в кастомном select с приоритетами
 */
function updatePrioritySelectOptions(selectElement, includeAnyOption) {
  const currentValue = selectElement.dataset.value;
  const optionsContainer = selectElement.querySelector('.custom-select-options');
  const trigger = selectElement.querySelector('.custom-select-trigger');
  
  if (!optionsContainer) return;
  
  let optionsHtml = '';
  
  // Добавляем опцию "Любой приоритет" для sourcePriority
  if (includeAnyOption) {
    optionsHtml += `
      <div class="custom-select-option ${!currentValue ? 'selected' : ''}" data-value="">
        <span>Любой приоритет</span>
      </div>
    `;
  }
  
  // Добавляем все приоритеты (без иконок)
  PRIORITIES.forEach(priority => {
    optionsHtml += `
      <div class="custom-select-option ${priority.name === currentValue ? 'selected' : ''}" data-value="${priority.name}">
        <span>${priority.name}</span>
      </div>
    `;
  });
  
  optionsContainer.innerHTML = optionsHtml;
  
  // Обновляем trigger, если текущее значение изменилось
  if (currentValue && !PRIORITIES.find(p => p.name === currentValue)) {
    // Текущий приоритет не найден в новом списке - сбрасываем
    if (includeAnyOption) {
      trigger.innerHTML = `<span>Любой приоритет</span><span class="arrow">▼</span>`;
      selectElement.dataset.value = '';
    } else if (PRIORITIES.length > 0) {
      // Устанавливаем первый доступный приоритет (без иконки)
      const firstPriority = PRIORITIES[0];
      trigger.innerHTML = `<span>${firstPriority.name}</span><span class="arrow">▼</span>`;
      selectElement.dataset.value = firstPriority.name;
    }
  }
  
  // Перепривязываем обработчики событий
  const options = optionsContainer.querySelectorAll('.custom-select-option');
  options.forEach(option => {
    option.addEventListener('click', (e) => {
      e.stopPropagation();
      
      const value = option.dataset.value;
      const text = option.querySelector('span')?.textContent || '';
      
      // Обновляем trigger (без иконки)
      trigger.innerHTML = `<span>${text}</span><span class="arrow">▼</span>`;
      
      // Обновляем data-value
      selectElement.dataset.value = value;
      
      // Убираем selected со всех и добавляем на выбранную
      options.forEach(opt => opt.classList.remove('selected'));
      option.classList.add('selected');
      
      // Закрываем dropdown
      selectElement.classList.remove('open');
    });
  });
}

/**
 * Обновляет выпадающие списки колонок во всех правилах
 */
function updateAllRuleColumnSelects() {
  const ruleElements = document.querySelectorAll('.rule-item');
  
  console.log('Обновление выпадающих списков колонок. Всего правил:', ruleElements.length);
  console.log('Доступно колонок:', boardColumns.length);
  
  ruleElements.forEach((ruleElement, index) => {
    // Обновляем колонки
    const columnSelect = ruleElement.querySelector('.rule-column');
    const currentColumn = columnSelect.value;
    
    columnSelect.innerHTML = '<option value="">Выберите колонку...</option>';
    boardColumns.forEach(col => {
      const option = document.createElement('option');
      option.value = col.name;
      option.textContent = col.name;
      if (col.name === currentColumn) {
        option.selected = true;
      }
      columnSelect.appendChild(option);
    });
    
    console.log(`Правило ${index + 1}: обновлены колонки`);
    
    // Удаляем подсказку если она есть
    const hint = ruleElement.querySelector('.column-hint');
    if (hint) {
      hint.remove();
    }
    
    // Если колонка уже выбрана - загружаем для нее статусы
    if (currentColumn) {
      console.log(`Колонка "${currentColumn}" уже выбрана, загружаем статусы...`);
      loadColumnStatuses(currentColumn, ruleElement);
    }
  });
}

/**
 * Обновляет выпадающие списки статусов в конкретном правиле
 */
function updateRuleStatusSelects(ruleElement, statuses) {
  console.log('Обновление статусов в правиле, статусов:', statuses.length);
  
  // Обновляем начальные статусы
  const sourceStatusSelect = ruleElement.querySelector('.rule-source-status');
  const currentSourceStatus = sourceStatusSelect.value;
  
  sourceStatusSelect.innerHTML = '<option value="">Любой статус в колонке</option>';
  statuses.forEach(status => {
    const option = document.createElement('option');
    option.value = status.name;
    option.textContent = status.name;
    if (status.name === currentSourceStatus) {
      option.selected = true;
    }
    sourceStatusSelect.appendChild(option);
  });
  
  // Обновляем целевые статусы
  const targetStatusSelect = ruleElement.querySelector('.rule-target-status');
  const currentTargetStatus = targetStatusSelect.value;
  
  targetStatusSelect.innerHTML = '<option value="">Выберите статус...</option>';
  statuses.forEach(status => {
    const option = document.createElement('option');
    option.value = status.name;
    option.textContent = status.name;
    if (status.name === currentTargetStatus) {
      option.selected = true;
    }
    targetStatusSelect.appendChild(option);
  });
  
  console.log('Списки статусов обновлены');
}

/**
 * Показывает статусное сообщение
 */
function showStatus(elementId, type, message) {
  const element = document.getElementById(elementId);
  element.textContent = message;
  element.className = `status-message status-${type}`;
  element.style.display = 'block';
  
  // Автоматически скрываем через 5 секунд для success и info
  if (type === 'success' || type === 'info') {
    setTimeout(() => {
      element.style.display = 'none';
    }, 5000);
  }
}

/**
 * Показывает мини статусное сообщение
 */
function showStatusMini(elementId, type, message) {
  const element = document.getElementById(elementId);
  element.textContent = message;
  element.className = `status-mini status-${type}`;
  element.style.display = 'block';
  
  // Автоматически скрываем через 5 секунд для success и info
  if (type === 'success' || type === 'info') {
    setTimeout(() => {
      element.style.display = 'none';
    }, 5000);
  }
}

