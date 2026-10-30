
'use strict';

/* TB EM DIA
   Interface de desenvolvimento.
   Utilizar somente pacientes fictícios.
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
  v && typeof v === 'object' && !Array.isArray(v)
    ? v
    : {};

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
    .filter(v =>
      v.status === 'Agendada' &&
      v.date >= today()
    )
    .sort((a, b) => a.date.localeCompare(b.date))[0];
}

function field(name, label, type = 'text', value = '', extra = '') {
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
      <textarea name="${esc(name)}" rows="3">${esc(value)}</textarea>
    </label>
  `;
}

function card(title, content) {
  return `
    <section class="tb-card">
      <h2>${title}</h2>
      ${content}
    </section>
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

function button(label, target) {
  return `
    <button type="button" class="tb-action" data-view="${target}">
      ${esc(label)}
    </button>
  `;
}

function submit(label = 'Salvar registro') {
  return `<button type="submit" class="tb-save">${esc(label)}</button>`;
}

function empty(message) {
  return `<p class="tb-muted">${esc(message)}</p>`;
}

function hero(title) {
  return `
    <button type="button" class="tb-back" data-view="painel">
      🏠 Voltar ao início
    </button>
    <div class="tb-hero">
      <h1>${title}</h1>
      <p>${esc(patient()?.name || 'TB em Dia')}</p>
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

function menu(icon, label, target, color) {
  return `
    <button
      type="button"
      class="tb-menu-btn ${color}"
      data-view="${target}"
    >
      <span class="tb-emoji">${icon}</span>
      <span>${esc(label)}</span>
    </button>
  `;
}

/* COMUNICAÇÃO COM O SERVIDOR */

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

  if (!patients.some(x => x.id === selected)) {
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

  if (situation === 'Encerrado' || situation === 'Abandono') {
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
    result.push(
      'Verificar indicação e registro de BK no mês selecionado.'
    );
  }

  if (
    Object.entries(obj(x.dayRecords)).some(
      ([date, value]) =>
        date.startsWith(ym()) && value === 'falta'
    )
  ) {
    result.push('Há falta de medicação registrada.');
  }

  if (
    arr(x.visits).some(v =>
      v.status === 'Agendada' && v.date < today()
    )
  ) {
    result.push(
      'Há consulta passada que ainda consta agendada.'
    );
  }

  if (situation === 'Pausado') {
    result.push(
      'Tratamento interrompido. Verificar acompanhamento.'
    );
  }

  return result;
}

