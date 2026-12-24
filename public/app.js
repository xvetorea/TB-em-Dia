
'use strict';

/*
  TB EM DIA
  UBS Costa Melo

  Painel, pacientes, tratamento, exames,
  consultas, TDO auditado, busca ativa
  e histórico.

  Os registros são armazenados pelo servidor.
  O sistema não substitui avaliação clínica.
*/

const $ = selector => document.querySelector(selector);

const $$ = selector =>
  Array.from(document.querySelectorAll(selector));

const PHOTO = '/IMG_1603.png';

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

function localDate(value) {
  const d = new Date(`${value}T12:00:00`);

  return Number.isNaN(d.getTime()) ? null : d;
}

function dateString(d) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-');
}

const esc = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    character => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[character]
  );

const arr = value =>
  Array.isArray(value) ? value : [];

const obj = value =>
  value &&
  typeof value === 'object' &&
  !Array.isArray(value)
    ? value
    : {};

const fmt = value =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))
    ? String(value).split('-').reverse().join('/')
    : 'Não informado';

const order = values =>
  arr(values).slice().sort(
    (a, b) =>
      String(b.date || '').localeCompare(
        String(a.date || '')
      )
  );

const last = values => order(values)[0];

let patients = [];
let selected = '';
let view = 'painel';
let year = nowDate().slice(0, 4);
let month = String(Number(nowDate().slice(5, 7)) - 1);
let mark = 'tdo';
let filter = '';
let busy = false;
let loggedIn = false;
let authAttempt = 0;
let editVisitIndex = -1;

const ym = () =>
  `${year}-${String(Number(month) + 1).padStart(2, '0')}`;

const current = () =>
  patients.find(
    x => String(x.id) === String(selected)
  );

/* SITUAÇÃO E FASE SÃO INFORMAÇÕES DISTINTAS */

function situation(x) {
  if (
    x.status === 'Encerrado' ||
    x.phase === 'Encerrado'
  ) {
    return 'Encerrado';
  }

  if (x.status === 'Abandono') return 'Abandono';
  if (x.status === 'Pausado') return 'Pausado';
  if (x.status === 'Ativo') return 'Ativo';

  return 'Não informada';
}

function phase(x) {
  return x.phase || 'Não informada';
}

function state(x) {
  const status = situation(x);

  if (status !== 'Ativo') return status;

  if (phase(x) === 'Manutenção') {
    return 'Manutenção';
  }

  if (phase(x) === 'Intensiva') {
    return 'Intensiva';
  }

  if (phase(x) === 'Intensiva prolongada') {
    return 'Intensiva prolongada';
  }

  return 'Ativo';
}

function active(x) {
  return situation(x) === 'Ativo';
}

function upcoming(x) {
  return arr(x.visits)
    .filter(v =>
      v.status === 'Agendada' &&
      v.date >= nowDate()
    )
    .sort((a, b) =>
      String(a.date).localeCompare(String(b.date))
    )[0];
}

function weekBounds() {
  const today = localDate(nowDate());
  const offset = (today.getDay() + 6) % 7;

  const monday = new Date(today);
  monday.setDate(monday.getDate() - offset);

  const sunday = new Date(monday);
  sunday.setDate(sunday.getDate() + 6);

  return {
    start: dateString(monday),
    end: dateString(sunday)
  };
}

function weeklyConsultations() {
  const week = weekBounds();

  return patients.reduce(
    (total, x) =>
      total + arr(x.visits).filter(
        v =>
          v.date >= week.start &&
          v.date <= week.end &&
          ['Agendada', 'Compareceu'].includes(v.status)
      ).length,
    0
  );
}

