'use strict';

const MONTHS = [

  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',

  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'

];

const $ = s => document.querySelector(s);

let patients = [];

let selected = '';

let view = 'painel';

let year = '2026';

let month = '9';

let mark = 'tdo';

const TODAY = (() => {

  const d = new Date();

  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);

  return z.toISOString().slice(0, 10);

})();

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({

  '&': '&amp;',

  '<': '&lt;',

  '>': '&gt;',

  '"': '&quot;',

  "'": '&#39;'

}[c]));

const fmt = s => s ? s.split('-').reverse().join('/') : 'Não registrado';

const ym = () => `${year}-${String(+month + 1).padStart(2, '0')}`;

const p = () => patients.find(x => x.id === selected) || patients[0];

async function api(url, options = {}) {

  const res = await fetch(url, {

    credentials: 'same-origin',

    headers: { 'Content-Type': 'application/json' },

    ...options

  });

  if (res.status === 401) {

    $('#app').hidden = true;

    $('#login').hidden = false;

    throw Error('Faça login novamente');

  }

  const j = await res.json();

  if (!res.ok) {

    throw Error(j.error || 'Falha na operação');

  }

  return j;

}

async function refresh() {

  patients = await api('/api/patients');

  if (!patients.find(x => x.id === selected)) {

    selected = patients[0]?.id || '';

  }

  render();

}

async function save(changes) {

  const x = p();

  if (!x) return;

  await api(`/api/patients/${x.id}`, {

    method: 'PUT',

    body: JSON.stringify(changes)

  });

  await refresh();

}

const last = arr => [...(arr || [])]

  .sort((a, b) => b.date.localeCompare(a.date))[0];

function alerts(x) {

  let out = [];

  const m = ym();

  if (

    m <= '2026-10' &&

    m >= '2026-09' &&

    x.start &&

    m >= x.start.slice(0, 7) &&

    !(x.bks || []).some(e => e.date.startsWith(m))

  ) {

    out.push('BK mensal sem registro, verificar indicação e coleta');

  }

  if (

    Object.entries(x.dayRecords || {})

      .some(([d, v]) => d.startsWith(m) && v === 'falta')

  ) {

    out.push('Falta de medicação registrada');

  }

  if (

    (x.visits || [])

      .some(v => v.date.startsWith(m) && v.status === 'Faltou')

  ) {

    out.push('Falta em consulta');

  }

  const doses = Object.values(x.dayRecords || {})

    .filter(v => ['tdo', 'informada'].includes(v)).length;

  if (x.phase === 'Intensiva' && doses >= 60) {

    out.push('Reavaliar fase: meta de referência registrada');

  }

  const bks = [...(x.bks || [])]

    .sort((a, b) => a.date.localeCompare(b.date));

  if (

    bks.some((b, i) =>

      b.result === 'Positivo' &&

      bks.slice(0, i).some(k => k.result === 'Negativo')

    )

  ) {

    out.push('BK positivo após negativação: avaliação clínica');

  }

  return out;

}

function info(x) {

  return `

    <div class="line"><span>Início</span><b>${fmt(x.start)}</b></div>

    <div class="line"><span>Fase</span><b>${esc(x.phase)}</b></div>

    <div class="line"><span>Esquema</span><b>${esc(x.scheme)}</b></div>

    <div class="line"><span>Modalidade</span><b>${esc(x.mode)}</b></div>

    <div class="line"><span>Peso mais recente</span><b>${last(x.weightHistory)?.kg ? last(x.weightHistory).kg + ' kg' : 'Não informado'}</b></div>

    <div class="line"><span>Último BK</span><b>${fmt(last(x.bks)?.date)}</b></div>

    <div class="line"><span>Próxima consulta</span><b>${fmt((x.visits || []).filter(v => v.status === 'Agendada').sort((a, b) => a.date.localeCompare(b.date))[0]?.date)}</b></div>

  `;

}

