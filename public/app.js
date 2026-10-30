
'use strict';

/*
 TB EM DIA | INTERFACE V3
 Protótipo para dados fictícios.
 Mantém as rotas existentes do servidor.
*/

const $ = s => document.querySelector(s);

const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril',
  'Maio', 'Junho', 'Julho', 'Agosto',
  'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

function today() {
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
  v && typeof v === 'object' && !Array.isArray(v) ? v : {};

const fmt = d =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))
    ? d.split('-').reverse().join('/')
    : 'Não informado';

const sorted = a => arr(a).slice().sort(
  (a, b) => String(b.date || '').localeCompare(
    String(a.date || '')
  )
);

const last = a => sorted(a)[0];

let patients = [];
let selected = '';
let view = 'painel';
let year = today().slice(0, 4);
let month = String(Number(today().slice(5, 7)) - 1);
let mark = 'tdo';
let editVisit = -1;
let busy = false;

const ym = () =>
  `${year}-${String(Number(month) + 1).padStart(2, '0')}`;

const patient = () =>
  patients.find(x => String(x.id) === String(selected));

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

function nextVisit(x) {
  return arr(x.visits)
    .filter(v => v.status === 'Agendada' && v.date >= today())
    .sort((a, b) => a.date.localeCompare(b.date))[0];
}

function field(name, label, type = 'text', value = '', extra = '') {
  return `
    <label class="tb-field">
      ${esc(label)}
      <input name="${esc(name)}" type="${esc(type)}"
        value="${esc(value)}" ${extra}>
    </label>
  `;
}

function choice(name, label, options, value) {
  return `
    <label class="tb-field">
      ${esc(label)}
      <select name="${esc(name)}">
        ${options.map(v => `
          <option value="${esc(v)}"
            ${v === value ? 'selected' : ''}>${esc(v)}</option>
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

function card(title, content) {
  return `<section class="tb-card"><h2>${title}</h2>${content}</section>`;
}

function line(label, value) {
  return `
    <div class="tb-line">
      <span>${esc(label)}</span>
      <strong>${esc(value ?? 'Não informado')}</strong>
    </div>
  `;
}

function button(label, target) {
  return `
    <button type="button" class="tb-action"
      data-view="${esc(target)}">${esc(label)}</button>
  `;
}

function submit(label = 'Salvar registro') {
  return `<button type="submit" class="tb-save">${esc(label)}</button>`;
}

function empty(message) {
  return `<p class="tb-muted">${esc(message)}</p>`;
}

const ICONS = {
  users: 'users-round',
  first: 'pill',
  second: 'activity',
  profile: 'user-round',
  calendar: 'calendar-days',
  exam: 'microscope',
  visits: 'stethoscope',
  treatment: 'clipboard-list',
  pickup: 'package',
  search: 'search',
  pause: 'pause-circle',
  warning: 'alert-triangle',
  history: 'history',
  closed: 'check-circle-2',
  add: 'user-round-plus',
  arrow: 'arrow-right',
  back: 'arrow-left',
  lungs: 'lungs',
  building: 'building-2'
};

function icon(name, size = 24) {
  const paths = {
    'users-round': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    'pill': '<path d="m10.5 20.5 10-10a6.36 6.36 0 0 0-9-9l-10 10a6.36 6.36 0 0 0 9 9ZM8.5 8.5l7 7"/>',
    'activity': '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    'user-round': '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
    'calendar-days': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
    'microscope': '<path d="m6 18 3-3M3 22h18M9 6l2 2M12 3l8 8-4 4-8-8zM13 13a5 5 0 0 1-5 5H5"/>',
    'stethoscope': '<path d="M6 3v5a6 6 0 0 0 12 0V3M4 3h4M16 3h4M12 14v3a4 4 0 0 0 8 0v-2"/><circle cx="20" cy="13" r="2"/>',
    'clipboard-list': '<rect x="5" y="4" width="14" height="18" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6M9 15h6M9 19h4"/>',
    'package': '<path d="m12 2 9 5-9 5-9-5 9-5ZM3 7v10l9 5 9-5V7M12 12v10"/>',
    'search': '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    'pause-circle': '<circle cx="12" cy="12" r="10"/><path d="M10 8v8M14 8v8"/>',
    'alert-triangle': '<path d="m12 3 10 18H2L12 3ZM12 9v5M12 18h.01"/>',
    'history': '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/>',
    'check-circle-2': '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
    'user-round-plus': '<circle cx="10" cy="8" r="4"/><path d="M3 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>',
    'arrow-right': '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    'arrow-left': '<path d="M19 12H5m6-6-6 6 6 6"/>',
    'lungs': '<path d="M12 4v9M12 8c-2-2-3-2-4 0l-5 6c-2 4-1 8 3 8 3 0 5-3 5-6V9M12 8c2-2 3-2 4 0l5 6c2 4 1 8-3 8-3 0-5-3-5-6V9"/>',
    'building-2': '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 21v-5h6v5M8 7h1M15 7h1M8 11h1M15 11h1"/>'
  };

  return `<svg xmlns="http://www.w3.org/2000/svg"
    width="${size}" height="${size}" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.7"
    stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true">${paths[name] || paths['activity']}</svg>`;
}

function hero(title) {
  return `
    <button type="button" class="tb-back" data-view="painel">
      ${icon('arrow-left', 17)} Voltar ao início
    </button>
    <div class="tb-section-hero">
      <span class="tb-eyebrow">TB EM DIA</span>
      <h1>${esc(title)}</h1>
      <p>${esc(patient()?.name || 'Gestão do acompanhamento')}</p>
    </div>
  `;
}

function person(x) {
  const status = state(x);
  return `
    <button type="button" class="tb-person"
      data-patient="${esc(x.id)}">
      <span class="tb-person-avatar">${icon('user-round', 22)}</span>
      <span class="tb-person-text">
        <strong>${esc(x.name)}</strong>
        <small>${esc(status)} | Início: ${fmt(x.start)}</small>
      </span>
      ${icon('arrow-right', 18)}
    </button>
  `;
}

function menu(iconName, label, target, color, subtitle = '') {
  return `
    <button type="button" class="tb-menu-btn ${color}"
      data-view="${esc(target)}">
      <span class="tb-menu-icon">${icon(iconName, 26)}</span>
      <span class="tb-menu-title">${esc(label)}</span>
      ${subtitle ? `<small>${esc(subtitle)}</small>` : ''}
      <span class="tb-menu-arrow">${icon('arrow-right', 16)}</span>
    </button>
  `;
}

/* SERVIDOR */

async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options
  });

  const data = await res.json().catch(() => null);

  if (res.status === 401 && url !== '/api/login') {
    $('#app').hidden = true;
    $('#login').hidden = false;
    $('#logout').hidden = true;
    throw Error('Sessão expirada. Entre novamente.');
  }

  if (!res.ok) {
    throw Error(data?.error || `Erro ${res.status}`);
  }

  return data;
}

