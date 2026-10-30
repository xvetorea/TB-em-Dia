'use strict';

const MONTHS = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

const $ = s => document.querySelector(s);

const TODAY = (() => {

  const d = new Date();

  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0,10);

})();

let patients = [];

let selected = '';

let view = 'painel';

let year = TODAY.slice(0,4);

let month = String(Number(TODAY.slice(5,7))-1);

let mark = 'tdo';

const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({

  '&':'&amp;',

  '<':'&lt;',

  '>':'&gt;',

  '"':'&quot;',

  "'":'&#39;'

}[c]));

const fmt = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s||''))

  ? s.split('-').reverse().join('/')

  : 'Não registrado';

const ym = () => `${year}-${String(+month+1).padStart(2,'0')}`;

const arr = v => Array.isArray(v) ? v : [];

const p = () => patients.find(x=>x.id===selected) || patients[0];

const last = a => arr(a).slice().sort(

  (a,b)=>String(b.date||'').localeCompare(String(a.date||''))

)[0];

const sorted = a => arr(a).slice().sort(

  (a,b)=>String(b.date||'').localeCompare(String(a.date||''))

);

const finished = x => x.phase === 'Encerrado' || x.status === 'Encerrado';

const active = () => patients.filter(x=>!finished(x));

const closed = () => patients.filter(finished);

function datePlusMonths(start,n) {

  if (!/^\d{4}-\d{2}-\d{2}$/.test(start||'')) return '';

  const [y,m,d] = start.split('-').map(Number);

  const v = new Date(Date.UTC(y,m-1+n,1));

  const end = new Date(Date.UTC(

    v.getUTCFullYear(),

    v.getUTCMonth()+1,

    0

  )).getUTCDate();

  v.setUTCDate(Math.min(d,end));

  return v.toISOString().slice(0,10);

}

const endDate = x => x.expectedEnd || datePlusMonths(x.start,6);

const nextVisit = x => arr(x.visits)

  .filter(v=>v.status==='Agendada' && v.date>=TODAY)

  .sort((a,b)=>String(a.date).localeCompare(String(b.date)))[0];

const line = (label,value) =>

  `<div class="line"><span>${esc(label)}</span><b>${esc(value ?? 'Não informado')}</b></div>`;

const button = (label,target) =>

  `<button type="button" data-view="${target}">${label}</button>`;

async function api(url,options={}) {

  const res = await fetch(url,{

    credentials:'same-origin',

    headers:{'Content-Type':'application/json'},

    ...options

  });

  if(res.status===401) {

    $('#app').hidden=true;

    $('#login').hidden=false;

    throw Error('Sessão expirada. Faça login novamente.');

  }

  const j = await res.json().catch(()=>({

    error:'Resposta inválida do servidor'

  }));

  if(!res.ok) throw Error(j.error||'Falha na operação');

  return j;

}

async function refresh() {

  patients = await api('/api/patients');

  if(!patients.some(x=>x.id===selected)) {

    selected=patients[0]?.id||'';

  }

  render();

}

async function save(patch) {

  const x=p();

  if(!x) throw Error('Selecione um paciente');

  await api(`/api/patients/${encodeURIComponent(x.id)}`,{

    method:'PUT',

    body:JSON.stringify(patch)

  });

  await refresh();

}

async function safe(fn) {

  try {

    await fn();

  } catch(e) {

    alert(e.message||'Não foi possível concluir a operação');

  }

}

function alerts(x) {

  const out=[];

  const m=ym();

  if(finished(x)) return out;

  if(

    x.start &&

    m>=x.start.slice(0,7) &&

    m<=TODAY.slice(0,7) &&

    !arr(x.bks).some(e=>String(e.date||'').startsWith(m))

  ) {

    out.push('Sem BK registrado neste mês. Conferir indicação e coleta.');

  }

  if(Object.entries(x.dayRecords||{}).some(

    ([d,v])=>d.startsWith(m)&&v==='falta'

  )) {

    out.push('Falta de medicação registrada no mês.');

  }

  if(arr(x.visits).some(

    v=>String(v.date||'').startsWith(m)&&v.status==='Faltou'

  )) {

    out.push('Falta em consulta registrada.');

  }

  if(arr(x.visits).some(

    v=>v.status==='Agendada'&&v.date<TODAY

  )) {

    out.push('Consulta agendada com data passada: atualizar situação.');

  }

  const bks=arr(x.bks).slice().sort(

    (a,b)=>String(a.date).localeCompare(String(b.date))

  );

  if(bks.some((b,i)=>

    b.result==='Positivo' &&

    bks.slice(0,i).some(k=>k.result==='Negativo')

  )) {

    out.push('BK positivo após negativação: solicitar avaliação clínica.');

  }

  return out;

}