function panel() {

  return `

    <div class="hello">

      <h2>Olá, profissional! 👋</h2>

      <p>Veja as pendências e registre o cuidado de hoje.</p>

    </div>

    <div class="grid">

      <div class="tile">👥 Pacientes<strong>${patients.length}</strong></div>

      <div class="tile">🚨 Com alertas<strong>${patients.filter(q => alerts(q).length).length}</strong></div>

    </div>

    <section class="panel">

      <h2>Prioridades da equipe</h2>

      ${patients.filter(q => alerts(q).length).map(q => `

        <div class="card">

          <b>${esc(q.name)}</b>

          ${alerts(q).map(a => `<div class="danger">⚠ ${esc(a)}</div>`).join('')}

          <button data-patient="${q.id}">Abrir ficha</button>

        </div>

      `).join('') || '<p>Nenhum alerta identificado; conferir registros e indicação clínica.</p>'}

    </section>

    <section class="panel">

      <h2>Pacientes cadastrados</h2>

      ${patients.map(q => `

        <div class="line">

          <b>${esc(q.name)}</b>

          <button data-patient="${q.id}">Acompanhar</button>

        </div>

      `).join('') || '<p>Cadastre o primeiro paciente.</p>'}

    </section>

  `;

}

function ficha(x) {

  return `

    <section class="panel">

      <h2>${esc(x.name)}</h2>

      ${alerts(x).map(a => `<div class="danger">⚠ ${esc(a)}</div>`).join('')}

      ${info(x)}

      <div class="rowbtn">

        <button data-view="tratamento">Editar tratamento</button>

        <button data-view="calendario">Calendário</button>

        <button data-view="exames">Exames</button>

      </div>

    </section>

    <section class="panel">

      <h2>Identificadores</h2>

      <div class="line">SINAN: ${esc(x.sinan || 'Não informado')}</div>

      <div class="line">Prontuário: ${esc(x.pront || 'Não informado')}</div>

    </section>

  `;

}

function calendario(x) {

  let first = (new Date(+year, +month, 1).getDay() + 6) % 7;

  let n = new Date(+year, +month + 1, 0).getDate();

  let records = x.dayRecords || {};

  let days = Array.from(

    { length: first },

    () => '<div class="day blank"></div>'

  );

  for (let i = 1; i <= n; i++) {

    const d = `${ym()}-${String(i).padStart(2, '0')}`;

    const v = records[d] || '';

    days.push(`

      <button class="day ${esc(v)}" data-day="${d}" title="${esc(v || 'Sem registro')}">

        ${i}<br>${v === 'falta' ? '✕' : v ? '✓' : '·'}

      </button>

    `);

  }

  let rows = [];

  for (let w = 0; w < Math.ceil((first + n) / 7); w++) {

    let dates = Array.from(

      { length: 7 },

      (_, j) => w * 7 + j - first + 1

    ).filter(d => d >= 1 && d <= n);

    let vals = dates.map(

      i => records[`${ym()}-${String(i).padStart(2, '0')}`]

    );

    rows.push(`

      <div class="line">

        <b>${w + 1}ª semana</b>

        <span>

          ${vals.filter(v => v === 'tdo' || v === 'presenca').length} presenças •

          ${vals.filter(v => v === 'falta').length} faltas •

          ${vals.filter(v => v === 'informada').length} informadas

        </span>

      </div>

    `);

  }

  let mv = Object.entries(records)

    .filter(([d]) => d.startsWith(ym()))

    .map(([, v]) => v);

  return `

    <section class="panel">

      <h2>Calendário • ${MONTHS[+month]} ${year}</h2>

      <div class="grid">

        <div class="tile">Presenças<strong>${mv.filter(v => v === 'tdo' || v === 'presenca').length}</strong></div>

        <div class="tile">Faltas<strong>${mv.filter(v => v === 'falta').length}</strong></div>

      </div>

      <p>Escolha a situação e toque no dia. Clique novamente para desmarcar.</p>

      <div class="choices">

        ${[

          ['tdo', 'TDO observado'],

          ['presenca', 'Compareceu'],

          ['falta', 'Falta'],

          ['informada', 'Tomada informada'],

          ['retirada', 'Retirada']

        ].map(([v, l]) => `

          <label>

            <input type="radio" name="mark" value="${v}" ${mark === v ? 'checked' : ''}>

            ${l}

          </label>

        `).join('')}

      </div>

      <div class="calendar">

        ${['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM']

          .map(x => `<div class="dayhead">${x}</div>`).join('')}

        ${days.join('')}

      </div>

      <h3>Resumo semanal</h3>

      ${rows.join('')}

      <p class="muted">

        Sem registro não significa falta. A marcação de retirada não comprova tomada.

      </p>

    </section>

  `;

}