async function refresh() {
  const result = await api('/api/patients');

  if (!Array.isArray(result)) {
    throw Error('Não foi possível carregar os pacientes.');
  }

  patients = result;

  if (!patients.some(x => String(x.id) === String(selected))) {
    selected = patients[0]?.id || '';
  }

  render();
}

async function save(changes) {
  const x = patient();
  if (!x) throw Error('Selecione um paciente.');

  await api(`/api/patients/${encodeURIComponent(x.id)}`, {
    method: 'PUT',
    body: JSON.stringify(changes)
  });

  await refresh();
}

async function safe(fn) {
  if (busy) return;
  busy = true;

  try {
    await fn();
  } catch (error) {
    console.error(error);
    alert(error.message || 'Não foi possível salvar.');
  } finally {
    busy = false;
  }
}

/* ALERTAS */

function alerts(x) {
  const result = [];
  const situation = state(x);

  if (['Encerrado', 'Abandono'].includes(situation)) {
    return result;
  }

  if (
    x.start &&
    ym() >= x.start.slice(0, 7) &&
    ym() <= today().slice(0, 7) &&
    !arr(x.bks).some(b =>
      String(b.date || '').startsWith(ym())
    )
  ) {
    result.push('Verificar indicação e registro de BK no mês.');
  }

  if (
    Object.entries(obj(x.dayRecords)).some(
      ([date, value]) =>
        date.startsWith(ym()) && value === 'falta'
    )
  ) {
    result.push('Falta de medicação registrada.');
  }

  if (
    arr(x.visits).some(v =>
      v.status === 'Agendada' && v.date < today()
    )
  ) {
    result.push('Consulta passada ainda consta agendada.');
  }

  if (situation === 'Pausado') {
    result.push('Tratamento interrompido. Verificar acompanhamento.');
  }

  return result;
}

/* PAINEL */