/* PAINEL INICIAL */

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
      <p>Monitoramento do tratamento da tuberculose</p>
      <p>Protótipo de acompanhamento</p>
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
      ${items.map(i => menu(...i)).join('')}
    </div>

    ${card(
      '🚨 Prioridades da equipe',
      patients
        .filter(x => alerts(x).length)
        .map(x => `
          ${person(x)}
          ${alerts(x).map(a => `
            <div class="tb-alert">⚠ ${esc(a)}</div>
          `).join('')}
        `).join('') ||
      empty('Nenhum alerta identificado no mês selecionado.')
    )}
  `;
}

/* LISTAS DE PACIENTES */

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

/* FICHA INDIVIDUAL */

function ficha(x) {
  const bk = last(x.bks);
  const rx = last(x.rx);
  const next = nextVisit(x);
  const recent = last(x.visits);

  return hero('👤 Ficha individual') +
    card(`👤 ${esc(x.name)}`, `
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
        bk ? `${fmt(bk.date)} • ${bk.result}` : 'Não registrado'
      )}

      ${line(
        'Último raio X',
        rx ? `${fmt(rx.date)} • ${rx.result}` : 'Não registrado'
      )}

      ${line(
        'Última consulta registrada',
        recent
          ? `${fmt(recent.date)} • ${recent.status}`
          : 'Não registrada'
      )}

      ${line(
        'Próxima consulta',
        next
          ? `${fmt(next.date)} • ${next.kind}`
          : 'Não agendada'
      )}

      ${line('SINAN', x.sinan)}
      ${line('Prontuário', x.pront)}

      ${alerts(x).map(a => `
        <div class="tb-alert">⚠ ${esc(a)}</div>
      `).join('')}

      ${button('✏️ Editar identificação', 'identificacao')}
      ${button('🔄 Alterar fase / situação', 'situacao')}
      ${button('💊 Tratamento', 'tratamento')}
      ${button('🔬 Exames', 'exames')}
      ${button('👩‍⚕️ Consultas', 'consultas')}
      ${button('📅 Calendário TDO', 'calendario')}
      ${button('📋 Histórico', 'historico')}
    `) +
    card(
      'Observações gerais',
      `<p>${esc(x.notes || 'Nenhuma observação.')}</p>`
    );
}

/* EDITAR IDENTIFICAÇÃO */

function identificacao(x) {
  return hero('✏️ Editar identificação') +
    card('Dados cadastrais', `
      <form id="identityForm">
        ${field(
          'name', 'Nome', 'text', x.name,
          'required maxlength="200"'
        )}
        ${field('sinan', 'SINAN', 'text', x.sinan)}
        ${field('pront', 'Prontuário', 'text', x.pront)}
        ${submit('Salvar identificação')}
      </form>
    `);
}

/* ALTERAR SITUAÇÃO */

function situacao(x) {
  const currentState = state(x);

  return hero('🔄 Fase e situação') +
    card('Registrar mudança', `
      ${line('Situação atual', currentState)}

      <p class="tb-muted">
        Mudanças devem corresponder a decisões e registros
        clínicos documentados.
      </p>

      <form id="statusForm">
        ${choice('destination', 'Nova situação', [
          'Intensiva',
          'Intensiva prolongada',
          'Manutenção',
          'Pausado',
          'Abandono',
          'Encerrado'
        ], currentState)}

        ${field(
          'date', 'Data da mudança', 'date', today(),
          `required max="${today()}"`
        )}

        ${choice('outcome', 'Desfecho', [
          'Não informado',
          'Cura',
          'Tratamento completo',
          'Transferência',
          'Mudança de diagnóstico',
          'Óbito',
          'Abandono',
          'Outro'
        ], x.outcome || 'Não informado')}

        ${area('reason', 'Justificativa obrigatória')}

        ${submit('Confirmar mudança')}
      </form>
    `);
}

/* TRATAMENTO */

function tratamento(x) {
  return hero('💊 Tratamento') +
    card('Dados do tratamento', `
      <form id="treatmentForm">
        ${field('start', 'Início', 'date', x.start)}
        ${field(
          'expectedEnd',
          'Término previsto',
          'date',
          x.expectedEnd
        )}

        ${choice('scheme', 'Esquema', [
          'Não informado',
          'RHZE',
          'RH',
          'Individualizado',
          'Suspenso por decisão clínica'
        ], x.scheme || 'Não informado')}

        ${choice('mode', 'Modalidade', [
          'Não informado',
          'TDO presencial',
          'TDO digital',
          'Retirada semanal',
          'Autoadministrado',
          'Hospitalar'
        ], x.mode || 'Não informado')}

        ${choice('careSite', 'Local de acompanhamento', [
          'Não informado',
          'Somente UBS',
          'UBS e Clemente Ferreira',
          'Clemente Ferreira',
          'Outro serviço'
        ], x.careSite || 'Não informado')}

        ${field(
          'weight', 'Peso atual (kg)', 'number', '',
          'min="1" max="400" step="0.1"'
        )}

        ${field(
          'date', 'Data do registro', 'date', today(),
          `required max="${today()}"`
        )}

        ${area('notes', 'Observações gerais', x.notes)}
        ${area('reason', 'Justificativa de alterações')}

        ${submit('Salvar tratamento')}
      </form>

      ${button('🔄 Alterar fase ou situação', 'situacao')}
    `) +
    card(
      'Histórico de peso',
      sorted(x.weightHistory).map(w =>
        line(fmt(w.date), `${w.kg} kg`)
      ).join('') || empty('Nenhum peso registrado.')
    );
}

/* EXAMES */

function exames(x) {
  const bk = last(x.bks);
  const rx = last(x.rx);

  const records = [
    ...arr(x.bks).map(e => ({ ...e, type: 'BK' })),
    ...arr(x.rx).map(e => ({ ...e, type: 'Raio X' }))
  ];

  return hero('🔬 Exames e BK') +
    card('Resumo dos exames', `
      ${line(
        'Último BK',
        bk ? `${fmt(bk.date)} • ${bk.result}` : 'Não registrado'
      )}

      ${line(
        'Último raio X',
        rx ? `${fmt(rx.date)} • ${rx.result}` : 'Não registrado'
      )}

      ${line(
        'BK no mês selecionado',
        arr(x.bks).some(e =>
          String(e.date || '').startsWith(ym())
        ) ? 'Registrado' : 'Sem registro'
      )}
    `) +
    card('Registrar exame', `
      <form id="examForm">
        ${choice('type', 'Exame', [
          'BK', 'Raio X'
        ], 'BK')}

        ${field(
          'date', 'Data', 'date', today(),
          `required max="${today()}"`
        )}

        ${choice('result', 'Resultado / situação', [
          'Aguardando resultado',
          'Negativo',
          'Positivo',
          'Realizado',
          'Não realizado'
        ], 'Aguardando resultado')}

        ${area('notes', 'Observações')}

        ${submit('Salvar exame')}
      </form>
    `) +
    card(
      'Histórico de exames',
      sorted(records).map(e => `
        <div class="tb-record">
          <strong>
            ${fmt(e.date)} • ${esc(e.type)}
          </strong>
          <p>${esc(e.result)}</p>
          <p>${esc(e.notes || '')}</p>
        </div>
      `).join('') || empty('Nenhum exame registrado.')
    );
}

/* CONSULTAS */

function consultas(x) {
  const next = nextVisit(x);

  const visits = arr(x.visits)
    .map((v, index) => ({ ...v, index }))
    .sort((a, b) =>
      String(b.date).localeCompare(String(a.date))
    );

  return hero('👩‍⚕️ Consultas') +
    card('Agenda', line(
      'Próxima consulta',
      next
        ? `${fmt(next.date)} • ${next.kind}`
        : 'Não agendada'
    )) +
    card('Cadastrar consulta', `
      <form id="visitForm">
        ${field('date', 'Data', 'date', '', 'required')}

        ${choice('kind', 'Tipo', [
          'Enfermagem',
          'Médica',
          'Multiprofissional',
          'Clemente Ferreira'
        ], 'Enfermagem')}

        ${choice('status', 'Situação', [
          'Agendada',
          'Compareceu',
          'Faltou',
          'Remarcada',
          'Cancelada'
        ], 'Agendada')}

        ${area('outcome', 'Observações')}

        ${submit('Salvar consulta')}
      </form>
    `) +
    card(
      'Consultas cadastradas',
      visits.map(v => `
        <div class="tb-record">
          <strong>
            ${fmt(v.date)} • ${esc(v.kind)}
          </strong>
          <p>Situação: ${esc(v.status)}</p>
          <p>${esc(v.outcome || '')}</p>

          <button
            type="button"
            class="tb-action"
            data-visit="${v.index}"
          >
            Atualizar consulta
          </button>
        </div>
      `).join('') || empty('Nenhuma consulta cadastrada.')
    );
}

/* ATUALIZAR CONSULTA */

function editarConsulta(x) {
  const v = arr(x.visits)[editVisit];

  if (!v) {
    return hero('Consulta não encontrada');
  }

  return hero('✏️ Atualizar consulta') +
    card('Consulta selecionada', `
      ${line('Data', fmt(v.date))}
      ${line('Tipo', v.kind)}

      <form id="visitEditForm">
        ${choice('status', 'Situação', [
          'Agendada',
          'Compareceu',
          'Faltou',
          'Remarcada',
          'Cancelada'
        ], v.status)}

        ${area('outcome', 'Observações', v.outcome)}

        ${submit('Salvar atualização')}
      </form>

      ${button('Voltar às consultas', 'consultas')}
    `);
}

/* CALENDÁRIO TDO */

function calendario(x) {
  const first =
    (new Date(Number(year), Number(month), 1).getDay() + 6) % 7;

  const total = new Date(
    Number(year),
    Number(month) + 1,
    0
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
      <button
        type="button"
        class="tb-day ${esc(value)}"
        data-day="${date}"
      >
        ${i}
        <small>${value === 'falta' ? '✕' : value ? '✓' : '·'}</small>
      </button>
    `);
  }

  const monthly = Object.entries(records)
    .filter(([date]) => date.startsWith(ym()))
    .map(([, value]) => value);

  return hero('📅 Calendário TDO') +
    card(`${MONTHS[Number(month)]} de ${year}`, `
      ${line(
        'TDO observado',
        monthly.filter(v => v === 'tdo').length
      )}

      ${line(
        'Comparecimentos',
        monthly.filter(v => v === 'presenca').length
      )}

      ${line(
        'Faltas',
        monthly.filter(v => v === 'falta').length
      )}

      ${line(
        'Tomadas informadas',
        monthly.filter(v => v === 'informada').length
      )}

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
            <input
              type="radio"
              name="mark"
              value="${value}"
              ${mark === value ? 'checked' : ''}
            >
            ${label}
          </label>
        `).join('')}
      </div>

      <div class="tb-calendar">
        ${[
          'SEG', 'TER', 'QUA', 'QUI',
          'SEX', 'SÁB', 'DOM'
        ].map(d => `
          <div class="tb-head">${d}</div>
        `).join('')}

        ${days.join('')}
      </div>

      <p class="tb-muted">
        Sem registro não significa falta.
        Retirada não comprova tomada da medicação.
      </p>
    `);
}

/* RETIRADAS */

function retiradas(x) {
  return hero('📦 Retiradas de medicação') +
    card('Registrar retirada', `
      <form id="pickupForm">
        ${field(
          'date', 'Data da entrega', 'date', '',
          `required max="${today()}"`
        )}

        ${field(
          'quantity', 'Quantidade de doses', 'number', '',
          'required min="1" step="1"'
        )}

        ${field(
          'returnDate', 'Próximo retorno', 'date', '',
          'required'
        )}

        ${submit('Salvar retirada')}
      </form>
    `) +
    card(
      'Histórico de retiradas',
      sorted(x.pickups).map(v => `
        <div class="tb-record">
          <strong>${fmt(v.date)}</strong>
          <p>${esc(v.quantity)} doses</p>
          <p>Retorno: ${fmt(v.returnDate)}</p>
        </div>
      `).join('') || empty('Nenhuma retirada registrada.')
    );
}

/* FALTAS E BUSCA ATIVA */

function faltas(x) {
  const dates = Object.entries(obj(x.dayRecords))
    .filter(([, value]) => value === 'falta')
    .map(([date]) => date)
    .sort()
    .reverse();

  return hero('🚨 Faltas e busca ativa') +
    card(
      'Faltas registradas',
      dates.map(d => line('Falta', fmt(d))).join('') ||
      empty('Nenhuma falta registrada.')
    ) +
    card('Registrar busca ativa', `
      <form id="contactForm">
        ${field(
          'date', 'Data', 'date', today(),
          `required max="${today()}"`
        )}

        ${choice('type', 'Tipo de contato', [
          'Busca ativa telefônica',
          'Visita domiciliar',
          'Contato com ACS/equipe',
          'Contato com serviço de referência',
          'Outro'
        ], 'Busca ativa telefônica')}

        ${area('detail', 'Resultado e providências')}

        ${submit('Salvar busca ativa')}
      </form>
    `) +
    card(
      'Histórico de contatos',
      sorted(x.contacts).map(e => `
        <div class="tb-record">
          <strong>
            ${fmt(e.date)} • ${esc(e.type)}
          </strong>
          <p>${esc(e.detail)}</p>
        </div>
      `).join('') || empty('Nenhuma busca ativa registrada.')
    );
}

/* HISTÓRICO COMPLETO */

function historico(x) {
  const records = [
    ...arr(x.events),

    ...arr(x.phaseHistory).map(e => ({
      date: e.date,
      type: 'Mudança de fase ou situação',
      detail: `${e.from || ''} → ${e.to || ''}. ${e.notes || ''}`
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
      type: `Consulta ${e.kind || ''}`,
      detail: `${e.status || ''}. ${e.outcome || ''}`
    })),

    ...arr(x.pickups).map(e => ({
      date: e.date,
      type: 'Retirada de medicação',
      detail: `${e.quantity} doses. Retorno ${fmt(e.returnDate)}`
    })),

    ...arr(x.contacts).map(e => ({
      date: e.date,
      type: e.type || 'Busca ativa',
      detail: e.detail || ''
    }))
  ];

  return hero('📋 Histórico completo') +
    card('Linha do tempo', `
      ${sorted(records).map(e => `
        <div class="tb-record">
          <strong>
            ${fmt(e.date)} • ${esc(e.type)}
          </strong>
          <p>${esc(e.detail || '')}</p>
        </div>
      `).join('') || empty('Nenhum registro encontrado.')}
    `);
}

/* NOVO PACIENTE */

function novo() {
  return hero('➕ Novo paciente') +
    card('Cadastrar paciente fictício', `
      <form id="newPatientForm">
        ${field(
          'name', 'Nome', 'text', '',
          'required maxlength="200"'
        )}

        ${field('start', 'Início do tratamento', 'date')}
        ${field('sinan', 'SINAN')}
        ${field('pront', 'Prontuário')}

        ${submit('Cadastrar paciente')}
      </form>
    `);
}

/* ESTILO */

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
      background: linear-gradient(135deg, #087e90, #15a99b);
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
    }

    #content .tb-day small {
      display: block;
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
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
    }
  `;

  document.head.appendChild(style);
}