function tratamento(x) {

  return `

    <section class="panel">

      <h2>Tratamento editável</h2>

      <p class="warning">

        Mudanças de esquema e fase devem representar decisão clínica já documentada.

        Nenhuma alteração é automática.

      </p>

      <form id="treatmentForm">

        <label>Data de início

          <input name="start" type="date" value="${esc(x.start)}">

        </label>

        <label>Fase

          <select name="phase">

            ${['Não informada', 'Intensiva', 'Manutenção', 'Intensiva prolongada', 'Encerrado']

              .map(v => `<option ${v === x.phase ? 'selected' : ''}>${v}</option>`).join('')}

          </select>

        </label>

        <label>Esquema

          <select name="scheme">

            ${['Não informado', 'RHZE', 'RH', 'Individualizado', 'Suspenso por decisão clínica']

              .map(v => `<option ${v === x.scheme ? 'selected' : ''}>${v}</option>`).join('')}

          </select>

        </label>

        <label>Modalidade

          <select name="mode">

            ${['Não informado', 'TDO presencial', 'TDO digital', 'Retirada semanal', 'Autoadministrado', 'Hospitalar']

              .map(v => `<option ${v === x.mode ? 'selected' : ''}>${v}</option>`).join('')}

          </select>

        </label>

        <label>Peso atual (kg)

          <input name="weight" type="number" step="0.1" min="1" placeholder="Ex.: 62.5">

        </label>

        <label>Data da pesagem

          <input name="date" type="date" value="${TODAY}" max="${TODAY}">

        </label>

        <label>Justificativa / decisão clínica

          <textarea name="notes" placeholder="Obrigatória quando fase ou esquema mudar"></textarea>

        </label>

        <button>Salvar alteração e histórico</button>

      </form>

    </section>

  `;

}

function exames(x) {

  return `

    <section class="panel">

      <h2>BK e raio X</h2>

      <p>Último BK: ${fmt(last(x.bks)?.date)}</p>

      <form id="examForm">

        <label>Exame

          <select name="type">

            <option value="bk">BK</option>

            <option value="rx">Raio X</option>

          </select>

        </label>

        <label>Data

          <input name="date" type="date" required max="${TODAY}" value="${TODAY}">

        </label>

        <label>Resultado / situação

          <select name="result">

            <option>Aguardando resultado</option>

            <option>Negativo</option>

            <option>Positivo</option>

            <option>Realizado</option>

            <option>Não realizado</option>

          </select>

        </label>

        <label>Observações

          <textarea name="notes"></textarea>

        </label>

        <button>Salvar exame</button>

      </form>

      ${(x.bks || []).slice().reverse().map(e => `

        <div class="record">${fmt(e.date)} • BK: ${esc(e.result)}</div>

      `).join('')}

    </section>

  `;

}

function consultas(x) {

  return `

    <section class="panel">

      <h2>Consultas e agenda</h2>

      <form id="visitForm">

        <label>Data

          <input type="date" required name="date">

        </label>

        <label>Tipo

          <select name="kind">

            <option>Enfermagem</option>

            <option>Médica</option>

            <option>Multiprofissional</option>

            <option>Clemente Ferreira</option>

          </select>

        </label>

        <label>Situação

          <select name="status">

            <option>Agendada</option>

            <option>Compareceu</option>

            <option>Faltou</option>

            <option>Remarcada</option>

          </select>

        </label>

        <label>Desfecho

          <textarea name="outcome"></textarea>

        </label>

        <button>Registrar consulta</button>

      </form>

      ${(x.visits || []).slice()

        .sort((a, b) => b.date.localeCompare(a.date))

        .map(v => `

          <div class="record">

            ${fmt(v.date)} • ${esc(v.kind)} • ${esc(v.status)}

            <br>${esc(v.outcome)}

          </div>

        `).join('')}

    </section>

  `;

}

function historico(x) {

  const items = [

    ...(x.events || []),

    ...(x.weightHistory || []).map(v => ({

      date: v.date,

      type: 'Peso',

      detail: v.kg + ' kg'

    })),

    ...(x.phaseHistory || []).map(v => ({

      date: v.date,

      type: 'Mudança de fase',

      detail: v.from + ' → ' + v.to + ' | ' + v.notes

    }))

  ];

  return `

    <section class="panel">

      <h2>Histórico evolutivo</h2>

      ${items.sort((a, b) => b.date.localeCompare(a.date))

        .map(e => `

          <div class="record">

            <b>${fmt(e.date)} • ${esc(e.type)}</b>

            <br>${esc(e.detail)}

          </div>

        `).join('') || '<p>Sem eventos adicionais.</p>'}

    </section>

  `;

}