function painel() {
  const active = patients.filter(x =>
    !['Encerrado', 'Abandono'].includes(state(x))
  ).length;

  const flagged = patients.filter(x =>
    alerts(x).length > 0
  ).length;

  const closed = patients.filter(x =>
    state(x) === 'Encerrado'
  ).length;

  const items = [
    ['users-round', 'Todos os pacientes', 'pacientes', 'tb-soft-green', 'Visão geral'],
    ['pill', 'Primeira fase', 'primeira', 'tb-soft-cream', 'Fase intensiva'],
    ['activity', 'Segunda fase', 'segunda', 'tb-soft-sage', 'Manutenção'],
    ['user-round', 'Ficha individual', 'ficha', 'tb-soft-neutral', 'Dados do paciente'],
    ['calendar-days', 'Calendário TDO', 'calendario', 'tb-soft-green', 'Acompanhamento diário'],
    ['microscope', 'Exames e BK', 'exames', 'tb-soft-cream', 'Resultados e coletas'],
    ['stethoscope', 'Consultas', 'consultas', 'tb-soft-sage', 'Agenda e comparecimento'],
    ['clipboard-list', 'Tratamento', 'tratamento', 'tb-soft-neutral', 'Esquema e peso'],
    ['package', 'Retiradas', 'retiradas', 'tb-soft-green', 'Medicação'],
    ['search', 'Faltas e busca ativa', 'faltas', 'tb-soft-cream', 'Acompanhamento'],
    ['pause-circle', 'Interrompidos', 'pausados', 'tb-soft-neutral', 'Situação atual'],
    ['alert-triangle', 'Abandono', 'abandonos', 'tb-soft-terracotta', 'Registros'],
    ['history', 'Histórico', 'historico', 'tb-soft-sage', 'Linha do tempo'],
    ['check-circle-2', 'Encerrados', 'encerrados', 'tb-soft-green', 'Arquivo de tratamentos'],
    ['user-round-plus', 'Novo paciente', 'novo', 'tb-soft-terracotta', 'Novo cadastro']
  ];

  return `
    <div class="tb-home-hero">
      <div class="tb-home-copy">
        <span class="tb-eyebrow">PLATAFORMA DE ACOMPANHAMENTO</span>
        <h1>TB em Dia</h1>
        <p>Gestão do cuidado em tuberculose</p>
        <span class="tb-home-tag">Atenção Primária à Saúde</span>
      </div>
      <div class="tb-home-art" aria-hidden="true">
        ${icon('lungs', 88)}
      </div>
    </div>

    <div class="tb-intro">
      <div>
        <span class="tb-eyebrow tb-dark-eyebrow">VISÃO GERAL</span>
        <h2>Painel de acompanhamento</h2>
        <p>Informações dos pacientes cadastrados no protótipo.</p>
      </div>
    </div>

    <div class="tb-stats">
      <div class="tb-stat">
        <span class="tb-stat-icon">${icon('users-round', 20)}</span>
        <strong>${active}</strong>
        <span>Em acompanhamento</span>
      </div>
      <div class="tb-stat">
        <span class="tb-stat-icon">${icon('alert-triangle', 20)}</span>
        <strong>${flagged}</strong>
        <span>Com alertas</span>
      </div>
      <div class="tb-stat">
        <span class="tb-stat-icon">${icon('check-circle-2', 20)}</span>
        <strong>${closed}</strong>
        <span>Encerrados</span>
      </div>
    </div>

    <div class="tb-section-heading">
      <div>
        <span class="tb-eyebrow tb-dark-eyebrow">FUNCIONALIDADES</span>
        <h2>O que deseja acessar?</h2>
      </div>
    </div>

    <div class="tb-menu">
      ${items.map(i => menu(...i)).join('')}
    </div>

    ${card(
      'Prioridades da equipe',
      patients
        .filter(x => alerts(x).length)
        .map(x => `
          ${person(x)}
          ${alerts(x).map(a => `
            <div class="tb-alert">${icon('alert-triangle', 16)} ${esc(a)}</div>
          `).join('')}
        `).join('') ||
      empty('Nenhum alerta identificado no mês selecionado.')
    )}
  `;
}

/* LISTAS */

function listing(title, predicate) {
  const list = patients.filter(predicate);

  return hero(title) + card(title, `
    <label class="tb-field">
      Buscar paciente
      <input id="tbSearch" placeholder="Digite o nome">
    </label>
    <div id="tbList">
      ${list.map(person).join('') ||
        empty('Nenhum paciente nesta categoria.')}
    </div>
  `);
}

/* FICHA */