function info(x) {

  const bk=last(x.bks);

  const rx=last(x.rx);

  const v=nextVisit(x);

  return [

    line('Situação',finished(x)?'Tratamento encerrado':'Em acompanhamento'),

    line('Início do tratamento',fmt(x.start)),

    line(

      'Término previsto',

      fmt(endDate(x))+

      (x.expectedEnd?'':' (estimativa de 6 meses; confirmar esquema)')

    ),

    line('Término efetivo',fmt(x.actualEnd)),

    line('Fase',x.phase||'Não informada'),

    line('Esquema',x.scheme||'Não informado'),

    line('Modalidade',x.mode||'Não informado'),

    line('Local de acompanhamento',x.careSite||'Não informado'),

    line(

      'Peso mais recente',

      last(x.weightHistory)?.kg

        ? `${last(x.weightHistory).kg} kg`

        : 'Não informado'

    ),

    line(

      'Último BK',

      bk ? `${fmt(bk.date)} • ${bk.result||'Sem resultado'}` : 'Não registrado'

    ),

    line(

      'Último raio X',

      rx ? `${fmt(rx.date)} • ${rx.result||'Sem resultado'}` : 'Não registrado'

    ),

    line(

      'BK no mês selecionado',

      arr(x.bks).some(b=>String(b.date||'').startsWith(ym()))

        ? 'Com registro'

        : 'Sem registro'

    ),

    line(

      'Raio X no mês selecionado',

      arr(x.rx).some(r=>String(r.date||'').startsWith(ym()))

        ? 'Com registro'

        : 'Sem registro'

    ),

    line(

      'Próxima consulta',

      v ? `${fmt(v.date)} • ${v.kind||'Consulta'}` : 'Não agendada'

    ),

    line('SINAN',x.sinan||'Não informado'),

    line('Prontuário',x.pront||'Não informado')

  ].join('');

}

function panel() {

  const a=active();

  const c=closed();

  const priority=a.filter(x=>alerts(x).length);

  return `

    <div class="hello">

      <h2>Olá, profissional! 👋</h2>

      <p>Resumo do acompanhamento da tuberculose.</p>

    </div>

    <div class="grid">

      <div class="tile">

        👥 Em acompanhamento

        <strong>${a.length}</strong>

      </div>

      <div class="tile">

        🚨 Com alertas

        <strong>${priority.length}</strong>

      </div>

      <div class="tile">

        📁 Encerrados

        <strong>${c.length}</strong>

      </div>

    </div>

    <section class="panel">

      <h2>Prioridades da equipe</h2>

      ${priority.map(x=>`

        <div class="card">

          <b>${esc(x.name)}</b>

          ${alerts(x).map(t=>`

            <div class="danger">⚠ ${esc(t)}</div>

          `).join('')}

          <button type="button" data-patient="${esc(x.id)}">

            Abrir ficha

          </button>

        </div>

      `).join('')||'<p>Nenhum alerta identificado. Conferir os registros e a indicação clínica.</p>'}

    </section>

    <section class="panel">

      <h2>Pacientes em acompanhamento</h2>

      ${a.map(x=>`

        <div class="line">

          <b>${esc(x.name)}</b>

          <button type="button" data-patient="${esc(x.id)}">

            Abrir painel

          </button>

        </div>

      `).join('')||'<p>Nenhum paciente ativo cadastrado.</p>'}

    </section>

    <section class="panel">

      <h2>Arquivo de tratamentos encerrados</h2>

      <p>${c.length} paciente(s) com histórico preservado no cadastro.</p>

      ${button('Ver encerrados','encerrados')}

    </section>

  `;

}

