
'use strict';

/*
 TB EM DIA
 Interface restaurada com:
 - Login e mensagens de erro
 - Cadastro e acompanhamento
 - Exames, consultas e tratamento
 - Calendário TDO auditado
 - Histórico de alterações

 Protótipo para dados fictícios.
*/

const $ = s => document.querySelector(s);

const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril',
  'Maio', 'Junho', 'Julho', 'Agosto',
  'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const TDO_LABELS = {
  tdo: 'TDO observado',
  presenca: 'Compareceu',
  falta: 'Falta',
  informada: 'Tomada informada',
  retirada: 'Retirada de medicação'
};

function nowDate() {
  const d = new Date();
  return new Date(
    d.getTime() - d.getTimezoneOffset() * 60000
  ).toISOString().slice(0, 10);
}

const esc = v => String(v ?? '').replace(
  /[&<>"']/g,
  c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]
);

const arr = v => Array.isArray(v) ? v : [];

const obj = v =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? v
    : {};

const fmt = v =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))
    ? v.split('-').reverse().join('/')
    : 'Não informado';

const order = a => arr(a).slice().sort(
  (a, b) => String(b.date || '').localeCompare(
    String(a.date || '')
  )
);

const last = a => order(a)[0];

let patients = [];
let selected = '';
let view = 'painel';
let year = nowDate().slice(0, 4);
let month = String(Number(nowDate().slice(5, 7)) - 1);
let mark = 'tdo';
let filter = '';
let busy = false;
let editVisitIndex = -1;
let authAttempt = 0;
let loggedIn = false;

const ym = () =>
  `${year}-${String(Number(month) + 1).padStart(2, '0')}`;

const current = () =>
  patients.find(x => String(x.id) === String(selected));

const patient = current;

function tdoLabel(value) {
  return TDO_LABELS[value] || 'Sem registro';
}

function state(x) {
  if (x.status === 'Encerrado' || x.phase === 'Encerrado')
    return 'Encerrado';

  if (x.status === 'Abandono') return 'Abandono';
  if (x.status === 'Pausado') return 'Pausado';
  if (x.phase === 'Manutenção') return 'Manutenção';

  if (
    x.phase === 'Intensiva' ||
    x.phase === 'Intensiva prolongada'
  ) return 'Intensiva';

  return 'Não informada';
}

function upcoming(x) {
  return arr(x.visits)
    .filter(v =>
      v.status === 'Agendada' &&
      v.date >= nowDate()
    )
    .sort((a, b) => a.date.localeCompare(b.date))[0];
}

function field(
  name,
  label,
  type = 'text',
  value = '',
  extra = ''
) {
  return `
    <label class="tb-field">
      ${esc(label)}
      <input
        name="${esc(name)}"
        type="${esc(type)}"
        value="${esc(value)}"
        ${extra}
      >
    </label>
  `;
}

function choice(name, label, options, value) {
  return `
    <label class="tb-field">
      ${esc(label)}
      <select name="${esc(name)}">
        ${options.map(v => `
          <option
            value="${esc(v)}"
            ${v === value ? 'selected' : ''}
          >${esc(v)}</option>
        `).join('')}
      </select>
    </label>
  `;
}

function area(name, label, value = '') {
  return `
    <label class="tb-field">
      ${esc(label)}
      <textarea
        name="${esc(name)}"
        rows="3"
      >${esc(value)}</textarea>
    </label>
  `;
}

function button(label, target) {
  return `
    <button
      type="button"
      class="tb-action"
      data-view="${esc(target)}"
    >${esc(label)}</button>
  `;
}

function submit(label = 'Salvar') {
  return `
    <button type="submit" class="tb-save">
      ${esc(label)}
    </button>
  `;
}

function line(label, value) {
  return `
    <div class="tb-line">
      <span>${esc(label)}</span>
      <strong>${esc(value ?? 'Não informado')}</strong>
    </div>
  `;
}

function card(title, body) {
  return `
    <section class="tb-card">
      <h2>${title}</h2>
      ${body}
    </section>
  `;
}

function empty(text) {
  return `<p class="tb-muted">${esc(text)}</p>`;
}

function hero(title) {
  return `
    <button
      type="button"
      class="tb-back"
      data-view="painel"
    >🏠 Voltar ao início</button>
    <div class="tb-hero">
      <h1>${title}</h1>
      <p>${esc(current()?.name || 'TB em Dia')}</p>
    </div>
  `;
}

function person(x) {
  return `
    <button
      type="button"
      class="tb-person"
      data-patient="${esc(x.id)}"
    >
      <span>👤</span>
      <span class="tb-person-text">
        <strong>${esc(x.name)}</strong>
        <small>
          ${esc(state(x))} • Início: ${fmt(x.start)}
        </small>
      </span>
      <span>›</span>
    </button>
  `;
}

function menu(icon, title, target, color) {
  return `
    <button
      type="button"
      class="tb-menu-btn ${color}"
      data-view="${target}"
    >
      <span class="tb-emoji">${icon}</span>
      <span>${title}</span>
    </button>
  `;
}

/* COMUNICAÇÃO COM O SERVIDOR */

async function api(url, options = {}) {
  let response;

  try {
    response = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });
  } catch (error) {
    throw Error(
      'Não foi possível conectar ao servidor. ' +
      'Verifique sua internet e tente novamente.'
    );
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message = data?.error ||
      `Erro ${response.status} ao acessar o servidor.`;

    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return data;
}

function showLogin(message = '') {
  loggedIn = false;

  if ($('#app')) $('#app').hidden = true;
  if ($('#login')) $('#login').hidden = false;
  if ($('#logout')) $('#logout').hidden = true;

  showLoginError(message);
}

function showApp() {
  loggedIn = true;

  if ($('#login')) $('#login').hidden = true;
  if ($('#app')) $('#app').hidden = false;
  if ($('#logout')) $('#logout').hidden = false;

  showLoginError('');
}

function showLoginError(message) {
  const login = $('#login');
  if (!login) return;

  let element = $('#tbLoginError');

  if (!element) {
    element = document.createElement('p');
    element.id = 'tbLoginError';
    element.setAttribute('role', 'alert');
    element.style.cssText = [
      'color:#a52a2a',
      'background:#fff0ed',
      'padding:12px',
      'border-radius:12px',
      'font-size:14px',
      'margin:12px 0'
    ].join(';');

    const form = $('#loginForm');

    if (form) {
      form.appendChild(element);
    } else {
      login.appendChild(element);
    }
  }

  element.textContent = message;
  element.hidden = !message;
}