function ficha(x) {
  const bk = last(x.bks);
  const rx = last(x.rx);
  const next = nextVisit(x);
  const recent = last(x.visits);

  return hero('Ficha individual') +
    card(esc(x.name), `
      ${line('Situação', state(x))}
      ${line('Fase do tratamento', x.phase)}
      ${line('Data de início', fmt(x.start))}
      ${line('Término previsto', fmt(x.expectedEnd))}
      ${line('Término efetivo', fmt(x.actualEnd))}
      ${line('Desfecho', x.outcome)}
      ${line('Esquema', x.scheme)}
      ${line('Modalidade', x.mode)}
      ${line('Acompanhamento', x.careSite)}
      ${line(
        'Último BK',
        bk ? `${fmt(bk.date)} | ${bk.result}` : 'Não registrado'
      )}
      ${line(
        'Último raio X',
        rx ? `${fmt(rx.date)} | ${rx.result}` : 'Não registrado'
      )}
      ${line(
        'Última consulta',
        recent ? `${fmt(recent.date)} | ${recent.status}` : 'Não registrada'
      )}
      ${line(
        'Próxima consulta',
        next ? `${fmt(next.date)} | ${next.kind}` : 'Não agendada'
      )}
      ${line('SINAN', x.sinan)}
      ${line('Prontuário', x.pront)}
      ${alerts(x).map(a => `
        <div class="tb-alert">${esc(a)}</div>
      `).join('')}
      <div class="tb-actions">
        ${button('Editar identificação', 'identificacao')}
        ${button('Alterar fase / situação', 'situacao')}
        ${button('Tratamento', 'tratamento')}
        ${button('Exames', 'exames')}
        ${button('Consultas', 'consultas')}
        ${button('Calendário TDO', 'calendario')}
        ${button('Histórico', 'historico')}
      </div>
    `) +
    card('Observações gerais',
      `<p>${esc(x.notes || 'Nenhuma observação.')}</p>`);
}

function identificacao(x) {
  return hero('Editar identificação') +
    card('Dados cadastrais', `
      <form id="identityForm">
        ${field('name', 'Nome', 'text', x.name,
          'required maxlength="200"')}
        ${field('sinan', 'SINAN', 'text', x.sinan)}
        ${field('pront', 'Prontuário', 'text', x.pront)}
        ${submit('Salvar identificação')}
      </form>
    `);
}

function situacao(x) {
  return hero('Fase e situação') +
    card('Registrar mudança', `
      ${line('Situação atual', state(x))}
      <p class="tb-muted">
        Mudanças devem corresponder a decisões clínicas documentadas.
      </p>
      <form id="statusForm">
        ${choice('destination', 'Nova situação', [
          'Intensiva', 'Intensiva prolongada', 'Manutenção',
          'Pausado', 'Abandono', 'Encerrado'
        ], state(x))}
        ${field('date', 'Data da mudança', 'date', today(),
          `required max="${today()}"`)}
        ${choice('outcome', 'Desfecho', [
          'Não informado', 'Cura', 'Tratamento completo',
          'Transferência', 'Mudança de diagnóstico',
          'Óbito', 'Abandono', 'Outro'
        ], x.outcome || 'Não informado')}
        ${area('reason', 'Justificativa obrigatória')}
        ${submit('Confirmar mudança')}
      </form>
    `);
}

function tratamento(x) {
  return hero('Tratamento') +
    card('Dados do tratamento', `
      <form id="treatmentForm">
        ${field('start', 'Início', 'date', x.start)}
        ${field('expectedEnd', 'Término previsto', 'date', x.expectedEnd)}
        ${choice('scheme', 'Esquema', [
          'Não informado', 'RHZE', 'RH',
          'Individualizado', 'Suspenso por decisão clínica'
        ], x.scheme || 'Não informado')}
        ${choice('mode', 'Modalidade', [
          'Não informado', 'TDO presencial', 'TDO digital',
          'Retirada semanal', 'Autoadministrado', 'Hospitalar'
        ], x.mode || 'Não informado')}
        ${choice('careSite', 'Local de acompanhamento', [
          'Não informado', 'Somente UBS',
          'UBS e Clemente Ferreira',
          'Clemente Ferreira', 'Outro serviço'
        ], x.careSite || 'Não informado')}
        ${field('weight', 'Peso atual (kg)', 'number', '',
          'min="1" max="400" step="0.1"')}
        ${field('date', 'Data do registro', 'date', today(),
          `required max="${today()}"`)}
        ${area('notes', 'Observações gerais', x.notes)}
        ${area('reason', 'Justificativa de alterações')}
        ${submit('Salvar tratamento')}
      </form>
      ${button('Alterar fase ou situação', 'situacao')}
    `) +
    card('Histórico de peso',
      sorted(x.weightHistory).map(w =>
        line(fmt(w.date), `${w.kg} kg`)
      ).join('') || empty('Nenhum peso registrado.'));
}