function ficha(x) {

  return `

    <section class="panel">

      <h2>👤 ${esc(x.name)}</h2>

      ${finished(x)

        ? '<p class="muted">Ficha de tratamento encerrado.</p>'

        : ''}

      ${alerts(x).map(a=>`

        <div class="danger">⚠ ${esc(a)}</div>

      `).join('')}

      ${info(x)}

      <div class="rowbtn">

        ${button('Tratamento','tratamento')}

        ${button('Exames','exames')}

        ${button('Consultas','consultas')}

        ${button('Histórico','historico')}

      </div>

    </section>

    <section class="panel">

      <h2>Acompanhamento</h2>

      <p>${esc(x.notes||'Nenhuma observação geral cadastrada.')}</p>

      ${button('Editar acompanhamento','tratamento')}

      ${button('TDO / Calendário','calendario')}

    </section>

  `;

}

function encerrados() {

  const c=closed();

  return `

    <section class="panel">

      <h2>📁 Tratamentos encerrados</h2>

      <p>Os pacientes encerrados ficam separados dos ativos, sem excluir seu histórico.</p>

      ${c.map(x=>`

        <div class="card">

          <b>${esc(x.name)}</b>

          ${line('Início',fmt(x.start))}

          ${line('Término',fmt(x.actualEnd))}

          ${line('Desfecho',x.outcome||'Não informado')}

          <button type="button" data-patient="${esc(x.id)}">

            Consultar histórico

          </button>

        </div>

      `).join('')||'<p>Nenhum tratamento encerrado.</p>'}

    </section>

  `;

}

function calendario(x) {

  const first=(new Date(+year,+month,1).getDay()+6)%7;

  const n=new Date(+year,+month+1,0).getDate();

  const r=x.dayRecords||{};

  const days=Array.from(

    {length:first},

    ()=>'<div class="day blank"></div>'

  );

  for(let i=1;i<=n;i++) {

    const d=`${ym()}-${String(i).padStart(2,'0')}`;

    const v=r[d]||'';

    days.push(`

      <button type="button" class="day ${esc(v)}"

        data-day="${d}" title="${esc(v||'Sem registro')}">

        ${i}<br>${v==='falta'?'✕':v?'✓':'·'}

      </button>

    `);

  }

  const values=Object.entries(r)

    .filter(([d])=>d.startsWith(ym()))

    .map(([,v])=>v);

  const weeks=Array.from(

    {length:Math.ceil((first+n)/7)},

    (_,w)=>{

      const vals=Array.from(

        {length:7},

        (_,j)=>w*7+j-first+1

      )

      .filter(d=>d>=1&&d<=n)

      .map(d=>r[`${ym()}-${String(d).padStart(2,'0')}`]);

      return line(

        `${w+1}ª semana`,

        `${vals.filter(v=>v==='tdo'||v==='presenca').length} presenças • `+

        `${vals.filter(v=>v==='falta').length} faltas • `+

        `${vals.filter(v=>v==='informada').length} informadas`

      );

    }

  ).join('');

  return `

    <section class="panel">

      <h2>TDO • ${MONTHS[+month]} ${year}</h2>

      <div class="grid">

        <div class="tile">

          Presenças

          <strong>${values.filter(v=>v==='tdo'||v==='presenca').length}</strong>

        </div>

        <div class="tile">

          Faltas

          <strong>${values.filter(v=>v==='falta').length}</strong>

        </div>

      </div>

      <p>Selecione o tipo e toque no dia. Toque novamente para desmarcar.</p>

      <div class="choices">

        ${[

          ['tdo','TDO observado'],

          ['presenca','Compareceu'],

          ['falta','Falta'],

          ['informada','Tomada informada'],

          ['retirada','Retirada']

        ].map(([v,l])=>`

          <label>

            <input type="radio" name="mark" value="${v}"

              ${mark===v?'checked':''}>

            ${l}

          </label>

        `).join('')}

      </div>

      <div class="calendar">

        ${['SEG','TER','QUA','QUI','SEX','SÁB','DOM']

          .map(d=>`<div class="dayhead">${d}</div>`).join('')}

        ${days.join('')}

      </div>

      <h3>Resumo semanal</h3>

      ${weeks}

      <p class="muted">

        Sem registro não significa falta. Retirada não comprova tomada.

      </p>

    </section>

  `;

}