/* EXIBIÇÃO DAS TELAS */

function render() {
  if ($('#app').hidden) return;

  installStyle();

  $('#patient').innerHTML = patients.map(x => `
    <option
      value="${esc(x.id)}"
      ${x.id === selected ? 'selected' : ''}
    >${esc(x.name)}</option>
  `).join('') || '<option value="">Sem pacientes</option>';

  $('#year').value = year;
  $('#month').value = month;

  const x = patient();

  try {
    let html = '';

    if (view === 'painel') {
      html = painel();
    } else if (view === 'novo') {
      html = novo();
    } else if (view === 'pacientes') {
      html = listing('👥 Todos os pacientes', () => true);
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
      html = hero('Nenhum paciente selecionado') +
        card('Cadastro', button('Cadastrar paciente', 'novo'));
    } else {
      const screens = {
        ficha,
        identificacao,
        situacao,
        tratamento,
        exames,
        consultas,
        editarConsulta,
        calendario,
        retiradas,
        faltas,
        historico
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

/* BOTÕES E FORMULÁRIOS */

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
      b.onchange = () => {
        mark = b.value;
      };
    });

  document.querySelectorAll('#content [data-day]')
    .forEach(b => {
      b.onclick = () => safe(async () => {
        const x = patient();
        const records = { ...obj(x.dayRecords) };
        const date = b.dataset.day;

        if (records[date] === mark) {
          delete records[date];
        } else {
          records[date] = mark;
        }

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

    if (
      destination === 'Pausado' ||
      destination === 'Abandono'
    ) {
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
          detail:
            data.reason || 'Dados do tratamento atualizados'
        }
      ];
    }

    if (data.weight) {
      const kg = Number(data.weight);

      if (
        !Number.isFinite(kg) ||
        kg <= 0 ||
        kg > 400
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

    if (data.type === 'BK') {
      await save({
        bks: [...arr(x.bks), record]
      });
    } else {
      await save({
        rx: [...arr(x.rx), record]
      });
    }
  });

  handle('visitForm', async form => {
    const x = patient();
    const data = Object.fromEntries(new FormData(form));

    if (!data.date) {
      throw Error('Informe a data da consulta.');
    }

    await save({
      visits: [...arr(x.visits), data]
    });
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

/* LOGIN E NAVEGAÇÃO */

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

installStyle();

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