function icon(name, size = 22) {
  const paths = {
    home:
      '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',

    users:
      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',

    user:
      '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',

    plus:
      '<path d="M12 5v14M5 12h14"/>',

    calendar:
      '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',

    pill:
      '<path d="m10.5 20.5 10-10a6.36 6.36 0 0 0-9-9l-10 10a6.36 6.36 0 0 0 9 9zM8.5 8.5l7 7"/>',

    flask:
      '<path d="M9 3h6M10 3v7L4 20a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1l-6-10V3M8 15h8"/>',

    chart:
      '<path d="M3 3v18h18M7 16v-4M12 16V8M17 16V5"/>',

    book:
      '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20"/>',

    settings:
      '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.5-2.3 1a7 7 0 0 0-1.7-1L14.5 3h-4l-.4 3a7 7 0 0 0-1.7 1l-2.3-1-2 3.5 2 1.5a7 7 0 0 0 0 2l-2 1.5 2 3.5 2.3-1a7 7 0 0 0 1.7 1l.4 3h4l.4-3a7 7 0 0 0 1.7-1l2.3 1 2-3.5-2-1.5a7 7 0 0 0 .1-1z"/>',

    search:
      '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',

    filter:
      '<path d="M4 7h16M7 12h10M10 17h4"/>',

    chevron:
      '<path d="m9 18 6-6-6-6"/>',

    alert:
      '<path d="M12 3 2 21h20zM12 9v5M12 18h.01"/>',

    check:
      '<path d="m4 12 5 5L20 6"/>',

    more:
      '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',

    building:
      '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-5h6v5M8 7h2M14 7h2M8 11h2M14 11h2"/>',

    clipboard:
      '<rect x="5" y="5" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="5" rx="1"/><path d="M9 12h6M9 16h6"/>',

    clock:
      '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',

    box:
      '<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 5 9-5M12 12v9"/>'
  };

  return `
    <svg
      width="${size}"
      height="${size}"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >${paths[name] || paths.clipboard}</svg>
  `;
}

/* COMPONENTES */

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
        ${options.map(option => `
          <option
            value="${esc(option)}"
            ${option === value ? 'selected' : ''}
          >${esc(option)}</option>
        `).join('')}
      </select>
    </label>
  `;
}

function area(name, label, value = '') {
  return `
    <label class="tb-field">
      ${esc(label)}
      <textarea name="${esc(name)}" rows="3">${esc(value)}</textarea>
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

function empty(message) {
  return `<p class="tb-muted">${esc(message)}</p>`;
}

function hero(title) {
  return `
    <button
      type="button"
      class="tb-back"
      data-view="painel"
    >← Voltar ao início</button>

    <section class="tb-section-hero">
      <h1>${esc(title)}</h1>
      <p>${esc(current()?.name || 'TB em Dia')}</p>
    </section>
  `;
}

function person(x) {
  const status = state(x);

  const statusClass =
    status === 'Encerrado'
      ? 'tb-status-closed'
      : ['Abandono', 'Pausado'].includes(status)
        ? 'tb-status-alert'
        : 'tb-status-active';

  return `
    <button
      type="button"
      class="tb-person"
      data-patient="${esc(x.id)}"
    >
      <span class="tb-person-avatar">
        ${icon('user', 20)}
      </span>

      <span class="tb-person-text">
        <strong>${esc(x.name || 'Sem nome')}</strong>

        <small>
          SINAN: ${esc(x.sinan || 'Não informado')}
        </small>

        <small>
          ${esc(x.scheme || 'Esquema não informado')}
          · ${esc(x.mode || 'Modalidade não informada')}
        </small>
      </span>

      <span class="tb-status-pill ${statusClass}">
        ${esc(status)}
      </span>

      ${icon('chevron', 15)}
    </button>
  `;
}

function menu(name, title, target, color, description) {
  return `
    <button
      type="button"
      class="tb-menu-btn ${esc(color)}"
      data-view="${esc(target)}"
    >
      <span class="tb-menu-icon">
        ${icon(name)}
      </span>

      <span class="tb-menu-title">
        ${esc(title)}
      </span>

      <small>${esc(description)}</small>
    </button>
  `;
}

/* SERVIDOR */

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
  } catch {
    throw Error(
      'Não foi possível conectar ao servidor. ' +
      'Verifique sua internet.'
    );
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(
      data?.error ||
      `Erro ${response.status} ao acessar o servidor.`
    );

    error.status = response.status;
    throw error;
  }

  return data;
}