function tratamento(x) {

  const opts=(values,current)=>values.map(v=>`

    <option value="${esc(v)}" ${v===current?'selected':''}>

      ${esc(v)}

    </option>

  `).join('');

  return `

    <section class="panel">

      <h2>Tratamento e acompanhamento</h2>

      <p class="warning">

        Fase, esquema e encerramento devem refletir decisões clínicas documentadas.

      </p>

      <form id="treatmentForm">

        <label>Início do tratamento

          <input type="date" name="start" value="${esc(x.start||'')}">

        </label>

        <label>Data prevista do término

          <input type="date" name="expectedEnd"

            value="${esc(x.expectedEnd||'')}">

        </label>

        <p class="muted">

          Sem data informada, a ficha mostra estimativa de seis meses,

          que não substitui o planejamento clínico.

        </p>

        <label>Fase

          <select name="phase">

            ${opts([

              'Não informada',

              'Intensiva',

              'Manutenção',

              'Intensiva prolongada',

              'Encerrado'

            ],x.phase)}

          </select>

        </label>

        <label>Esquema

          <select name="scheme">

            ${opts([

              'Não informado',

              'RHZE',

              'RH',

              'Individualizado',

              'Suspenso por decisão clínica'

            ],x.scheme)}

          </select>

        </label>

        <label>Modalidade

          <select name="mode">

            ${opts([

              'Não informado',

              'TDO presencial',

              'TDO digital',

              'Retirada semanal',

              'Autoadministrado',

              'Hospitalar'

            ],x.mode)}

          </select>

        </label>

        <label>Local de acompanhamento

          <select name="careSite">

            ${opts([

              'Não informado',

              'Somente UBS',

              'UBS e Clemente Ferreira',

              'Clemente Ferreira',

              'Outro serviço'

            ],x.careSite||'Não informado')}

          </select>

        </label>

        <label>Data de encerramento efetivo

          <input type="date" name="actualEnd"

            max="${TODAY}" value="${esc(x.actualEnd||'')}">

        </label>

        <label>Desfecho

          <select name="outcome">

            ${opts([

              'Não informado',

              'Cura',

              'Tratamento completo',

              'Transferência',

              'Mudança de diagnóstico',

              'Óbito',

              'Abandono',

              'Outro'

            ],x.outcome||'Não informado')}

          </select>

        </label>

        <label>Peso atual (kg)

          <input type="number" name="weight"

            min="1" max="400" step="0.1"

            placeholder="Ex.: 62.5">

        </label>

        <label>Data da atualização

          <input type="date" name="date" required

            max="${TODAY}" value="${TODAY}">

        </label>

        <label>Observações gerais

          <textarea name="generalNotes">${esc(x.notes||'')}</textarea>

        </label>

        <label>Justificativa da alteração

          <textarea name="reason"

            placeholder="Obrigatória para mudança de fase, esquema ou encerramento"></textarea>

        </label>

        <button>Salvar tratamento</button>

      </form>

    </section>

  `;

}

function exames(x) {

  const entries=[

    ...arr(x.bks).map(v=>({...v,type:'BK'})),

    ...arr(x.rx).map(v=>({...v,type:'Raio X'}))

  ];

  const bk=last(x.bks);

  const rx=last(x.rx);

  return `

    <section class="panel">

      <h2>BK e raio X</h2>

      ${line(

        'Último BK',

        bk?`${fmt(bk.date)} • ${bk.result}`:'Não registrado'

      )}

      ${line(

        'Último raio X',

        rx?`${fmt(rx.date)} • ${rx.result}`:'Não registrado'

      )}

      <form id="examForm">

        <label>Exame

          <select name="type">

            <option value="bk">BK</option>

            <option value="rx">Raio X</option>

          </select>

        </label>

        <label>Data

          <input name="date" type="date" required

            max="${TODAY}" value="${TODAY}">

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

      <h3>Histórico de exames</h3>

      ${sorted(entries).map(e=>`

        <div class="record">

          <b>${fmt(e.date)} • ${esc(e.type)}: ${esc(e.result)}</b>

          ${e.notes?`<p>${esc(e.notes)}</p>`:''}

        </div>

      `).join('')||'<p>Nenhum exame registrado.</p>'}

    </section>

  `;

}