function exames(x) {
  const bk = last(x.bks);
  const rx = last(x.rx);
  const records = [
    ...arr(x.bks).map(e => ({ ...e, type: 'BK' })),
    ...arr(x.rx).map(e => ({ ...e, type: 'Raio X' }))
  ];

  return hero('Exames e BK') +
    card('Resumo dos exames', `
      ${line('Último BK',
        bk ? `${fmt(bk.date)} | ${bk.result}` : 'Não registrado')}
      ${line('Último raio X',
        rx ? `${fmt(rx.date)} | ${rx.result}` : 'Não registrado')}
      ${line('BK no mês selecionado',
        arr(x.bks).some(e => String(e.date || '').startsWith(ym()))
          ? 'Registrado' : 'Sem registro')}
    `) +
    card('Registrar exame', `
      <form id="examForm">
        ${choice('type', 'Exame', ['BK', 'Raio X'], 'BK')}
        ${field('date', 'Data', 'date', today(),
          `required max="${today()}"`)}
        ${choice('result', 'Resultado / situação', [
          'Aguardando resultado', 'Negativo', 'Positivo',
          'Realizado', 'Não realizado'
        ], 'Aguardando resultado')}
        ${area('notes', 'Observações')}
        ${submit('Salvar exame')}
      </form>
    `) +
    card('Histórico de exames',
      sorted(records).map(e => `
        <div class="tb-record">
          <strong>${fmt(e.date)} | ${esc(e.type)}</strong>
          <p>${esc(e.result)}</p>
          <p>${esc(e.notes || '')}</p>
        </div>
      `).join('') || empty('Nenhum exame registrado.'));
}

function consultas(x) {
  const next = nextVisit(x);
  const visits = arr(x.visits)
    .map((v, index) => ({ ...v, index }))
    .sort((a, b) =>
      String(b.date).localeCompare(String(a.date))
    );

  return hero('Consultas') +
    card('Agenda', line('Próxima consulta',
      next ? `${fmt(next.date)} | ${next.kind}` : 'Não agendada')) +
    card('Cadastrar consulta', `
      <form id="visitForm">
        ${field('date', 'Data', 'date', '', 'required')}
        ${choice('kind', 'Tipo', [
          'Enfermagem', 'Médica',
          'Multiprofissional', 'Clemente Ferreira'
        ], 'Enfermagem')}
        ${choice('status', 'Situação', [
          'Agendada', 'Compareceu', 'Faltou',
          'Remarcada', 'Cancelada'
        ], 'Agendada')}
        ${area('outcome', 'Observações')}
        ${submit('Salvar consulta')}
      </form>
    `) +
    card('Consultas cadastradas',
      visits.map(v => `
        <div class="tb-record">
          <strong>${fmt(v.date)} | ${esc(v.kind)}</strong>
          <p>Situação: ${esc(v.status)}</p>
          <p>${esc(v.outcome || '')}</p>
          <button type="button" class="tb-action"
            data-visit="${v.index}">Atualizar consulta</button>
        </div>
      `).join('') || empty('Nenhuma consulta cadastrada.'));
}

function editarConsulta(x) {
  const v = arr(x.visits)[editVisit];

  if (!v) return hero('Consulta não encontrada');

  return hero('Atualizar consulta') +
    card('Consulta selecionada', `
      ${line('Data', fmt(v.date))}
      ${line('Tipo', v.kind)}
      <form id="visitEditForm">
        ${choice('status', 'Situação', [
          'Agendada', 'Compareceu', 'Faltou',
          'Remarcada', 'Cancelada'
        ], v.status)}
        ${area('outcome', 'Observações', v.outcome)}
        ${submit('Salvar atualização')}
      </form>
      ${button('Voltar às consultas', 'consultas')}
    `);
}

function calendario(x) {
  const first =
    (new Date(Number(year), Number(month), 1).getDay() + 6) % 7;
  const total = new Date(
    Number(year), Number(month) + 1, 0
  ).getDate();
  const records = obj(x.dayRecords);
  const days = [];

  for (let i = 0; i < first; i++) {
    days.push('<div></div>');
  }

  for (let i = 1; i <= total; i++) {
    const date = `${ym()}-${String(i).padStart(2, '0')}`;
    const value = records[date] || '';
    days.push(`
      <button type="button" class="tb-day ${esc(value)}"
        data-day="${date}">
        ${i}<small>${value === 'falta' ? '×' : value ? '✓' : '·'}</small>
      </button>
    `);
  }

  const monthly = Object.entries(records)
    .filter(([date]) => date.startsWith(ym()))
    .map(([, value]) => value);

  return hero('Calendário TDO') +
    card(`${MONTHS[Number(month)]} de ${year}`, `
      ${line('TDO observado',
        monthly.filter(v => v === 'tdo').length)}
      ${line('Comparecimentos',
        monthly.filter(v => v === 'presenca').length)}
      ${line('Faltas',
        monthly.filter(v => v === 'falta').length)}
      ${line('Tomadas informadas',
        monthly.filter(v => v === 'informada').length)}
      <p>Selecione o registro e toque no dia.</p>
      <div class="tb-choices">
        ${[
          ['tdo', 'TDO observado'],
          ['presenca', 'Compareceu'],
          ['falta', 'Falta'],
          ['informada', 'Tomada informada'],
          ['retirada', 'Retirada']
        ].map(([value, label]) => `
          <label>
            <input type="radio" name="mark" value="${value}"
              ${mark === value ? 'checked' : ''}>
            ${label}
          </label>
        `).join('')}
      </div>
      <div class="tb-calendar">
        ${['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM']
          .map(d => `<div class="tb-head">${d}</div>`).join('')}
        ${days.join('')}
      </div>
      <p class="tb-muted">
        Sem registro não significa falta.
        Retirada não comprova tomada da medicação.
      </p>
    `);
}