function showLoginError(message) {
  const element = $('#loginError');
  if (!element) return;

  element.textContent = message;
  element.hidden = !message;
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

async function refresh() {
  const data = await api('/api/patients');

  if (!Array.isArray(data)) {
    throw Error('O servidor retornou uma lista inválida.');
  }

  patients = data;

  if (!patients.some(
    x => String(x.id) === String(selected)
  )) {
    selected = patients[0]?.id || '';
  }

  render();
}

async function save(patch) {
  const x = current();

  if (!x) throw Error('Selecione um paciente.');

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
      showLogin('Sua sessão expirou. Entre novamente.');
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

/* LOGIN */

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

  const submitButton = $(
    '#loginForm button[type="submit"]'
  );

  if (submitButton) {
    submitButton.disabled = true;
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
      if (error.status === 401) {
        showLogin(
          'O servidor aceitou o login, ' +
          'mas não manteve a sessão.'
        );
      } else {
        showLoadError(error);
      }
    }
  } catch (error) {
    showLogin(
      error.status === 401
        ? 'Usuário ou senha não aceitos pelo servidor.'
        : error.message
    );
  } finally {
    busy = false;

    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = 'Entrar';
    }
  }
}

function showLoadError(error) {
  if (!$('#content')) return;

  $('#content').innerHTML = card(
    'Não foi possível carregar',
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
        showLoadError(error);
      }
    }
  } catch (error) {
    if (attempt !== authAttempt) return;

    showLogin(
      error.status === 401
        ? ''
        : 'Não foi possível verificar a sessão.'
    );
  }
}

/* ALERTAS */

function bkRecordsInMonth(x) {
  return arr(x.bks).filter(
    b => String(b.date || '').startsWith(ym())
  );
}

function bkSituation(x) {
  const records = bkRecordsInMonth(x);

  if (!records.length) {
    return 'Sem registro no mês';
  }

  const performed = records.some(
    b => !['Não realizado'].includes(b.result)
  );

  if (!performed) {
    return 'Registrado como não realizado';
  }

  const waiting = records.some(
    b => b.result === 'Aguardando resultado'
  );

  if (waiting) {
    return 'Há resultado pendente';
  }

  return 'Há exame registrado';
}