function consultas(x) {

  const next=nextVisit(x);

  return `

    <section class="panel">

      <h2>Consultas e agenda</h2>

      ${line(

        'Próxima consulta',

        next?`${fmt(next.date)} • ${next.kind}`:'Não agendada'

      )}

      <form id="visitForm">

        <label>Data

          <input type="date" name="date" required>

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

            <option>Cancelada</option>

          </select>

        </label>

        <label>Desfecho / observações

          <textarea name="outcome"></textarea>

        </label>

        <button>Registrar consulta</button>

      </form>

      <h3>Histórico de consultas</h3>

      ${sorted(x.visits).map(v=>`

        <div class="record">

          <b>

            ${fmt(v.date)} • ${esc(v.kind)} • ${esc(v.status)}

          </b>

          <p>${esc(v.outcome||'')}</p>

        </div>

      `).join('')||'<p>Nenhuma consulta registrada.</p>'}

    </section>

  `;

}

function historico(x) {

  const items=[

    ...arr(x.events),

    ...arr(x.weightHistory).map(v=>({

      date:v.date,

      type:'Peso',

      detail:`${v.kg} kg ${v.notes||''}`

    })),

    ...arr(x.phaseHistory).map(v=>({

      date:v.date,

      type:'Mudança de fase',

      detail:`${v.from} → ${v.to} | ${v.notes||''}`

    })),

    ...arr(x.bks).map(v=>({

      date:v.date,

      type:'BK',

      detail:`${v.result} • ${v.notes||''}`

    })),

    ...arr(x.rx).map(v=>({

      date:v.date,

      type:'Raio X',

      detail:`${v.result} • ${v.notes||''}`

    })),

    ...arr(x.visits).map(v=>({

      date:v.date,

      type:`Consulta ${v.kind||''}`,

      detail:`${v.status||''} • ${v.outcome||''}`

    })),

    ...arr(x.pickups).map(v=>({

      date:v.date,

      type:'Retirada',

      detail:`${v.quantity} doses • retorno ${fmt(v.returnDate)}`

    }))

  ];

  return `

    <section class="panel">

      <h2>Histórico completo</h2>

      <p>Registros de tratamento, exames, consultas, peso e retiradas.</p>

      ${sorted(items).map(e=>`

        <div class="record">

          <b>${fmt(e.date)} • ${esc(e.type)}</b>

          <p>${esc(e.detail||'')}</p>

        </div>

      `).join('')||'<p>Sem registros adicionais.</p>'}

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

        <label>Quantidade de doses

          <input type="number" name="quantity" min="1" required>

        </label>

        <label>Próximo retorno previsto

          <input type="date" name="returnDate" required>

        </label>

        <button>Registrar entrega</button>

      </form>

      ${sorted(x.pickups).map(v=>`

        <div class="record">

          ${fmt(v.date)} • ${esc(v.quantity)} doses •

          Retorno ${fmt(v.returnDate)}

        </div>

      `).join('')||'<p>Nenhuma retirada registrada.</p>'}

    </section>

  `;

}