function retiradas(x) {
  return hero('Retiradas de medicação') +
    card('Registrar retirada', `
      <form id="pickupForm">
        ${field('date', 'Data da entrega', 'date', '',
          `required max="${today()}"`)}
        ${field('quantity', 'Quantidade de doses', 'number', '',
          'required min="1" step="1"')}
        ${field('returnDate', 'Próximo retorno', 'date', '',
          'required')}
        ${submit('Salvar retirada')}
      </form>
    `) +
    card('Histórico de retiradas',
      sorted(x.pickups).map(v => `
        <div class="tb-record">
          <strong>${fmt(v.date)}</strong>
          <p>${esc(v.quantity)} doses</p>
          <p>Retorno: ${fmt(v.returnDate)}</p>
        </div>
      `).join('') || empty('Nenhuma retirada registrada.'));
}

function faltas(x) {
  const dates = Object.entries(obj(x.dayRecords))
    .filter(([, value]) => value === 'falta')
    .map(([date]) => date)
    .sort().reverse();

  return hero('Faltas e busca ativa') +
    card('Faltas registradas',
      dates.map(d => line('Falta', fmt(d))).join('') ||
      empty('Nenhuma falta registrada.')) +
    card('Registrar busca ativa', `
      <form id="contactForm">
        ${field('date', 'Data', 'date', today(),
          `required max="${today()}"`)}
        ${choice('type', 'Tipo de contato', [
          'Busca ativa telefônica', 'Visita domiciliar',
          'Contato com ACS/equipe',
          'Contato com serviço de referência', 'Outro'
        ], 'Busca ativa telefônica')}
        ${area('detail', 'Resultado e providências')}
        ${submit('Salvar busca ativa')}
      </form>
    `) +
    card('Histórico de contatos',
      sorted(x.contacts).map(e => `
        <div class="tb-record">
          <strong>${fmt(e.date)} | ${esc(e.type)}</strong>
          <p>${esc(e.detail)}</p>
        </div>
      `).join('') || empty('Nenhuma busca ativa registrada.'));
}

function historico(x) {
  const records = [
    ...arr(x.events),
    ...arr(x.phaseHistory).map(e => ({
      date: e.date,
      type: 'Mudança de fase ou situação',
      detail: `${e.from || ''} → ${e.to || ''}. ${e.notes || ''}`
    })),
    ...arr(x.weightHistory).map(e => ({
      date: e.date, type: 'Peso', detail: `${e.kg} kg`
    })),
    ...arr(x.bks).map(e => ({
      date: e.date, type: 'BK',
      detail: `${e.result}. ${e.notes || ''}`
    })),
    ...arr(x.rx).map(e => ({
      date: e.date, type: 'Raio X',
      detail: `${e.result}. ${e.notes || ''}`
    })),
    ...arr(x.visits).map(e => ({
      date: e.date, type: `Consulta ${e.kind || ''}`,
      detail: `${e.status || ''}. ${e.outcome || ''}`
    })),
    ...arr(x.pickups).map(e => ({
      date: e.date, type: 'Retirada de medicação',
      detail: `${e.quantity} doses. Retorno ${fmt(e.returnDate)}`
    })),
    ...arr(x.contacts).map(e => ({
      date: e.date, type: e.type || 'Busca ativa',
      detail: e.detail || ''
    }))
  ];

  return hero('Histórico completo') +
    card('Linha do tempo',
      sorted(records).map(e => `
        <div class="tb-record">
          <strong>${fmt(e.date)} | ${esc(e.type)}</strong>
          <p>${esc(e.detail || '')}</p>
        </div>
      `).join('') || empty('Nenhum registro encontrado.'));
}

function novo() {
  return hero('Novo paciente') +
    card('Cadastrar paciente fictício', `
      <form id="newPatientForm">
        ${field('name', 'Nome', 'text', '',
          'required maxlength="200"')}
        ${field('start', 'Início do tratamento', 'date')}
        ${field('sinan', 'SINAN')}
        ${field('pront', 'Prontuário')}
        ${submit('Cadastrar paciente')}
      </form>
    `);
}

/* NAVEGAÇÃO */