function retiradas(x) {

  return `

    <section class="panel">

      <h2>Retiradas semanais</h2>

      <form id="pickupForm">

        <label>Data da entrega

          <input type="date" name="date" required max="${TODAY}">

        </label>

        <label>Quantidade de doses entregues

          <input type="number" name="quantity" min="1" required>

        </label>

        <label>Próximo retorno previsto

          <input type="date" name="returnDate" required>

        </label>

        <button>Registrar entrega</button>

      </form>

      ${(x.pickups || []).map(v => `

        <div class="record">

          ${fmt(v.date)}: ${v.quantity} doses • Retorno ${fmt(v.returnDate)}

        </div>

      `).join('')}

    </section>

  `;

}

function faltas(x) {

  const r = x.dayRecords || {};

  const dates = Object.keys(r).filter(d => r[d] === 'falta').sort();

  const pairs = dates.filter(d => {

    const previous = new Date(d + 'T12:00:00Z');

    previous.setUTCDate(previous.getUTCDate() - 1);

    return r[previous.toISOString().slice(0, 10)] === 'falta';

  });

  const events = x.contacts || [];

  return `

    <section class="panel">

      <h2>🚨 Faltas e busca ativa</h2>

      <div class="grid">

        <div class="tile">Dias de falta<strong>${dates.length}</strong></div>

        <div class="tile">Pares consecutivos<strong>${pairs.length}</strong></div>

      </div>

      ${pairs.length

        ? '<div class="danger">Há faltas em dias consecutivos. Avaliar busca ativa, sem esperar obrigatoriamente dois dias.</div>'

        : ''}

      ${dates.slice().reverse().map(d => `

        <div class="line">

          <span>Falta de medicação</span>

          <b>${fmt(d)}</b>

        </div>

      `).join('') || '<p>Nenhuma falta de medicação registrada.</p>'}

      <h3>Registrar contato ou providência</h3>

      <form id="contactForm">

        <label>Data

          <input type="date" name="date" required max="${TODAY}" value="${TODAY}">

        </label>

        <label>Tipo

          <select name="type">

            <option>Busca ativa telefônica</option>

            <option>Visita domiciliar</option>

            <option>Contato com ACS/equipe</option>

            <option>Solicitação de vaga zero (não enviada)</option>

            <option>Outro</option>

          </select>

        </label>

        <label>Resultado e providências

          <textarea name="detail" required></textarea>

        </label>

        <button>Salvar providência no histórico</button>

      </form>

      <h3>Histórico de contatos</h3>

      ${events.slice().reverse().map(e => `

        <div class="record">

          <b>${fmt(e.date)} • ${esc(e.type)}</b>

          <br>${esc(e.detail)}

        </div>

      `).join('') || '<p class="muted">Nenhuma busca ativa registrada.</p>'}

    </section>

  `;

}

function newPatient() {

  return `

    <section class="panel">

      <h2>Novo cadastro</h2>

      <form id="newPatientForm">

        <label>Nome

          <input name="name" required maxlength="200">

        </label>

        <label>Início do tratamento

          <input name="start" type="date">

        </label>

        <label>SINAN

          <input name="sinan">

        </label>

        <label>Prontuário

          <input name="pront">

        </label>

        <button>Cadastrar</button>

      </form>

    </section>

  `;

}

function render() {

  if ($('#app').hidden) return;

  $('#patient').innerHTML = patients.map(q => `

    <option value="${q.id}" ${q.id === selected ? 'selected' : ''}>

      ${esc(q.name)}

    </option>

  `).join('') || '<option>Sem pacientes</option>';

  $('#year').value = year;

  $('#month').value = month;

  document.querySelectorAll('nav button').forEach(b => {

    b.classList.toggle('active', b.dataset.view === view);

  });

  const x = p();

  // Correção: a aba "exames" usa a função "exams".

  const screens = {

    ficha,

    calendario,

    tratamento,

    exames: exams,

    consultas,

    historico,

    retiradas,

    faltas

  };

  let html = view === 'novo'

    ? newPatient()

    : view === 'painel'

      ? panel()

      : x

        ? (screens[view] || ficha)(x)

        : '<section class="panel">Cadastre um paciente para começar.</section>';

  $('#content').innerHTML = html;

  bind();

}

async function safe(fn) {

  try {

    await fn();

  } catch (e) {

    alert(e.message);

  }

}