function faltas(x) {

  const r=x.dayRecords||{};

  const dates=Object.keys(r).filter(d=>r[d]==='falta').sort();

  const pairs=dates.filter(d=>{

    const prev=new Date(`${d}T12:00:00Z`);

    prev.setUTCDate(prev.getUTCDate()-1);

    return r[prev.toISOString().slice(0,10)]==='falta';

  });

  return `

    <section class="panel">

      <h2>🚨 Faltas e busca ativa</h2>

      <div class="grid">

        <div class="tile">

          Faltas registradas

          <strong>${dates.length}</strong>

        </div>

        <div class="tile">

          Pares consecutivos

          <strong>${pairs.length}</strong>

        </div>

      </div>

      ${pairs.length

        ? '<div class="danger">Há faltas consecutivas. Avaliar busca ativa conforme protocolo.</div>'

        : ''}

      ${dates.slice().reverse().map(d=>

        line('Falta de medicação',fmt(d))

      ).join('')||'<p>Nenhuma falta registrada.</p>'}

      <h3>Registrar providência</h3>

      <form id="contactForm">

        <label>Data

          <input type="date" name="date" required

            max="${TODAY}" value="${TODAY}">

        </label>

        <label>Tipo

          <select name="type">

            <option>Busca ativa telefônica</option>

            <option>Visita domiciliar</option>

            <option>Contato com ACS/equipe</option>

            <option>Contato com serviço de referência</option>

            <option>Outro</option>

          </select>

        </label>

        <label>Resultado e providências

          <textarea name="detail" required></textarea>

        </label>

        <button>Salvar providência</button>

      </form>

      <h3>Contatos anteriores</h3>

      ${sorted(x.contacts).map(e=>`

        <div class="record">

          <b>${fmt(e.date)} • ${esc(e.type)}</b>

          <p>${esc(e.detail)}</p>

        </div>

      `).join('')||'<p>Nenhum contato registrado.</p>'}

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

  if($('#app').hidden) return;

  $('#patient').innerHTML=patients.map(x=>`

    <option value="${esc(x.id)}" ${x.id===selected?'selected':''}>

      ${esc(x.name)}${finished(x)?' (encerrado)':''}

    </option>

  `).join('')||'<option value="">Sem pacientes</option>';

  $('#year').value=year;

  $('#month').value=month;

  document.querySelectorAll('nav button').forEach(b=>{

    b.classList.toggle('active',b.dataset.view===view);

  });

  const screens={

    ficha,

    calendario,

    tratamento,

    exames,

    consultas,

    historico,

    retiradas,

    faltas

  };

  try {

    const x=p();

    $('#content').innerHTML=

      view==='novo'

        ? newPatient()

        : view==='painel'

          ? panel()

          : view==='encerrados'

            ? encerrados()

            : x

              ? (screens[view]||ficha)(x)

              : `<section class="panel">

                   <h2>Nenhum paciente selecionado</h2>

                   <p>Cadastre um paciente para começar.</p>

                 </section>`;

  } catch(e) {

    console.error('Erro ao montar tela',e);

    $('#content').innerHTML=`

      <section class="panel">

        <h2>Não foi possível exibir esta aba</h2>

        <p>${esc(e.message)}</p>

        <button type="button" data-view="painel">

          Voltar ao painel

        </button>

      </section>

    `;

  }

  bind();

}

function bind() {

  document.querySelectorAll('[data-patient]').forEach(b=>{

    b.onclick=()=>{

      selected=b.dataset.patient;

      view='ficha';

      render();

    };

  });

  document.querySelectorAll('#content [data-view]').forEach(b=>{

    b.onclick=()=>{

      view=b.dataset.view;

      render();

    };

  });

  document.querySelectorAll('[name=mark]').forEach(b=>{

    b.onchange=()=>{

      mark=b.value;

    };

  });

  document.querySelectorAll('[data-day]').forEach(b=>{

    b.onclick=()=>safe(async()=>{

      const r={...(p().dayRecords||{})};

      const d=b.dataset.day;

      r[d]=r[d]===mark?'':mark;

      await save({dayRecords:r});

    });

  });

  const n=$('#newPatientForm');

  if(n) n.onsubmit=e=>{

    e.preventDefault();

    safe(async()=>{

      const o=Object.fromEntries(new FormData(n));

      const created=await api('/api/patients',{

        method:'POST',

        body:JSON.stringify(o)

      });

      selected=created.id;

      view='ficha';

      await refresh();

    });

  };

  const t=$('#treatmentForm');

  if(t) t.onsubmit=e=>{

    e.preventDefault();

    safe(async()=>{

      const x=p();

      const o=Object.fromEntries(new FormData(t));

      const changed=

        o.phase!==x.phase ||

        o.scheme!==x.scheme ||

        (o.phase==='Encerrado'&&!finished(x));

      if(changed&&!o.reason.trim()) {

        throw Error('Informe a justificativa clínica da alteração.');

      }

      if(o.phase==='Encerrado'&&!o.actualEnd) {

        throw Error('Informe a data efetiva de encerramento.');

      }

      if(o.actualEnd>TODAY) {

        throw Error('Data de encerramento futura não é permitida.');

      }

      const patch={

        start:o.start,

        expectedEnd:o.expectedEnd,

        phase:o.phase,

        scheme:o.scheme,

        mode:o.mode,

        careSite:o.careSite,

        actualEnd:o.phase==='Encerrado'?o.actualEnd:'',

        outcome:o.phase==='Encerrado'?o.outcome:'Não informado',

        notes:o.generalNotes,

        phaseHistory:arr(x.phaseHistory),

        weightHistory:arr(x.weightHistory),

        events:arr(x.events)

      };

      if(o.phase!==x.phase) {

        patch.phaseHistory.push({

          date:o.date,

          from:x.phase||'Não informada',

          to:o.phase,

          notes:o.reason

        });

      }

      if(+o.weight>0) {

        patch.weightHistory.push({

          date:o.date,

          kg:+o.weight,

          notes:o.reason

        });

      }

      patch.events.push({

        date:o.date,

        type:o.phase==='Encerrado'

          ? 'Encerramento de tratamento'

          : 'Atualização de tratamento',

        detail:o.reason||'Dados de acompanhamento atualizados'

      });

      await save(patch);

      view='ficha';

      render();

    });

  };

  const f=$('#examForm');

  if(f) f.onsubmit=e=>{

    e.preventDefault();

    safe(async()=>{

      const x=p();

      const o=Object.fromEntries(new FormData(f));

      if(o.date>TODAY) {

        throw Error('Data futura não permitida');

      }

      const entry={

        date:o.date,

        result:o.result,

        notes:o.notes

      };

      await save(

        o.type==='bk'

          ? {bks:[...arr(x.bks),entry]}

          : {rx:[...arr(x.rx),entry]}

      );

    });

  };

  const v=$('#visitForm');

  if(v) v.onsubmit=e=>{

    e.preventDefault();

    safe(async()=>{

      const x=p();

      const o=Object.fromEntries(new FormData(v));

      await save({

        visits:[...arr(x.visits),o]

      });

    });

  };

  const c=$('#contactForm');

  if(c) c.onsubmit=e=>{

    e.preventDefault();

    safe(async()=>{

      const x=p();

      const o=Object.fromEntries(new FormData(c));

      await save({

        contacts:[...arr(x.contacts),o],

        events:[

          ...arr(x.events),

          {

            date:o.date,

            type:o.type,

            detail:o.detail

          }

        ]

      });

    });

  };

  const r=$('#pickupForm');

  if(r) r.onsubmit=e=>{

    e.preventDefault();

    safe(async()=>{

      const x=p();

      const o=Object.fromEntries(new FormData(r));

      if(o.date>TODAY||o.returnDate<=o.date) {

        throw Error('Verifique as datas');

      }

      await save({

        pickups:[

          ...arr(x.pickups),

          {

            ...o,

            quantity:+o.quantity

          }

        ]

      });

    });

  };

}

$('#loginForm').onsubmit=e=>{

  e.preventDefault();

  safe(async()=>{

    await api('/api/login',{

      method:'POST',

      body:JSON.stringify({

        username:$('#username').value,

        password:$('#password').value

      })

    });

    $('#login').hidden=true;

    $('#app').hidden=false;

    $('#logout').hidden=false;

    $('#password').value='';

    await refresh();

  });

};

$('#logout').onclick=()=>safe(async()=>{

  await api('/api/logout',{method:'POST'});

  $('#app').hidden=true;

  $('#login').hidden=false;

  $('#logout').hidden=true;

});

$('#new').onclick=()=>{

  view='novo';

  render();

};

$('#patient').onchange=e=>{

  selected=e.target.value;

  view='ficha';

  render();

};

document.querySelectorAll('nav button').forEach(b=>{

  b.onclick=()=>{

    view=b.dataset.view;

    render();

  };

});

$('#year').onchange=e=>{

  year=e.target.value;

  render();

};

$('#month').onchange=e=>{

  month=e.target.value;

  render();

};

$('#month').innerHTML=MONTHS.map(

  (m,i)=>`<option value="${i}">${m}</option>`

).join('');

api('/api/me')

  .then(()=>{

    $('#login').hidden=true;

    $('#app').hidden=false;

    $('#logout').hidden=false;

    return refresh();

  })

  .catch(()=>{});