function render() {
  if ($('#app').hidden) return;

  $('#patient').innerHTML = patients.map(x => `
    <option value="${esc(x.id)}"
      ${String(x.id) === String(selected) ? 'selected' : ''}>
      ${esc(x.name)}
    </option>
  `).join('') || '<option value="">Sem pacientes</option>';

  $('#year').value = year;
  $('#month').value = month;

  const x = patient();

  try {
    let html = '';

    if (view === 'painel') html = painel();
    else if (view === 'novo') html = novo();
    else if (view === 'pacientes')
      html = listing('Todos os pacientes', () => true);
    else if (view === 'primeira')
      html = listing('Primeira fase',
        q => state(q) === 'Intensiva');
    else if (view === 'segunda')
      html = listing('Segunda fase',
        q => state(q) === 'Manutenção');
    else if (view === 'pausados')
      html = listing('Interrompidos',
        q => state(q) === 'Pausado');
    else if (view === 'abandonos')
      html = listing('Abandono',
        q => state(q) === 'Abandono');
    else if (view === 'encerrados')
      html = listing('Encerrados',
        q => state(q) === 'Encerrado');
    else if (!x)
      html = hero('Nenhum paciente selecionado') +
        card('Cadastro', button('Cadastrar paciente', 'novo'));
    else {
      const screens = {
        ficha, identificacao, situacao, tratamento,
        exames, consultas, editarConsulta,
        calendario, retiradas, faltas, historico
      };
      html = (screens[view] || ficha)(x);
    }

    $('#content').innerHTML = html;
  } catch (error) {
    console.error(error);
    $('#content').innerHTML = card(
      'Erro ao exibir a tela',
      `<p>${esc(error.message)}</p>${button('Voltar', 'painel')}`
    );
  }

  bind();
}

function bind() {
  document.querySelectorAll('#content [data-view]')
    .forEach(b => {
      b.onclick = () => {
        view = b.dataset.view;
        render();
        window.scrollTo(0, 0);
      };
    });

  document.querySelectorAll('#content [data-patient]')
    .forEach(b => {
      b.onclick = () => {
        selected = b.dataset.patient;
        view = 'ficha';
        render();
        window.scrollTo(0, 0);
      };
    });

  const search = $('#tbSearch');

  if (search) {
    search.oninput = () => {
      const term = search.value.toLowerCase();
      document.querySelectorAll('#tbList [data-patient]')
        .forEach(b => {
          const name =
            b.querySelector('strong')?.textContent || '';
          b.hidden = !name.toLowerCase().includes(term);
        });
    };
  }

  document.querySelectorAll('#content [name="mark"]')
    .forEach(b => {
      b.onchange = () => { mark = b.value; };
    });

  document.querySelectorAll('#content [data-day]')
    .forEach(b => {
      b.onclick = () => safe(async () => {
        const x = patient();
        const records = { ...obj(x.dayRecords) };
        const date = b.dataset.day;

        if (records[date] === mark) delete records[date];
        else records[date] = mark;

        await save({ dayRecords: records });
      });
    });

  document.querySelectorAll('#content [data-visit]')
    .forEach(b => {
      b.onclick = () => {
        editVisit = Number(b.dataset.visit);
        view = 'editarConsulta';
        render();
      };
    });

  function handle(id, handler) {
    const form = $('#' + id);
    if (!form) return;

    form.onsubmit = e => {
      e.preventDefault();
      safe(() => handler(form));
    };
  }

  handle('newPatientForm', async form => {
    const data = Object.fromEntries(new FormData(form));
    const created = await api('/api/patients', {
      method: 'POST',
      body: JSON.stringify(data)
    });

    selected = created.id;
    view = 'ficha';
    await refresh();
  });

  handle('identityForm', async form => {
    const data = Object.fromEntries(new FormData(form));
    await save(data);
    view = 'ficha';
    render();
  });

  handle('statusForm', async form => {
    const x = patient();
    const data = Object.fromEntries(new FormData(form));

    if (!data.reason.trim()) {
      throw Error('Informe a justificativa da mudança.');
    }
    if (data.date > today()) {
      throw Error('A data não pode ser futura.');
    }
    if (
      data.destination === 'Encerrado' &&
      data.outcome === 'Não informado'
    ) {
      throw Error('Informe o desfecho do encerramento.');
    }

    const previous = state(x);
    const destination = data.destination;
    const patch = {};

    if (['Pausado', 'Abandono'].includes(destination)) {
      patch.status = destination;
      patch.phase = x.phase || 'Não informada';
    } else if (destination === 'Encerrado') {
      patch.status = 'Encerrado';
      patch.phase = 'Encerrado';
      patch.actualEnd = data.date;
      patch.outcome = data.outcome;
    } else {
      patch.status = 'Ativo';
      patch.phase = destination;
      patch.actualEnd = '';
      patch.outcome = 'Não informado';
    }

    patch.phaseHistory = [
      ...arr(x.phaseHistory),
      {
        date: data.date,
        from: previous,
        to: destination,
        notes: data.reason
      }
    ];

    await save(patch);
    view = 'ficha';
    render();
  });

  handle('treatmentForm', async form => {
    const x = patient();
    const data = Object.fromEntries(new FormData(form));

    if (data.date > today()) {
      throw Error('Data futura não permitida.');
    }

    if (
      data.scheme !== (x.scheme || 'Não informado') &&
      !data.reason.trim()
    ) {
      throw Error('Justifique a mudança do esquema.');
    }

    const patch = {
      start: data.start,
      expectedEnd: data.expectedEnd,
      scheme: data.scheme,
      mode: data.mode,
      careSite: data.careSite,
      notes: data.notes
    };

    const changed = Object.keys(patch).some(
      key => String(patch[key] || '') !==
        String(x[key] || '')
    );

    if (changed) {
      patch.events = [
        ...arr(x.events),
        {
          date: data.date,
          type: 'Atualização do tratamento',
          detail: data.reason ||
            'Dados do tratamento atualizados'
        }
      ];
    }

    if (data.weight) {
      const kg = Number(data.weight);
      if (!Number.isFinite(kg) || kg <= 0 || kg > 400) {
        throw Error('Peso inválido.');
      }

      patch.weightHistory = [
        ...arr(x.weightHistory),
        { date: data.date, kg, notes: data.reason }
      ];
    }

    if (!changed && !data.weight) {
      throw Error('Nenhuma alteração informada.');
    }

    await save(patch);
    view = 'ficha';
    render();
  });

  handle('examForm', async form => {
    const x = patient();
    const data = Object.fromEntries(new FormData(form));

    if (data.date > today()) {
      throw Error('Data futura não permitida.');
    }

    const record = {
      date: data.date,
      result: data.result,
      notes: data.notes
    };

    await save(
      data.type === 'BK'
        ? { bks: [...arr(x.bks), record] }
        : { rx: [...arr(x.rx), record] }
    );
  });

  handle('visitForm', async form => {
    const x = patient();
    const data = Object.fromEntries(new FormData(form));

    if (!data.date) {
      throw Error('Informe a data da consulta.');
    }

    await save({ visits: [...arr(x.visits), data] });
  });

  handle('visitEditForm', async form => {
    const x = patient();
    const visits = arr(x.visits).map(v => ({ ...v }));

    if (!visits[editVisit]) {
      throw Error('Consulta não encontrada.');
    }

    const data = Object.fromEntries(new FormData(form));

    visits[editVisit] = {
      ...visits[editVisit],
      status: data.status,
      outcome: data.outcome
    };

    await save({ visits });
    view = 'consultas';
    render();
  });

  handle('pickupForm', async form => {
    const x = patient();
    const data = Object.fromEntries(new FormData(form));

    if (
      data.date > today() ||
      data.returnDate <= data.date
    ) {
      throw Error('Verifique as datas da entrega e do retorno.');
    }

    const quantity = Number(data.quantity);

    if (!Number.isInteger(quantity) || quantity < 1) {
      throw Error('Quantidade de doses inválida.');
    }

    await save({
      pickups: [
        ...arr(x.pickups),
        { ...data, quantity }
      ]
    });
  });

  handle('contactForm', async form => {
    const x = patient();
    const data = Object.fromEntries(new FormData(form));

    if (!data.detail.trim()) {
      throw Error('Descreva o resultado da busca ativa.');
    }

    await save({
      contacts: [...arr(x.contacts), data]
    });
  });
}