function alertItems(x) {
  if (!active(x)) return [];

  const alerts = [];

  if (
    x.start &&
    ym() >= String(x.start).slice(0, 7) &&
    ym() <= nowDate().slice(0, 7)
  ) {
    const bk = bkSituation(x);

    if (bk === 'Sem registro no mês') {
      alerts.push(
        'Verificar indicação e registro do BK neste mês.'
      );
    } else if (
      bk === 'Registrado como não realizado'
    ) {
      alerts.push(
        'BK consta como não realizado neste mês.'
      );
    } else if (
      bk === 'Há resultado pendente'
    ) {
      alerts.push(
        'Há resultado de BK aguardando atualização.'
      );
    }
  }

  if (
    Object.entries(obj(x.dayRecords)).some(
      ([date, value]) =>
        date.startsWith(ym()) &&
        value === 'falta'
    )
  ) {
    alerts.push(
      'Há falta registrada no calendário TDO.'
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

  return alerts;
}

function pendingPatient(x) {
  const alerts = alertItems(x);

  return `
    <div class="tb-record">
      <button
        type="button"
        class="tb-action"
        data-patient="${esc(x.id)}"
      >
        ${esc(x.name || 'Paciente sem nome')}
        ${icon('chevron', 15)}
      </button>

      ${alerts.map(message => `
        <p class="tb-muted">
          ${icon('alert', 15)}
          ${esc(message)}
        </p>
      `).join('')}
    </div>
  `;
}

/* PAINEL PRINCIPAL */

function painel() {
  const activePatients = patients.filter(active);

  const closed = patients.filter(
    x => situation(x) === 'Encerrado'
  ).length;

  const pendingPatients = activePatients.filter(
    x => alertItems(x).length > 0
  );

  const items = [
    [
      'plus',
      'Novo paciente',
      'novo',
      'tb-soft-sage',
      'Cadastrar novo caso'
    ],
    [
      'users',
      'Pacientes',
      'pacientes',
      'tb-soft-cream',
      'Cadastros e busca'
    ],
    [
      'pill',
      'TDO',
      'calendario',
      'tb-soft-sage',
      'Acompanhar doses'
    ],
    [
      'calendar',
      'Consultas',
      'consultas',
      'tb-soft-neutral',
      'Agendar e registrar'
    ],
    [
      'flask',
      'Exames',
      'exames',
      'tb-soft-terracotta',
      'BK, raio X e outros'
    ],
    [
      'chart',
      'Relatórios',
      'relatorios',
      'tb-soft-cream',
      'Indicadores'
    ],
    [
      'book',
      'Protocolos',
      'protocolos',
      'tb-soft-sage',
      'Fluxos e orientações'
    ],
    [
      'settings',
      'Configurações',
      'configuracoes',
      'tb-soft-neutral',
      'Unidade e preferências'
    ]
  ];

  return `
    <section class="tb-home-hero">
      <div class="tb-home-copy">
        <span class="tb-eyebrow">
          CUIDADO E ACOMPANHAMENTO
        </span>

        <h1>
          Cuidar hoje para um amanhã
          sem tuberculose.
        </h1>

        <p>
          Atenção, acompanhamento e adesão
          em cada etapa.
        </p>
      </div>

      <div class="tb-home-art">
        <img
          src="${PHOTO}"
          alt="Profissional de enfermagem"
          loading="eager"
        >
      </div>
    </section>

    <div class="tb-searchbar">
      <input
        id="tbHomeSearch"
        type="search"
        placeholder="Buscar nome, SINAN ou prontuário..."
        aria-label="Buscar paciente"
      >

      <button
        type="button"
        class="tb-search-filter"
        data-view="pacientes"
        aria-label="Abrir lista de pacientes"
      >
        ${icon('filter', 20)}
      </button>
    </div>

    <div class="tb-stats">
      <div class="tb-stat">
        <span class="tb-stat-icon">
          ${icon('users', 17)}
        </span>
        <strong>${activePatients.length}</strong>
        <span>Em tratamento</span>
      </div>

      <div class="tb-stat">
        <span class="tb-stat-icon">
          ${icon('check', 17)}
        </span>
        <strong>${closed}</strong>
        <span>Encerrados</span>
      </div>

      <div class="tb-stat">
        <span class="tb-stat-icon">
          ${icon('alert', 17)}
        </span>
        <strong>${pendingPatients.length}</strong>
        <span>Com pendências</span>
      </div>

      <div class="tb-stat">
        <span class="tb-stat-icon">
          ${icon('calendar', 17)}
        </span>
        <strong>${weeklyConsultations()}</strong>
        <span>Consultas da semana</span>
      </div>
    </div>

    <div class="tb-section-heading">
      <h2>Funcionalidades</h2>
    </div>

    <div class="tb-menu">
      ${items.map(item => menu(...item)).join('')}
    </div>

    <section class="tb-card">
      <div class="tb-section-heading">
        <h2>Pacientes em tratamento</h2>

        <button
          type="button"
          class="tb-back"
          data-view="pacientes"
        >Ver todos</button>
      </div>

      <div id="tbHomeResults">
        ${
          activePatients.slice(0, 6).map(person).join('') ||
          empty('Nenhum paciente em tratamento cadastrado.')
        }
      </div>
    </section>

    ${
      pendingPatients.length
        ? card(
            'Pendências de acompanhamento',
            pendingPatients
              .slice(0, 5)
              .map(pendingPatient)
              .join('')
          )
        : ''
    }
  `;
}

function listing(title, predicate) {
  const list = patients.filter(predicate);

  return hero(title) + card(
    title,
    `
      <label class="tb-field">
        Buscar paciente
        <input
          id="tbSearch"
          type="search"
          placeholder="Nome, SINAN ou prontuário"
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

/* FICHA INDIVIDUAL */

function ficha(x) {
  const bk = last(x.bks);
  const rx = last(x.rx);
  const visit = upcoming(x);
  const recent = last(x.visits);

  return hero('Ficha individual') +
    card(
      esc(x.name),
      line('Situação', situation(x)) +
      line('Fase', phase(x)) +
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
          ? `${fmt(bk.date)} · ${bk.result}`
          : 'Não registrado'
      ) +
      line(
        'Último raio X',
        rx
          ? `${fmt(rx.date)} · ${rx.result}`
          : 'Não registrado'
      ) +
      line(
        'Última consulta',
        recent
          ? `${fmt(recent.date)} · ${recent.status}`
          : 'Não registrada'
      ) +
      line(
        'Próxima consulta',
        visit
          ? `${fmt(visit.date)} · ${visit.kind}`
          : 'Não agendada'
      ) +
      line('SINAN', x.sinan) +
      line('Prontuário', x.pront) +
      alertItems(x).map(message => `
        <div class="tb-alert">
          ${icon('alert', 17)}
          ${esc(message)}
        </div>
      `).join('') +
      `
        <div class="tb-actions">
          ${button('Editar identificação', 'identificacao')}
          ${button('Fase e situação', 'situacao')}
          ${button('Tratamento', 'tratamento')}
          ${button('Exames', 'exames')}
          ${button('Consultas', 'consultas')}
          ${button('Calendário TDO', 'calendario')}
          ${button('Retiradas', 'retiradas')}
          ${button('Faltas e busca ativa', 'faltas')}
          ${button('Histórico', 'historico')}
        </div>
      `
    ) +
    card(
      'Observações gerais',
      `<p>${esc(x.notes || 'Nenhuma observação.')}</p>`
    );
}

function identificacao(x) {
  return hero('Identificação') +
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

/* FASE E SITUAÇÃO */

function situacao(x) {
  return hero('Fase e situação') +
    card(
      'Registrar mudança',
      `
        <p class="tb-muted">
          Registre somente mudanças confirmadas
          pela equipe e documentadas no atendimento.
        </p>

        <form id="statusForm">
          ${line('Situação atual', situation(x))}
          ${line('Fase atual', phase(x))}

          ${choice(
            'destination',
            'Nova situação ou fase',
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
            'date',
            'Data da mudança',
            'date',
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

          ${area('reason', 'Justificativa obrigatória')}
          ${submit('Confirmar mudança')}
        </form>
      `
    );
}

/* TRATAMENTO */

function tratamento(x) {
  return hero('Tratamento') +
    card(
      'Dados do tratamento',
      `
        <form id="treatmentForm">
          ${field(
            'start',
            'Início do tratamento',
            'date',
            x.start
          )}

          ${field(
            'expectedEnd',
            'Término previsto',
            'date',
            x.expectedEnd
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
            'weight',
            'Peso atual (kg)',
            'number',
            '',
            'min="1" max="400" step="0.1"'
          )}

          ${field(
            'date',
            'Data do registro',
            'date',
            nowDate(),
            `required max="${nowDate()}"`
          )}

          ${area('notes', 'Observações gerais', x.notes)}
          ${area('reason', 'Justificativa de mudanças')}

          ${submit('Salvar tratamento')}
        </form>

        ${button('Alterar fase ou situação', 'situacao')}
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

  return hero('Exames') +
    card(
      'Resumo',
      line(
        'Último BK',
        bk
          ? `${fmt(bk.date)} · ${bk.result}`
          : 'Não registrado'
      ) +
      line(
        'Último raio X',
        rx
          ? `${fmt(rx.date)} · ${rx.result}`
          : 'Não registrado'
      ) +
      line(
        'BK no mês selecionado',
        bkSituation(x)
      )
    ) +
    card(
      'Novo exame',
      `
        <form id="examForm">
          ${choice(
            'type',
            'Exame',
            ['BK', 'Raio X'],
            'BK'
          )}

          ${field(
            'date',
            'Data',
            'date',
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
            ${fmt(e.date)} ·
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

  return hero('Consultas') +
    card(
      'Agenda',
      line(
        'Próxima consulta',
        visit
          ? `${fmt(visit.date)} · ${visit.kind}`
          : 'Não agendada'
      )
    ) +
    card(
      'Cadastrar consulta',
      `
        <form id="visitForm">
          ${field('date', 'Data', 'date', '', 'required')}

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
      'Consultas registradas',
      arr(x.visits).map((v, index) => `
        <div class="tb-record">
          <strong>
            ${fmt(v.date)} · ${esc(v.kind)}
          </strong>

          <p>
            ${esc(v.status)} ·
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

  return hero('Atualizar consulta') +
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
        title="${esc(TDO_LABELS[value] || 'Sem registro')}"
        aria-label="${esc(
          `${fmt(date)}: ${TDO_LABELS[value] || 'Sem registro'}`
        )}"
      >
        ${day}
        <small>${symbol}</small>
      </button>
    `);
  }

  const values = Object.entries(records)
    .filter(([date]) => date.startsWith(ym()))
    .map(([, value]) => value);

  const count = value =>
    values.filter(v => v === value).length;

  return hero('Calendário TDO') +
    card(
      `${MONTHS[Number(month)]} de ${year}`,
      line('TDO observado', count('tdo')) +
      line('Comparecimentos', count('presenca')) +
      line('Faltas', count('falta')) +
      line('Tomadas informadas', count('informada')) +
      line('Retiradas', count('retirada')) +
      `
        <p class="tb-muted">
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
        >Consultar histórico auditado</button>

        <div id="tbTdoHistory"></div>
      `
    );
}

async function updateTdo(date) {
  const x = current();

  if (!x) throw Error('Selecione um paciente.');

  if (date > nowDate()) {
    throw Error(
      'Não é permitido registrar TDO em data futura.'
    );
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
    `Registro atual: ${TDO_LABELS[oldMark] || 'Sem registro'}\n` +
    `Novo registro: ${TDO_LABELS[newMark] || 'Sem registro'}\n\n` +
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
      throw Error('A justificativa é obrigatória.');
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
  const x = current();

  if (!x) throw Error('Selecione um paciente.');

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
          ${esc(TDO_LABELS[record.previous_mark] || 'Sem registro')}
        </p>

        <p>
          Depois:
          ${esc(TDO_LABELS[record.new_mark] || 'Sem registro')}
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
  return hero('Retiradas') +
    card(
      'Registrar entrega',
      `
        <form id="pickupForm">
          ${field(
            'date',
            'Data da entrega',
            'date',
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
            ${esc(v.quantity)} doses ·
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

  return hero('Faltas e busca ativa') +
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
            'date',
            'Data',
            'date',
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
            ${fmt(c.date)} · ${esc(c.type)}
          </strong>

          <p>${esc(c.detail || '')}</p>
        </div>
      `).join('') ||
      empty('Nenhum contato registrado.')
    );
}

/* HISTÓRICO */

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
      detail: `${e.status}. ${e.outcome || ''}`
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

  return hero('Histórico completo') +
    card(
      'Linha do tempo',
      order(entries).map(e => `
        <div class="tb-record">
          <strong>
            ${fmt(e.date)} · ${esc(e.type)}
          </strong>

          <p>${esc(e.detail || '')}</p>
        </div>
      `).join('') ||
      empty('Nenhum registro.')
    ) +
    card(
      'Auditoria TDO',
      `
        <p>
          As alterações de doses são consultadas
          no calendário TDO.
        </p>

        ${button('Abrir calendário TDO', 'calendario')}
      `
    );
}

/* NOVO PACIENTE */

function novo() {
  return hero('Novo paciente') +
    card(
      'Cadastrar paciente',
      `
        <form id="newPatientForm">
          ${field(
            'name',
            'Nome',
            'text',
            '',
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

/* RELATÓRIOS */

function relatorios() {
  const activePatients = patients.filter(active);

  const categories = [
    'Intensiva',
    'Intensiva prolongada',
    'Manutenção',
    'Pausado',
    'Abandono',
    'Encerrado'
  ];

  return hero('Relatórios') +
    card(
      'Indicadores de acompanhamento',
      line('Total de cadastros', patients.length) +
      line('Em tratamento', activePatients.length) +
      line(
        'Com pendências',
        activePatients.filter(
          x => alertItems(x).length
        ).length
      ) +
      line(
        'Consultas da semana',
        weeklyConsultations()
      ) +
      categories.map(category =>
        line(
          category,
          patients.filter(
            x => state(x) === category
          ).length
        )
      ).join('')
    ) +
    card(
      'Consultar grupos',
      button('Pacientes', 'pacientes') +
      button('Primeira fase', 'primeira') +
      button('Segunda fase', 'segunda') +
      button('Interrompidos', 'pausados') +
      button('Abandono', 'abandonos') +
      button('Encerrados', 'encerrados')
    );
}

/* PROTOCOLOS */

function protocolos() {
  return hero('Protocolos') +
    card(
      'Orientações',
      `
        <p>
          O TB em Dia é um instrumento de
          acompanhamento e não substitui
          os protocolos vigentes do Ministério
          da Saúde, a prescrição ou a avaliação
          clínica.
        </p>

        <p class="tb-muted">
          A indicação de BK, os esquemas,
          as fases do tratamento e a modalidade
          de TDO devem ser conferidos pela
          equipe responsável.
        </p>

        <p class="tb-muted">
          A contagem de registros no calendário
          não determina automaticamente a
          mudança de fase do tratamento.
        </p>

        ${button('Tratamento', 'tratamento')}
        ${button('Exames', 'exames')}
      `
    );
}

/* CONFIGURAÇÕES */

function configuracoes() {
  return hero('Configurações') +
    card(
      'Unidade',
      line('Unidade', 'UBS Costa Melo') +
      line('Sistema', 'TB em Dia') +
      line('Versão', 'Protótipo')
    ) +
    card(
      'Acompanhamento',
      button('Identificação', 'identificacao') +
      button('Tratamento', 'tratamento') +
      button('Retiradas', 'retiradas') +
      button('Busca ativa', 'faltas') +
      button('Histórico', 'historico')
    );
}

/* MAIS */

function mais() {
  return hero('Mais funcionalidades') +
    card(
      'Acompanhamento',
      button('Ficha individual', 'ficha') +
      button('Tratamento', 'tratamento') +
      button('Retiradas', 'retiradas') +
      button('Faltas e busca ativa', 'faltas') +
      button('Histórico', 'historico') +
      button('Primeira fase', 'primeira') +
      button('Segunda fase', 'segunda') +
      button('Interrompidos', 'pausados') +
      button('Abandono', 'abandonos') +
      button('Encerrados', 'encerrados') +
      button('Protocolos', 'protocolos') +
      button('Configurações', 'configuracoes')
    );
}

/* NAVEGAÇÃO INFERIOR */

function adjustNavigation() {
  const nav = $('.bottom-navigation');

  if (!nav) return;

  const items = [
    ['home', 'Início', 'painel'],
    ['users', 'Pacientes', 'pacientes'],
    ['plus', 'Novo paciente', 'novo'],
    ['chart', 'Relatórios', 'relatorios'],
    ['more', 'Mais', 'mais']
  ];

  nav.innerHTML = items.map(
    ([name, label, target]) => `
      <button
        type="button"
        data-view="${target}"
        class="${
          target === view ? 'active' : ''
        } ${
          target === 'novo' ? 'tb-nav-new' : ''
        }"
        ${
          target === view
            ? 'aria-current="page"'
            : ''
        }
      >
        <span>
          ${icon(name, target === 'novo' ? 25 : 21)}
        </span>

        ${label}
      </button>
    `
  ).join('');

  nav.querySelectorAll('[data-view]').forEach(
    element => {
      element.onclick = () =>
        navigate(element.dataset.view);
    }
  );
}

function navigate(target) {
  view = target;
  filter = '';

  render();
  window.scrollTo(0, 0);
}

/* RENDERIZAÇÃO */

function render() {
  if (!loggedIn || $('#app')?.hidden) return;

  const selector = $('#patient');

  if (selector) {
    selector.innerHTML = patients.map(x => `
      <option
        value="${esc(x.id)}"
        ${
          String(x.id) === String(selected)
            ? 'selected'
            : ''
        }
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
        'Todos os pacientes',
        () => true
      );
    } else if (view === 'primeira') {
      html = listing(
        'Primeira fase',
        q => situation(q) === 'Ativo' &&
          ['Intensiva', 'Intensiva prolongada'].includes(
            phase(q)
          )
      );
    } else if (view === 'segunda') {
      html = listing(
        'Segunda fase',
        q => situation(q) === 'Ativo' &&
          phase(q) === 'Manutenção'
      );
    } else if (view === 'pausados') {
      html = listing(
        'Interrompidos',
        q => situation(q) === 'Pausado'
      );
    } else if (view === 'abandonos') {
      html = listing(
        'Abandono',
        q => situation(q) === 'Abandono'
      );
    } else if (view === 'encerrados') {
      html = listing(
        'Encerrados',
        q => situation(q) === 'Encerrado'
      );
    } else if (view === 'relatorios') {
      html = relatorios();
    } else if (view === 'protocolos') {
      html = protocolos();
    } else if (view === 'configuracoes') {
      html = configuracoes();
    } else if (view === 'mais') {
      html = mais();
    } else if (!x) {
      html = hero('Nenhum paciente selecionado') +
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

  const patientToolbar = $('.patient-toolbar');
  const dateToolbar = $('.date-toolbar');

  if (patientToolbar) {
    patientToolbar.hidden = view === 'painel';
  }

  if (dateToolbar) {
    dateToolbar.hidden = ![
      'calendario',
      'exames',
      'ficha',
      'faltas',
      'relatorios'
    ].includes(view);
  }

  adjustNavigation();
  bind();
}

/* EVENTOS */

function bind() {
  $$('#content [data-view]').forEach(element => {
    element.onclick = () =>
      navigate(element.dataset.view);
  });

  $$('#content [data-patient]').forEach(element => {
    element.onclick = () => {
      selected = element.dataset.patient;
      navigate('ficha');
    };
  });

  const search = $('#tbSearch');

  if (search) {
    search.oninput = () => {
      filter = search.value.toLowerCase();

      $$('#tbList [data-patient]').forEach(element => {
        const x = patients.find(
          p => String(p.id) === element.dataset.patient
        );

        const text = [
          x?.name,
          x?.sinan,
          x?.pront
        ].join(' ').toLowerCase();

        element.hidden = !text.includes(filter);
      });
    };
  }

  const homeSearch = $('#tbHomeSearch');

  if (homeSearch) {
    homeSearch.oninput = () => {
      const query = homeSearch.value
        .trim()
        .toLowerCase();

      const found = patients.filter(x =>
        active(x) &&
        [
          x.name,
          x.sinan,
          x.pront
        ].join(' ').toLowerCase().includes(query)
      );

      const results = $('#tbHomeResults');

      if (!results) return;

      results.innerHTML =
        found.slice(0, query ? 30 : 6)
          .map(person)
          .join('') ||
        empty('Nenhum paciente encontrado.');

      $$('#tbHomeResults [data-patient]')
        .forEach(element => {
          element.onclick = () => {
            selected = element.dataset.patient;
            navigate('ficha');
          };
        });
    };
  }

  $$('#content [name="mark"]').forEach(input => {
    input.onchange = () => {
      mark = input.value;
    };
  });

  $$('#content [data-day]').forEach(element => {
    element.onclick = () =>
      safe(() => updateTdo(element.dataset.day));
  });

  if ($('#tbLoadTdoHistory')) {
    $('#tbLoadTdoHistory').onclick = () =>
      safe(showTdoHistory);
  }

  $$('#content [data-visit-index]').forEach(
    element => {
      element.onclick = () => {
        editVisitIndex = Number(
          element.dataset.visitIndex
        );

        navigate('visitEdit');
      };
    }
  );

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
        navigate('ficha');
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

        const patch = {};

        if (
          ['Pausado', 'Abandono'].includes(
            data.destination
          )
        ) {
          patch.status = data.destination;
          patch.phase = x.phase || 'Não informada';
        } else if (data.destination === 'Encerrado') {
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
            from: state(x),
            to: data.destination,
            notes: data.reason
          }
        ];

        await save(patch);
        navigate('ficha');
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
        navigate('ficha');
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
          throw Error('Consulta não encontrada.');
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
        navigate('consultas');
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
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // O aplicativo continua funcionando sem o cache do PWA.
    });
  }

  if ($('#loginForm')) {
    $('#loginForm').onsubmit = login;
  }

  if ($('#logout')) {
    $('#logout').onclick = () =>
      safe(async () => {
        await api('/api/logout', {
          method: 'POST'
        });

        authAttempt++;
        patients = [];
        selected = '';

        showLogin('');
      });
  }

  if ($('#new')) {
    $('#new').onclick = () => navigate('novo');
  }

  if ($('#patient')) {
    $('#patient').onchange = event => {
      selected = event.target.value;
      navigate('ficha');
    };
  }

  if ($('#year')) {
    const currentYear = Number(nowDate().slice(0, 4));
    const years = [];
    for (let value = currentYear - 2; value <= currentYear + 5; value++) {
      years.push(value);
    }
    if (!years.includes(Number(year))) years.push(Number(year));

    $('#year').innerHTML = years
      .sort((a, b) => a - b)
      .map(value => `<option value="${value}">${value}</option>`)
      .join('');
    $('#year').value = year;

    $('#year').onchange = event => {
      year = event.target.value;
      render();
    };
  }

  if ($('#month')) {
    $('#month').innerHTML = MONTHS.map(
      (name, index) => `
        <option value="${index}">
          ${name}
        </option>
      `
    ).join('');

    $('#month').value = month;

    $('#month').onchange = event => {
      month = event.target.value;
      render();
    };
  }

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