async function refresh() {
  const data = await api('/api/patients');

  if (!Array.isArray(data)) {
    throw Error('O servidor retornou uma lista inválida.');
  }

  patients = data;

  if (
    !patients.some(
      x => String(x.id) === String(selected)
    )
  ) {
    selected = patients[0]?.id || '';
  }

  render();
}

async function save(patch) {
  const x = current();

  if (!x) {
    throw Error('Selecione um paciente.');
  }

  await api(
    `/api/patients/${encodeURIComponent(x.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(patch)
    }
  );

  await refresh();
}

async function safe(fn) {
  if (busy) return;

  busy = true;

  try {
    await fn();
  } catch (error) {
    console.error('TB em Dia:', error);

    if (error.status === 401) {
      showLogin(
        'Sua sessão expirou. Entre novamente.'
      );
    } else {
      alert(
        error.message ||
        'Não foi possível concluir a operação.'
      );
    }
  } finally {
    busy = false;
  }
}

/* LOGIN CORRIGIDO */

async function login(event) {
  event.preventDefault();

  if (busy) return;

  const username = $('#username')?.value.trim() || '';
  const password = $('#password')?.value || '';

  if (!username || !password) {
    showLoginError('Informe o usuário e a senha.');
    return;
  }

  const attempt = ++authAttempt;

  busy = true;
  showLoginError('');

  const form = $('#loginForm');
  const submitButton = form?.querySelector(
    'button[type="submit"]'
  );

  if (submitButton) {
    submitButton.disabled = true;
    submitButton.dataset.originalText =
      submitButton.textContent;
    submitButton.textContent = 'Entrando...';
  }

  try {
    await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({
        username,
        password
      })
    });

    if (attempt !== authAttempt) return;

    showApp();
    view = 'painel';

    try {
      await refresh();

      if ($('#password')) {
        $('#password').value = '';
      }
    } catch (error) {
      console.error(
        'Erro após autenticação:',
        error
      );

      if (error.status === 401) {
        showLogin(
          'O servidor aceitou o login, mas não ' +
          'manteve a sessão. Verifique a ' +
          'configuração de cookies no servidor.'
        );
      } else {
        const content = $('#content');

        if (content) {
          content.innerHTML = card(
            'Não foi possível carregar o painel',
            `
              <p>${esc(error.message)}</p>
              <button
                type="button"
                class="tb-save"
                id="tbRetry"
              >Tentar carregar novamente</button>
            `
          );

          const retry = $('#tbRetry');

          if (retry) {
            retry.onclick = () => safe(refresh);
          }
        }
      }
    }
  } catch (error) {
    console.error('Erro no login:', error);

    showLogin(
      error.status === 401
        ? 'Usuário ou senha não aceitos pelo servidor.'
        : error.message
    );
  } finally {
    busy = false;

    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent =
        submitButton.dataset.originalText ||
        'Entrar';
    }
  }
}

async function initializeApp() {
  const attempt = authAttempt;

  try {
    await api('/api/me');

    if (attempt !== authAttempt) return;

    showApp();

    try {
      await refresh();
    } catch (error) {
      if (attempt !== authAttempt) return;

      if (error.status === 401) {
        showLogin();
      } else {
        console.error(
          'Falha na inicialização:',
          error
        );

        if ($('#content')) {
          $('#content').innerHTML = card(
            'Erro ao carregar pacientes',
            `
              <p>${esc(error.message)}</p>
              <button
                type="button"
                class="tb-save"
                id="tbRetry"
              >Tentar novamente</button>
            `
          );

          $('#tbRetry').onclick = () => safe(refresh);
        }
      }
    }
  } catch (error) {
    if (attempt !== authAttempt) return;

    console.error('Sessão inicial:', error);
    showLogin(
      error.status === 401
        ? ''
        : 'Não foi possível verificar a sessão.'
    );
  }
}

/* ALERTAS */

function alertItems(x) {
  if (
    ['Encerrado', 'Abandono'].includes(state(x))
  ) return [];

  const alerts = [];

  if (
    x.start &&
    ym() >= x.start.slice(0, 7) &&
    ym() <= nowDate().slice(0, 7) &&
    !arr(x.bks).some(
      b => String(b.date || '').startsWith(ym())
    )
  ) {
    alerts.push(
      'Verificar indicação e registro do BK ' +
      'no mês selecionado.'
    );
  }

  if (
    Object.entries(obj(x.dayRecords)).some(
      ([date, value]) =>
        date.startsWith(ym()) &&
        value === 'falta'
    )
  ) {
    alerts.push(
      'Há falta registrada no calendário selecionado.'
    );
  }

  if (
    arr(x.visits).some(
      v =>
        v.status === 'Agendada' &&
        v.date < nowDate()
    )
  ) {
    alerts.push(
      'Consulta anterior ainda consta agendada.'
    );
  }

  if (state(x) === 'Pausado') {
    alerts.push(
      'Tratamento interrompido: verificar acompanhamento.'
    );
  }

  return alerts;
}

/* PAINEL */

function painel() {
  const active = patients.filter(
    x => !['Encerrado', 'Abandono'].includes(state(x))
  ).length;

  const flagged = patients.filter(
    x => alertItems(x).length
  ).length;

  const closed = patients.filter(
    x => state(x) === 'Encerrado'
  ).length;

  const items = [
    ['👥', 'Todos os pacientes', 'pacientes', 'tb-blue'],
    ['💊', 'Primeira fase', 'primeira', 'tb-yellow'],
    ['🌿', 'Segunda fase', 'segunda', 'tb-green'],
    ['👤', 'Ficha individual', 'ficha', 'tb-mint'],
    ['📅', 'Calendário TDO', 'calendario', 'tb-blue'],
    ['🔬', 'Exames e BK', 'exames', 'tb-purple'],
    ['👩‍⚕️', 'Consultas', 'consultas', 'tb-pink'],
    ['💉', 'Tratamento', 'tratamento', 'tb-green'],
    ['📦', 'Retiradas', 'retiradas', 'tb-yellow'],
    ['🚨', 'Faltas e busca ativa', 'faltas', 'tb-orange'],
    ['⏸️', 'Interrompidos', 'pausados', 'tb-yellow'],
    ['⚠️', 'Abandono', 'abandonos', 'tb-orange'],
    ['📋', 'Histórico', 'historico', 'tb-blue'],
    ['🏁', 'Encerrados', 'encerrados', 'tb-purple'],
    ['➕', 'Novo paciente', 'novo', 'tb-mint']
  ];

  return `
    <div class="tb-hero">
      <h1>🫁 TB em Dia</h1>
      <p>Monitoramento da tuberculose • Protótipo</p>
    </div>

    <div class="tb-stats">
      <div class="tb-stat">
        <strong>${active}</strong>
        <span>Em acompanhamento</span>
      </div>
      <div class="tb-stat">
        <strong>${flagged}</strong>
        <span>Com alertas</span>
      </div>
      <div class="tb-stat">
        <strong>${closed}</strong>
        <span>Encerrados</span>
      </div>
    </div>

    <h2>Escolha uma função</h2>

    <div class="tb-menu">
      ${items.map(item => menu(...item)).join('')}
    </div>

    ${card(
      '🚨 Prioridades da equipe',
      patients
        .filter(x => alertItems(x).length)
        .map(x =>
          person(x) +
          alertItems(x).map(a =>
            `<div class="tb-alert">⚠ ${esc(a)}</div>`
          ).join('')
        ).join('') ||
      empty('Nenhum alerta identificado.')
    )}
  `;
}

function listing(title, fn) {
  const list = patients.filter(fn);

  return hero(title) + card(
    title,
    `
      <label class="tb-field">
        Buscar paciente
        <input
          id="tbSearch"
          placeholder="Digite o nome"
          value="${esc(filter)}"
        >
      </label>
      <div id="tbList">
        ${list.map(person).join('') ||
          empty('Nenhum paciente nesta categoria.')}
      </div>
    `
  );
}

/* FICHA */

function ficha(x) {
  const bk = last(x.bks);
  const rx = last(x.rx);
  const visit = upcoming(x);
  const recent = order(x.visits)[0];

  return hero('👤 Ficha individual') +
    card(
      `👤 ${esc(x.name)}`,
      line('Situação', state(x)) +
      line('Fase', x.phase) +
      line('Início', fmt(x.start)) +
      line('Término previsto', fmt(x.expectedEnd)) +
      line('Término efetivo', fmt(x.actualEnd)) +
      line('Desfecho', x.outcome) +
      line('Esquema', x.scheme) +
      line('Modalidade', x.mode) +
      line('Acompanhamento', x.careSite) +
      line(
        'Último BK',
        bk
          ? `${fmt(bk.date)} • ${bk.result}`
          : 'Não registrado'
      ) +
      line(
        'Último raio X',
        rx
          ? `${fmt(rx.date)} • ${rx.result}`
          : 'Não registrado'
      ) +
      line(
        'Última consulta',
        recent
          ? `${fmt(recent.date)} • ${recent.status}`
          : 'Não registrada'
      ) +
      line(
        'Próxima consulta',
        visit
          ? `${fmt(visit.date)} • ${visit.kind}`
          : 'Não agendada'
      ) +
      line('SINAN', x.sinan) +
      line('Prontuário', x.pront) +
      alertItems(x).map(a =>
        `<div class="tb-alert">${esc(a)}</div>`
      ).join('') +
      button('✏️ Editar identificação', 'identificacao') +
      button('🔄 Alterar fase / situação', 'situacao') +
      button('💊 Tratamento', 'tratamento') +
      button('🔬 Exames', 'exames') +
      button('👩‍⚕️ Consultas', 'consultas') +
      button('📅 TDO', 'calendario') +
      button('📋 Histórico', 'historico')
    ) +
    card(
      'Observações gerais',
      `<p>${esc(x.notes || 'Nenhuma observação.')}</p>`
    );
}

function identificacao(x) {
  return hero('✏️ Identificação') +
    card(
      'Editar cadastro',
      `
        <form id="identityForm">
          ${field(
            'name', 'Nome', 'text',
            x.name, 'required maxlength="200"'
          )}
          ${field('sinan', 'SINAN', 'text', x.sinan)}
          ${field('pront', 'Prontuário', 'text', x.pront)}
          ${submit('Salvar identificação')}
        </form>
      `
    );
}

function situacao(x) {
  return hero('🔄 Fase e situação') +
    card(
      'Registrar mudança',
      `
        <p class="tb-muted">
          O desfecho e a fase devem corresponder
          ao registro clínico documentado.
        </p>

        <form id="statusForm">
          ${line('Situação atual', state(x))}

          ${choice(
            'destination',
            'Nova situação',
            [
              'Intensiva',
              'Intensiva prolongada',
              'Manutenção',
              'Pausado',
              'Abandono',
              'Encerrado'
            ],
            state(x)
          )}

          ${field(
            'date', 'Data da mudança', 'date',
            nowDate(),
            `required max="${nowDate()}"`
          )}

          ${choice(
            'outcome',
            'Desfecho',
            [
              'Não informado',
              'Cura',
              'Tratamento completo',
              'Transferência',
              'Mudança de diagnóstico',
              'Óbito',
              'Abandono',
              'Outro'
            ],
            x.outcome || 'Não informado'
          )}

          ${area(
            'reason',
            'Justificativa obrigatória'
          )}

          ${submit('Confirmar mudança')}
        </form>
      `
    );
}

/* TRATAMENTO */

function tratamento(x) {
  return hero('💊 Tratamento') +
    card(
      'Dados do tratamento',
      `
        <form id="treatmentForm">
          ${field(
            'start', 'Início do tratamento',
            'date', x.start
          )}

          ${field(
            'expectedEnd', 'Término previsto',
            'date', x.expectedEnd
          )}

          ${choice(
            'scheme',
            'Esquema',
            [
              'Não informado',
              'RHZE',
              'RH',
              'Individualizado',
              'Suspenso por decisão clínica'
            ],
            x.scheme || 'Não informado'
          )}

          ${choice(
            'mode',
            'Modalidade',
            [
              'Não informado',
              'TDO presencial',
              'TDO digital',
              'Retirada semanal',
              'Autoadministrado',
              'Hospitalar'
            ],
            x.mode || 'Não informado'
          )}

          ${choice(
            'careSite',
            'Local de acompanhamento',
            [
              'Não informado',
              'Somente UBS',
              'UBS e Clemente Ferreira',
              'Clemente Ferreira',
              'Outro serviço'
            ],
            x.careSite || 'Não informado'
          )}

          ${field(
            'weight', 'Peso atual (kg)',
            'number', '',
            'min="1" max="400" step="0.1"'
          )}

          ${field(
            'date', 'Data do registro',
            'date', nowDate(),
            `required max="${nowDate()}"`
          )}

          ${area(
            'notes',
            'Observações gerais',
            x.notes
          )}

          ${area(
            'reason',
            'Justificativa de mudanças'
          )}

          ${submit('Salvar tratamento')}
        </form>

        ${button(
          '🔄 Alterar fase ou situação',
          'situacao'
        )}
      `
    ) +
    card(
      'Últimos pesos',
      order(x.weightHistory)
        .slice(0, 10)
        .map(w =>
          line(fmt(w.date), `${w.kg} kg`)
        ).join('') ||
      empty('Sem peso registrado.')
    );
}

/* EXAMES */

function exames(x) {
  const bk = last(x.bks);
  const rx = last(x.rx);

  const all = [
    ...arr(x.bks).map(e => ({
      ...e,
      type: 'BK'
    })),
    ...arr(x.rx).map(e => ({
      ...e,
      type: 'Raio X'
    }))
  ];

  return hero('🔬 Exames') +
    card(
      'Resumo',
      line(
        'Último BK',
        bk
          ? `${fmt(bk.date)} • ${bk.result}`
          : 'Não registrado'
      ) +
      line(
        'Último raio X',
        rx
          ? `${fmt(rx.date)} • ${rx.result}`
          : 'Não registrado'
      ) +
      line(
        'BK no mês selecionado',
        arr(x.bks).some(
          b => String(b.date || '').startsWith(ym())
        )
          ? 'Registrado'
          : 'Sem registro'
      )
    ) +
    card(
      'Novo exame',
      `
        <form id="examForm">
          ${choice(
            'type', 'Exame',
            ['BK', 'Raio X'],
            'BK'
          )}

          ${field(
            'date', 'Data', 'date',
            nowDate(),
            `required max="${nowDate()}"`
          )}

          ${choice(
            'result',
            'Resultado / situação',
            [
              'Aguardando resultado',
              'Negativo',
              'Positivo',
              'Realizado',
              'Não realizado'
            ],
            'Aguardando resultado'
          )}

          ${area('notes', 'Observações')}
          ${submit('Salvar exame')}
        </form>
      `
    ) +
    card(
      'Histórico de exames',
      order(all).map(e => `
        <div class="tb-record">
          <strong>
            ${fmt(e.date)} •
            ${esc(e.type)}:
            ${esc(e.result)}
          </strong>
          <p>${esc(e.notes || '')}</p>
        </div>
      `).join('') ||
      empty('Sem exames registrados.')
    );
}

/* CONSULTAS */

function consultas(x) {
  const visit = upcoming(x);

  return hero('👩‍⚕️ Consultas') +
    card(
      'Agenda',
      line(
        'Próxima consulta',
        visit
          ? `${fmt(visit.date)} • ${visit.kind}`
          : 'Não agendada'
      )
    ) +
    card(
      'Cadastrar consulta',
      `
        <form id="visitForm">
          ${field(
            'date', 'Data', 'date',
            '', 'required'
          )}

          ${choice(
            'kind',
            'Tipo',
            [
              'Enfermagem',
              'Médica',
              'Multiprofissional',
              'Clemente Ferreira'
            ],
            'Enfermagem'
          )}

          ${choice(
            'status',
            'Situação',
            [
              'Agendada',
              'Compareceu',
              'Faltou',
              'Remarcada',
              'Cancelada'
            ],
            'Agendada'
          )}

          ${area('outcome', 'Observações')}
          ${submit('Salvar consulta')}
        </form>
      `
    ) +
    card(
      'Atualizar consultas registradas',
      arr(x.visits).map((v, index) => `
        <div class="tb-record">
          <strong>
            ${fmt(v.date)} • ${esc(v.kind)}
          </strong>
          <p>
            ${esc(v.status)} •
            ${esc(v.outcome || '')}
          </p>
          <button
            type="button"
            class="tb-action"
            data-visit-index="${index}"
          >Atualizar situação</button>
        </div>
      `).join('') ||
      empty('Nenhuma consulta registrada.')
    );
}

function visitEdit(x) {
  const visit = arr(x.visits)[editVisitIndex];

  if (!visit) {
    return hero('Consulta não encontrada') +
      button('Voltar às consultas', 'consultas');
  }

  return hero('✏️ Atualizar consulta') +
    card(
      'Consulta registrada',
      `
        <form id="visitEditForm">
          ${line('Data', fmt(visit.date))}
          ${line('Tipo', visit.kind)}

          ${choice(
            'status',
            'Situação',
            [
              'Agendada',
              'Compareceu',
              'Faltou',
              'Remarcada',
              'Cancelada'
            ],
            visit.status
          )}

          ${area(
            'outcome',
            'Desfecho e observações',
            visit.outcome
          )}

          ${submit('Atualizar consulta')}
        </form>
      `
    );
}

/* CALENDÁRIO TDO */

function calendario(x) {
  const first = (
    new Date(
      Number(year),
      Number(month),
      1
    ).getDay() + 6
  ) % 7;

  const days = new Date(
    Number(year),
    Number(month) + 1,
    0
  ).getDate();

  const records = obj(x.dayRecords);
  const cells = Array(first).fill('<div></div>');

  for (let day = 1; day <= days; day++) {
    const date =
      `${ym()}-${String(day).padStart(2, '0')}`;

    const value = records[date] || '';

    const symbol =
      value === 'falta'
        ? '✕'
        : value
          ? '✓'
          : '·';

    cells.push(`
      <button
        type="button"
        class="tb-day ${esc(value)}"
        data-day="${date}"
        title="${esc(tdoLabel(value))}"
      >
        ${day}
        <span>${symbol}</span>
      </button>
    `);
  }

  const values = Object.entries(records)
    .filter(([date]) => date.startsWith(ym()))
    .map(([, value]) => value);

  const count = value =>
    values.filter(v => v === value).length;

  return hero('📅 Calendário TDO') +
    card(
      `${MONTHS[Number(month)]} de ${year}`,
      line('TDO observado', count('tdo')) +
      line('Comparecimentos', count('presenca')) +
      line('Faltas', count('falta')) +
      line('Tomadas informadas', count('informada')) +
      line('Retiradas', count('retirada')) +
      `
        <p>
          Selecione o tipo de registro e toque
          na data correspondente.
        </p>

        <div class="tb-choices">
          ${Object.entries(TDO_LABELS)
            .map(([value, label]) => `
              <label>
                <input
                  type="radio"
                  name="mark"
                  value="${value}"
                  ${mark === value ? 'checked' : ''}
                >
                ${esc(label)}
              </label>
            `).join('')}
        </div>

        <div class="tb-calendar">
          ${[
            'SEG', 'TER', 'QUA', 'QUI',
            'SEX', 'SÁB', 'DOM'
          ].map(day => `
            <div class="tb-head">${day}</div>
          `).join('')}

          ${cells.join('')}
        </div>

        <p class="tb-muted">
          Toque novamente na mesma marcação
          para solicitar a exclusão.
          Alterações e exclusões exigem justificativa.
        </p>

        <p class="tb-muted">
          Sem registro não significa falta.
          Retirada de medicação não comprova tomada.
        </p>

        <button
          type="button"
          class="tb-action"
          id="tbLoadTdoHistory"
        >📋 Consultar histórico auditado</button>

        <div id="tbTdoHistory"></div>
      `
    );
}

async function updateTdo(date) {
  const x = patient();

  if (!x) {
    throw Error('Selecione um paciente.');
  }

  const oldMark = obj(x.dayRecords)[date] || null;
  const newMark = oldMark === mark ? null : mark;

  const action = newMark === null
    ? 'REMOVER'
    : oldMark
      ? 'ALTERAR'
      : 'REGISTRAR';

  const message =
    `Paciente: ${x.name}\n` +
    `Data: ${fmt(date)}\n` +
    `Registro atual: ${tdoLabel(oldMark)}\n` +
    `Novo registro: ${tdoLabel(newMark)}\n\n` +
    `Deseja ${action} esta informação?`;

  if (!window.confirm(message)) return;

  let reason = '';

  if (oldMark !== null) {
    const answer = window.prompt(
      'Informe a justificativa da alteração ou exclusão:'
    );

    if (answer === null) return;

    reason = answer.trim();

    if (!reason) {
      alert('A justificativa é obrigatória.');
      return;
    }

    if (reason.length > 1000) {
      throw Error('Justificativa muito longa.');
    }
  }

  await api(
    `/api/patients/${encodeURIComponent(x.id)}/tdo`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        date,
        mark: newMark,
        expectedMark: oldMark,
        reason
      })
    }
  );

  await refresh();
}

async function showTdoHistory() {
  const x = patient();

  if (!x) {
    throw Error('Selecione um paciente.');
  }

  const records = await api(
    `/api/patients/${encodeURIComponent(x.id)}/tdo/history`
  );

  if (!Array.isArray(records)) {
    throw Error('Não foi possível consultar o histórico.');
  }

  const container = $('#tbTdoHistory');

  if (!container) return;

  if (!records.length) {
    container.innerHTML = empty(
      'Nenhuma alteração auditada registrada.'
    );
    return;
  }

  container.innerHTML = records.map(record => {
    const date = String(
      record.record_date || ''
    ).slice(0, 10);

    const timestamp = record.at
      ? new Date(record.at).toLocaleString('pt-BR')
      : 'Não informado';

    return `
      <div class="tb-record">
        <strong>${esc(fmt(date))}</strong>
        <p>
          Antes:
          ${esc(tdoLabel(record.previous_mark))}
        </p>
        <p>
          Depois:
          ${esc(tdoLabel(record.new_mark))}
        </p>
        <p>Alterado em: ${esc(timestamp)}</p>
        <p>Conta: ${esc(record.user_id)}</p>
        ${record.reason
          ? `<p>Justificativa: ${esc(record.reason)}</p>`
          : ''}
      </div>
    `;
  }).join('');
}

/* RETIRADAS */

function retiradas(x) {
  return hero('📦 Retiradas') +
    card(
      'Registrar entrega',
      `
        <form id="pickupForm">
          ${field(
            'date', 'Data da entrega', 'date',
            '',
            `required max="${nowDate()}"`
          )}

          ${field(
            'quantity',
            'Quantidade de doses',
            'number',
            '',
            'required min="1" max="1000"'
          )}

          ${field(
            'returnDate',
            'Próximo retorno',
            'date',
            '',
            'required'
          )}

          ${submit('Registrar retirada')}
        </form>
      `
    ) +
    card(
      'Histórico',
      order(x.pickups).map(v => `
        <div class="tb-record">
          <strong>${fmt(v.date)}</strong>
          <p>
            ${esc(v.quantity)} doses •
            Retorno ${fmt(v.returnDate)}
          </p>
        </div>
      `).join('') ||
      empty('Nenhuma retirada registrada.')
    );
}

/* FALTAS E BUSCA ATIVA */

function faltas(x) {
  const days = Object.entries(obj(x.dayRecords))
    .filter(([, value]) => value === 'falta')
    .map(([date]) => date)
    .sort()
    .reverse();

  return hero('🚨 Faltas e busca ativa') +
    card(
      'Faltas registradas',
      days.map(date =>
        line('Falta', fmt(date))
      ).join('') ||
      empty('Nenhuma falta registrada.')
    ) +
    card(
      'Registrar busca ativa',
      `
        <form id="contactForm">
          ${field(
            'date', 'Data', 'date',
            nowDate(),
            `required max="${nowDate()}"`
          )}

          ${choice(
            'type',
            'Contato',
            [
              'Busca ativa telefônica',
              'Visita domiciliar',
              'Contato com ACS/equipe',
              'Contato com serviço de referência',
              'Outro'
            ],
            'Busca ativa telefônica'
          )}

          ${area(
            'detail',
            'Resultado e providências'
          )}

          ${submit('Salvar busca ativa')}
        </form>
      `
    ) +
    card(
      'Histórico de contatos',
      order(x.contacts).map(c => `
        <div class="tb-record">
          <strong>
            ${fmt(c.date)} • ${esc(c.type)}
          </strong>
          <p>${esc(c.detail || '')}</p>
        </div>
      `).join('') ||
      empty('Nenhum contato registrado.')
    );
}

/* HISTÓRICO GERAL */

function historico(x) {
  const entries = [
    ...arr(x.events),

    ...arr(x.phaseHistory).map(e => ({
      date: e.date,
      type: 'Mudança de situação',
      detail:
        `${e.from || ''} → ${e.to || ''}. ` +
        `${e.notes || ''}`
    })),

    ...arr(x.weightHistory).map(e => ({
      date: e.date,
      type: 'Peso',
      detail: `${e.kg} kg`
    })),

    ...arr(x.bks).map(e => ({
      date: e.date,
      type: 'BK',
      detail: `${e.result}. ${e.notes || ''}`
    })),

    ...arr(x.rx).map(e => ({
      date: e.date,
      type: 'Raio X',
      detail: `${e.result}. ${e.notes || ''}`
    })),

    ...arr(x.visits).map(e => ({
      date: e.date,
      type: `Consulta ${e.kind}`,
      detail:
        `${e.status}. ${e.outcome || ''}`
    })),

    ...arr(x.pickups).map(e => ({
      date: e.date,
      type: 'Retirada',
      detail:
        `${e.quantity} doses. ` +
        `Retorno ${fmt(e.returnDate)}`
    })),

    ...arr(x.contacts).map(e => ({
      date: e.date,
      type: e.type,
      detail: e.detail
    }))
  ];

  return hero('📋 Histórico completo') +
    card(
      'Linha do tempo',
      order(entries).map(e => `
        <div class="tb-record">
          <strong>
            ${fmt(e.date)} • ${esc(e.type)}
          </strong>
          <p>${esc(e.detail || '')}</p>
        </div>
      `).join('') ||
      empty('Nenhum registro.')
    ) +
    card(
      'Histórico do calendário TDO',
      `
        <p>
          Consulte os registros e as alterações
          auditadas na aba Calendário TDO.
        </p>
        ${button('Abrir calendário TDO', 'calendario')}
      `
    );
}

/* NOVO PACIENTE */

function novo() {
  return hero('➕ Novo paciente') +
    card(
      'Cadastrar paciente fictício',
      `
        <form id="newPatientForm">
          ${field(
            'name', 'Nome', 'text', '',
            'required maxlength="200"'
          )}

          ${field(
            'start',
            'Início do tratamento',
            'date'
          )}

          ${field('sinan', 'SINAN')}
          ${field('pront', 'Prontuário')}

          ${submit('Cadastrar paciente')}
        </form>
      `
    );
}

/* INTERFACE */

function installStyle() {
  if ($('#tb-style')) return;

  const style = document.createElement('style');
  style.id = 'tb-style';

  style.textContent = `
    body {
      background: #edf7f8 !important;
      color: #244653;
    }

    #app {
      background: #edf7f8;
      min-height: 100vh;
    }

    #app nav {
      display: none !important;
    }

    #content {
      max-width: 900px;
      margin: auto;
      padding: 12px 12px 45px;
    }

    #content * {
      box-sizing: border-box;
    }

    #content .tb-hero {
      background: linear-gradient(
        135deg, #087e90, #15a99b
      );
      color: white;
      padding: 22px;
      border-radius: 22px;
      margin-bottom: 16px;
    }

    #content .tb-hero h1 {
      color: white;
      margin: 0 0 6px;
      font-size: 25px;
    }

    #content .tb-hero p {
      color: #e7fffc;
      margin: 5px 0;
    }

    #content .tb-menu {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      margin: 14px 0;
    }

    #content .tb-menu-btn {
      border: 0;
      border-radius: 19px;
      min-height: 110px;
      padding: 15px 8px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      color: #264653;
      font-weight: 700;
      font-size: 14px;
      cursor: pointer;
      text-align: center;
    }

    #content .tb-emoji {
      font-size: 35px;
    }

    #content .tb-blue { background: #d5edff; }
    #content .tb-green { background: #d7f5e6; }
    #content .tb-purple { background: #e9ddff; }
    #content .tb-yellow { background: #fff0c7; }
    #content .tb-pink { background: #ffe0e9; }
    #content .tb-orange { background: #ffe4d5; }
    #content .tb-mint { background: #d2f3f0; }

    #content .tb-stats {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 9px;
      margin-bottom: 17px;
    }

    #content .tb-stat {
      padding: 13px 5px;
      border-radius: 16px;
      text-align: center;
      background: white;
    }

    #content .tb-stat strong {
      display: block;
      font-size: 25px;
      color: #087e90;
    }

    #content .tb-stat span {
      font-size: 11px;
      color: #456773;
    }

    #content .tb-card {
      background: white;
      border-radius: 19px;
      padding: 18px;
      margin: 14px 0;
      box-shadow: 0 4px 16px #205b6810;
    }

    #content .tb-card h2 {
      font-size: 19px;
      color: #087e90;
      margin: 0 0 15px;
    }

    #content .tb-line {
      display: flex;
      justify-content: space-between;
      gap: 15px;
      border-bottom: 1px solid #edf1f3;
      padding: 11px 0;
      font-size: 13px;
    }

    #content .tb-line span {
      color: #57707b;
      flex: 1;
    }

    #content .tb-line strong {
      text-align: right;
      overflow-wrap: anywhere;
      flex: 1;
    }

    #content .tb-action,
    #content .tb-save,
    #content .tb-back {
      border: 0;
      border-radius: 13px;
      padding: 12px 15px;
      background: #087e90;
      color: white;
      font-weight: 700;
      cursor: pointer;
      margin: 5px 5px 5px 0;
    }

    #content .tb-back {
      background: #d5edff;
      color: #15566d;
      margin-bottom: 13px;
    }

    #content .tb-save {
      width: 100%;
      margin-top: 12px;
      padding: 15px;
      background: #079d8c;
    }

    #content .tb-person {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 15px 10px;
      border: 0;
      border-bottom: 1px solid #edf1f3;
      background: white;
      text-align: left;
      color: #244653;
    }

    #content .tb-person-text {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    #content .tb-person-text small {
      color: #66818b;
    }

    #content .tb-field {
      display: block;
      margin: 15px 0;
      font-weight: 600;
      font-size: 14px;
      color: #345664;
    }

    #content .tb-field input,
    #content .tb-field select,
    #content .tb-field textarea {
      display: block;
      width: 100%;
      margin-top: 7px;
      padding: 12px;
      background: #f8fbfc;
      border: 1px solid #cddfe4;
      border-radius: 12px;
      color: #243f4b;
      font-size: 16px;
      font-weight: 400;
    }

    #content .tb-record {
      border-left: 4px solid #13a49b;
      background: #f2faf9;
      border-radius: 8px;
      padding: 12px;
      margin: 9px 0;
      overflow-wrap: anywhere;
    }

    #content .tb-muted {
      color: #6c858d;
      font-size: 13px;
    }

    #content .tb-alert {
      background: #ffe4de;
      color: #923c32;
      padding: 12px;
      border-radius: 12px;
      margin: 8px 0;
    }

    #content .tb-calendar {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 4px;
      margin-top: 12px;
    }

    #content .tb-day {
      border: 0;
      border-radius: 9px;
      background: #edf3f6;
      padding: 10px 2px;
      font-size: 12px;
      min-height: 48px;
      color: #244653;
      cursor: pointer;
    }

    #content .tb-day span {
      display: block;
      font-size: 17px;
      margin-top: 4px;
    }

    #content .tb-day.tdo,
    #content .tb-day.presenca {
      background: #bcebd3;
    }

    #content .tb-day.falta {
      background: #ffc9c4;
    }

    #content .tb-day.informada {
      background: #fff0ba;
    }

    #content .tb-day.retirada {
      background: #dcd0ff;
    }

    #content .tb-head {
      font-size: 10px;
      text-align: center;
      font-weight: 700;
    }

    #content .tb-choices label {
      display: inline-block;
      margin: 7px 9px 7px 0;
      font-size: 13px;
    }

    #content .tb-choices input {
      width: auto;
      display: inline;
    }

    @media (min-width: 700px) {
      #content .tb-menu {
        grid-template-columns: repeat(
          3, minmax(0, 1fr)
        );
      }
    }
  `;

  document.head.appendChild(style);
}

function render() {
  if (!loggedIn || $('#app')?.hidden) return;

  installStyle();

  const selector = $('#patient');

  if (selector) {
    selector.innerHTML = patients.map(x => `
      <option
        value="${esc(x.id)}"
        ${String(x.id) === String(selected)
          ? 'selected'
          : ''}
      >${esc(x.name)}</option>
    `).join('') ||
      '<option value="">Sem pacientes</option>';
  }

  if ($('#year')) $('#year').value = year;
  if ($('#month')) $('#month').value = month;

  const x = current();

  try {
    let html = '';

    if (view === 'painel') {
      html = painel();
    } else if (view === 'novo') {
      html = novo();
    } else if (view === 'pacientes') {
      html = listing(
        '👥 Todos os pacientes',
        () => true
      );
    } else if (view === 'primeira') {
      html = listing(
        '💊 Primeira fase',
        q => state(q) === 'Intensiva'
      );
    } else if (view === 'segunda') {
      html = listing(
        '🌿 Segunda fase',
        q => state(q) === 'Manutenção'
      );
    } else if (view === 'pausados') {
      html = listing(
        '⏸️ Interrompidos',
        q => state(q) === 'Pausado'
      );
    } else if (view === 'abandonos') {
      html = listing(
        '⚠️ Abandono',
        q => state(q) === 'Abandono'
      );
    } else if (view === 'encerrados') {
      html = listing(
        '🏁 Encerrados',
        q => state(q) === 'Encerrado'
      );
    } else if (!x) {
      html = hero('Nenhum paciente') +
        card(
          'Cadastro',
          button('Cadastrar paciente', 'novo')
        );
    } else {
      const screens = {
        ficha,
        identificacao,
        situacao,
        tratamento,
        exames,
        consultas,
        visitEdit,
        calendario,
        retiradas,
        faltas,
        historico
      };

      html = (screens[view] || ficha)(x);
    }

    $('#content').innerHTML = html;
  } catch (error) {
    console.error('Erro na interface:', error);

    $('#content').innerHTML = card(
      'Erro ao exibir',
      `
        <p>${esc(error.message)}</p>
        ${button('Voltar', 'painel')}
      `
    );
  }

  bind();
}

/* EVENTOS */

function bind() {
  document.querySelectorAll(
    '#content [data-view]'
  ).forEach(buttonElement => {
    buttonElement.onclick = () => {
      view = buttonElement.dataset.view;
      filter = '';
      render();
      window.scrollTo(0, 0);
    };
  });

  document.querySelectorAll(
    '#content [data-patient]'
  ).forEach(buttonElement => {
    buttonElement.onclick = () => {
      selected = buttonElement.dataset.patient;
      view = 'ficha';
      filter = '';
      render();
      window.scrollTo(0, 0);
    };
  });

  const search = $('#tbSearch');

  if (search) {
    search.oninput = () => {
      filter = search.value.toLowerCase();

      $('#tbList')
        .querySelectorAll('[data-patient]')
        .forEach(buttonElement => {
          buttonElement.hidden =
            !buttonElement
              .querySelector('strong')
              .textContent
              .toLowerCase()
              .includes(filter);
        });
    };
  }

  document.querySelectorAll(
    '#content [name="mark"]'
  ).forEach(input => {
    input.onchange = () => {
      mark = input.value;
    };
  });

  document.querySelectorAll(
    '#content [data-day]'
  ).forEach(buttonElement => {
    buttonElement.onclick = () => safe(
      () => updateTdo(buttonElement.dataset.day)
    );
  });

  const tdoHistory = $('#tbLoadTdoHistory');

  if (tdoHistory) {
    tdoHistory.onclick = () => safe(
      showTdoHistory
    );
  }

  document.querySelectorAll(
    '#content [data-visit-index]'
  ).forEach(buttonElement => {
    buttonElement.onclick = () => {
      editVisitIndex = Number(
        buttonElement.dataset.visitIndex
      );

      view = 'visitEdit';
      render();
    };
  });

  const forms = [
    [
      'newPatientForm',
      async form => {
        const data = Object.fromEntries(
          new FormData(form)
        );

        const created = await api(
          '/api/patients',
          {
            method: 'POST',
            body: JSON.stringify(data)
          }
        );

        selected = created.id;
        view = 'ficha';
        await refresh();
      }
    ],

    [
      'identityForm',
      async form => {
        const data = Object.fromEntries(
          new FormData(form)
        );

        await save(data);
        view = 'ficha';
        render();
      }
    ],

    [
      'statusForm',
      async form => {
        const x = current();

        const data = Object.fromEntries(
          new FormData(form)
        );

        if (!data.reason.trim()) {
          throw Error('Informe a justificativa.');
        }

        if (data.date > nowDate()) {
          throw Error('Data futura não permitida.');
        }

        if (
          data.destination === 'Encerrado' &&
          data.outcome === 'Não informado'
        ) {
          throw Error('Informe o desfecho.');
        }

        const previous = state(x);
        const patch = {};

        if (
          ['Pausado', 'Abandono'].includes(
            data.destination
          )
        ) {
          patch.status = data.destination;
          patch.phase = x.phase || 'Não informada';
        } else if (
          data.destination === 'Encerrado'
        ) {
          patch.status = 'Encerrado';
          patch.phase = 'Encerrado';
          patch.actualEnd = data.date;
          patch.outcome = data.outcome;
        } else {
          patch.status = 'Ativo';
          patch.phase = data.destination;
          patch.actualEnd = '';
          patch.outcome = 'Não informado';
        }

        patch.phaseHistory = [
          ...arr(x.phaseHistory),
          {
            date: data.date,
            from: previous,
            to: data.destination,
            notes: data.reason
          }
        ];

        await save(patch);
        view = 'ficha';
        render();
      }
    ],

    [
      'treatmentForm',
      async form => {
        const x = current();

        const data = Object.fromEntries(
          new FormData(form)
        );

        if (data.date > nowDate()) {
          throw Error('Data futura não permitida.');
        }

        if (
          data.scheme !== (
            x.scheme || 'Não informado'
          ) &&
          !data.reason.trim()
        ) {
          throw Error(
            'Justifique a alteração do esquema.'
          );
        }

        const patch = {
          start: data.start,
          expectedEnd: data.expectedEnd,
          scheme: data.scheme,
          mode: data.mode,
          careSite: data.careSite,
          notes: data.notes
        };

        const changed = [
          'start',
          'expectedEnd',
          'scheme',
          'mode',
          'careSite',
          'notes'
        ].some(
          key =>
            String(patch[key] || '') !==
            String(x[key] || '')
        );

        if (changed) {
          patch.events = [
            ...arr(x.events),
            {
              date: data.date,
              type: 'Atualização do tratamento',
              detail:
                data.reason ||
                'Dados do tratamento atualizados'
            }
          ];
        }

        if (data.weight) {
          const kg = Number(data.weight);

          if (
            !Number.isFinite(kg) ||
            kg <= 0
          ) {
            throw Error('Peso inválido.');
          }

          patch.weightHistory = [
            ...arr(x.weightHistory),
            {
              date: data.date,
              kg,
              notes: data.reason
            }
          ];
        }

        if (!changed && !data.weight) {
          throw Error(
            'Nenhuma alteração informada.'
          );
        }

        await save(patch);
        view = 'ficha';
        render();
      }
    ],

    [
      'examForm',
      async form => {
        const x = current();

        const data = Object.fromEntries(
          new FormData(form)
        );

        if (data.date > nowDate()) {
          throw Error('Data futura não permitida.');
        }

        const record = {
          date: data.date,
          result: data.result,
          notes: data.notes
        };

        await save(
          data.type === 'BK'
            ? {
                bks: [
                  ...arr(x.bks),
                  record
                ]
              }
            : {
                rx: [
                  ...arr(x.rx),
                  record
                ]
              }
        );
      }
    ],

    [
      'visitForm',
      async form => {
        const x = current();

        const data = Object.fromEntries(
          new FormData(form)
        );

        if (!data.date) {
          throw Error(
            'Informe a data da consulta.'
          );
        }

        await save({
          visits: [
            ...arr(x.visits),
            data
          ]
        });
      }
    ],

    [
      'visitEditForm',
      async form => {
        const x = current();

        const visits = arr(x.visits).map(
          v => ({ ...v })
        );

        if (!visits[editVisitIndex]) {
          throw Error(
            'Consulta não encontrada.'
          );
        }

        const data = Object.fromEntries(
          new FormData(form)
        );

        visits[editVisitIndex] = {
          ...visits[editVisitIndex],
          status: data.status,
          outcome: data.outcome
        };

        await save({ visits });
        view = 'consultas';
        render();
      }
    ],

    [
      'pickupForm',
      async form => {
        const x = current();

        const data = Object.fromEntries(
          new FormData(form)
        );

        if (
          data.date > nowDate() ||
          data.returnDate <= data.date
        ) {
          throw Error('Verifique as datas.');
        }

        await save({
          pickups: [
            ...arr(x.pickups),
            {
              ...data,
              quantity: Number(data.quantity)
            }
          ]
        });
      }
    ],

    [
      'contactForm',
      async form => {
        const x = current();

        const data = Object.fromEntries(
          new FormData(form)
        );

        if (!data.detail.trim()) {
          throw Error(
            'Descreva o resultado da busca ativa.'
          );
        }

        await save({
          contacts: [
            ...arr(x.contacts),
            data
          ]
        });
      }
    ]
  ];

  for (const [id, handler] of forms) {
    const form = $('#' + id);

    if (form) {
      form.onsubmit = event => {
        event.preventDefault();
        safe(() => handler(form));
      };
    }
  }
}

/* INICIALIZAÇÃO */

function start() {
  const loginForm = $('#loginForm');

  if (loginForm) {
    loginForm.onsubmit = login;
  }

  const logoutButton = $('#logout');

  if (logoutButton) {
    logoutButton.onclick = () => safe(
      async () => {
        await api('/api/logout', {
          method: 'POST'
        });

        authAttempt++;
        patients = [];
        selected = '';
        showLogin('');
      }
    );
  }

  const newButton = $('#new');

  if (newButton) {
    newButton.onclick = () => {
      view = 'novo';
      render();
    };
  }

  const patientSelector = $('#patient');

  if (patientSelector) {
    patientSelector.onchange = event => {
      selected = event.target.value;
      view = 'ficha';
      render();
    };
  }

  document.querySelectorAll(
    'nav button'
  ).forEach(buttonElement => {
    buttonElement.onclick = () => {
      view = buttonElement.dataset.view;
      render();
    };
  });

  const yearSelector = $('#year');
  const monthSelector = $('#month');

  if (yearSelector) {
    yearSelector.value = year;

    yearSelector.onchange = event => {
      year = event.target.value;
      render();
    };
  }

  if (monthSelector) {
    monthSelector.innerHTML = MONTHS.map(
      (name, index) => `
        <option value="${index}">
          ${name}
        </option>
      `
    ).join('');

    monthSelector.value = month;

    monthSelector.onchange = event => {
      month = event.target.value;
      render();
    };
  }

  installStyle();
  initializeApp();
}

if (document.readyState === 'loading') {
  document.addEventListener(
    'DOMContentLoaded',
    start,
    { once: true }
  );
} else {
  start();
}