function bind() {

  document.querySelectorAll('[data-patient]').forEach(b => {

    b.onclick = () => {

      selected = b.dataset.patient;

      view = 'ficha';

      render();

    };

  });

  document.querySelectorAll('#content [data-view]').forEach(b => {

    b.onclick = () => {

      view = b.dataset.view;

      render();

    };

  });

  document.querySelectorAll('[name=mark]').forEach(b => {

    b.onchange = () => mark = b.value;

  });

  document.querySelectorAll('[data-day]').forEach(b => {

    b.onclick = () => safe(async () => {

      const dayRecords = { ...(p().dayRecords || {}) };

      const d = b.dataset.day;

      dayRecords[d] = dayRecords[d] === mark ? '' : mark;

      await save({ dayRecords });

    });

  });

  const newForm = $('#newPatientForm');

  if (newForm) {

    newForm.onsubmit = e => {

      e.preventDefault();

      safe(async () => {

        const o = Object.fromEntries(new FormData(newForm));

        const created = await api('/api/patients', {

          method: 'POST',

          body: JSON.stringify(o)

        });

        selected = created.id;

        view = 'ficha';

        await refresh();

      });

    };

  }

  const t = $('#treatmentForm');

  if (t) {

    t.onsubmit = e => {

      e.preventDefault();

      safe(async () => {

        const x = p();

        const o = Object.fromEntries(new FormData(t));

        if (

          (o.phase !== x.phase || o.scheme !== x.scheme) &&

          !o.notes.trim()

        ) {

          throw Error('Registre justificativa e decisão clínica');

        }

        const patch = {

          start: o.start,

          phase: o.phase,

          scheme: o.scheme,

          mode: o.mode,

          phaseHistory: x.phaseHistory || [],

          weightHistory: x.weightHistory || [],

          events: x.events || []

        };

        if (o.phase !== x.phase) {

          patch.phaseHistory = [

            ...patch.phaseHistory,

            {

              date: o.date,

              from: x.phase,

              to: o.phase,

              notes: o.notes

            }

          ];

        }

        if (+o.weight > 0) {

          patch.weightHistory = [

            ...patch.weightHistory,

            {

              date: o.date,

              kg: +o.weight,

              notes: o.notes

            }

          ];

        }

        patch.events = [

          ...patch.events,

          {

            date: o.date,

            type: 'Alteração de tratamento',

            detail: o.notes || 'Atualização de cadastro'

          }

        ];

        await save(patch);

        view = 'ficha';

        render();

      });

    };

  }

  const f = $('#examForm');

  if (f) {

    f.onsubmit = e => {

      e.preventDefault();

      safe(async () => {

        const x = p();

        const o = Object.fromEntries(new FormData(f));

        if (o.date > TODAY) {

          throw Error('Data futura');

        }

        const entry = {

          date: o.date,

          result: o.result,

          notes: o.notes

        };

        await save(

          o.type === 'bk'

            ? { bks: [...(x.bks || []), entry] }

            : { rx: [...(x.rx || []), entry] }

        );

        render();

      });

    };

  }

  const v = $('#visitForm');

  if (v) {

    v.onsubmit = e => {

      e.preventDefault();

      safe(async () => {

        const x = p();

        const o = Object.fromEntries(new FormData(v));

        await save({

          visits: [...(x.visits || []), o]

        });

        render();

      });

    };

  }

  const fc = $('#contactForm');

  if (fc) {

    fc.onsubmit = e => {

      e.preventDefault();

      safe(async () => {

        const x = p();

        const o = Object.fromEntries(new FormData(fc));

        await save({

          contacts: [...(x.contacts || []), o],

          events: [

            ...(x.events || []),

            {

              date: o.date,

              type: o.type,

              detail: o.detail

            }

          ]

        });

        render();

      });

    };

  }

  const f2 = $('#pickupForm');

  if (f2) {

    f2.onsubmit = e => {

      e.preventDefault();

      safe(async () => {

        const x = p();

        const o = Object.fromEntries(new FormData(f2));

        if (o.date > TODAY || o.returnDate <= o.date) {

          throw Error('Datas inválidas');

        }

        await save({

          pickups: [

            ...(x.pickups || []),

            {

              ...o,

              quantity: +o.quantity

            }

          ]

        });

        render();

      });

    };

  }

}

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

    await refresh();

  });

};

$('#logout').onclick = () => safe(async () => {

  await api('/api/logout', { method: 'POST' });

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

  (m, i) => `<option value="${i}">${m}</option>`

).join('');

api('/api/me')

  .then(() => {

    $('#login').hidden = true;

    $('#app').hidden = false;

    $('#logout').hidden = false;

    return refresh();

  })

  .catch(() => {});