/* LOGIN */

$('#loginForm').onsubmit = e => {
  e.preventDefault();

  safe(async () => {
    await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({
        username: $('#username').value,
        password: $('#password').value
      })
    });

    $('#login').hidden = true;
    $('#app').hidden = false;
    $('#logout').hidden = false;
    $('#password').value = '';

    view = 'painel';
    await refresh();
  });
};

$('#logout').onclick = () => safe(async () => {
  await api('/api/logout', { method: 'POST' });

  patients = [];
  selected = '';
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#logout').hidden = true;
});

$('#new').onclick = () => {
  view = 'novo';
  render();
};

$('#patient').onchange = e => {
  selected = e.target.value;
  view = 'ficha';
  render();
};

document.querySelectorAll('nav button').forEach(b => {
  b.onclick = () => {
    view = b.dataset.view;
    render();
  };
});

$('#year').onchange = e => {
  year = e.target.value;
  render();
};

$('#month').onchange = e => {
  month = e.target.value;
  render();
};

$('#month').innerHTML = MONTHS.map(
  (name, index) =>
    `<option value="${index}">${name}</option>`
).join('');

api('/api/me')
  .then(async () => {
    $('#login').hidden = true;
    $('#app').hidden = false;
    $('#logout').hidden = false;
    await refresh();
  })
  .catch(error => {
    console.error('Inicialização:', error);
    $('#app').hidden = true;
    $('#login').hidden = false;
    $('#logout').hidden = true;
  });
