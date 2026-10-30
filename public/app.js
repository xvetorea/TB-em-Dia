'use strict';

/* TB EM DIA | INTERFACE V2

   Protótipo com dados fictícios.

   Compatível com as rotas /api já utilizadas.

*/

const $ = s => document.querySelector(s);

const MONTHS = [

  'Janeiro','Fevereiro','Março','Abril','Maio','Junho',

  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'

];

function today() {

  const d = new Date();

  return new Date(

    d.getTime() - d.getTimezoneOffset() * 60000

  ).toISOString().slice(0,10);

}

let patients = [];

let selected = '';

let view = 'painel';

let year = today().slice(0,4);

let month = String(Number(today().slice(5,7))-1);

let mark = 'tdo';

let filter = '';

const esc = value => String(value ?? '').replace(

  /[&<>"']/g,

  c => ({

    '&':'&amp;',

    '<':'&lt;',

    '>':'&gt;',

    '"':'&quot;',

    "'":'&#39;'

  })[c]

);

const arr = v => Array.isArray(v) ? v : [];

const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};

const fmt = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d||''))

  ? d.split('-').reverse().join('/')

  : 'Não informado';

const ym = () => `${year}-${String(+month+1).padStart(2,'0')}`;

const patient = () => patients.find(x=>String(x.id)===String(selected));

const sorted = a => arr(a).slice().sort(

  (a,b)=>String(b?.date||'').localeCompare(String(a?.date||''))

);

const last = a => sorted(a)[0];

function state(x) {

  if (x.status === 'Pausado') return 'Pausado';

  if (x.status === 'Abandono') return 'Abandono';

  if (x.status === 'Encerrado' || x.phase === 'Encerrado')

    return 'Encerrado';

  if (x.phase === 'Manutenção') return 'Manutenção';

  if (x.phase === 'Intensiva' || x.phase === 'Intensiva prolongada')

    return 'Intensiva';

  return 'Não informada';

}

function nextVisit(x) {

  return arr(x.visits)

    .filter(v=>v?.status==='Agendada' && v.date>=today())

    .sort((a,b)=>a.date.localeCompare(b.date))[0];

}

function addMonths(start,n) {

  if(!/^\d{4}-\d{2}-\d{2}$/.test(start||'')) return '';

  const [y,m,d] = start.split('-').map(Number);

  const a = new Date(Date.UTC(y,m-1+n,1));

  const max = new Date(Date.UTC(

    a.getUTCFullYear(),a.getUTCMonth()+1,0

  )).getUTCDate();

  a.setUTCDate(Math.min(d,max));

  return a.toISOString().slice(0,10);

}

function line(label,value) {

  return `<div class="tb-line">

    <span>${esc(label)}</span>

    <strong>${esc(value ?? 'Não informado')}</strong>

  </div>`;

}

function card(title,content) {

  return `<section class="tb-card">

    <h2>${title}</h2>${content}

  </section>`;

}

function empty(message) {

  return `<p class="tb-muted">${esc(message)}</p>`;

}

function action(label,target,style='') {

  return `<button type="button" class="tb-action ${style}"

    data-view="${target}">${label}</button>`;

}

function field(name,label,type='text',value='',extra='') {

  return `<label class="tb-field">${label}

    <input name="${name}" type="${type}"

      value="${esc(value)}" ${extra}>

  </label>`;

}

function selectField(name,label,values,current) {

  return `<label class="tb-field">${label}

    <select name="${name}">

      ${values.map(v=>`

        <option value="${esc(v)}" ${v===current?'selected':''}>

          ${esc(v)}

        </option>

      `).join('')}

    </select>

  </label>`;

}

function textareaField(name,label,value='') {

  return `<label class="tb-field">${label}

    <textarea name="${name}" rows="3">${esc(value)}</textarea>

  </label>`;

}

function saveButton(label='Salvar registro') {

  return `<button type="submit" class="tb-save">${label}</button>`;

}

function notice(text) {

  return `<div class="tb-notice">${esc(text)}</div>`;

}

function patientButton(x) {

  return `<button type="button" class="tb-person"

    data-patient="${esc(x.id)}">

    <span>👤</span>

    <span class="tb-person-text">

      <strong>${esc(x.name||'Sem nome')}</strong>

      <small>${esc(state(x))} • Início: ${fmt(x.start)}</small>

    </span>

    <span>›</span>

  </button>`;

}

/* VISUAL */

function installStyle() {

  if ($('#tb-style')) return;

  const s=document.createElement('style');

  s.id='tb-style';

  s.textContent=`

    body {

      background:#edf7f8!important;

      color:#244653;

    }

    #app {

      background:#edf7f8;

      min-height:100vh;

    }

    #app nav {

      display:none!important;

    }

    #content {

      max-width:900px;

      margin:auto;

      padding:12px 12px 45px;

    }

    #content * {

      box-sizing:border-box;

    }

    #content .tb-hero {

      background:linear-gradient(135deg,#087e90,#15a99b);

      color:white;

      padding:22px;

      border-radius:22px;

      margin-bottom:16px;

      box-shadow:0 8px 22px #087e9022;

    }

    #content .tb-hero h1 {

      color:white;

      margin:0 0 6px;

      font-size:25px;

    }

    #content .tb-hero p {

      color:#e7fffc;

      margin:5px 0;

    }

    #content .tb-menu {

      display:grid;

      grid-template-columns:repeat(2,minmax(0,1fr));

      gap:12px;

      margin:14px 0;

    }

    #content .tb-menu-btn {

      border:0;

      border-radius:19px;

      min-height:120px;

      padding:15px 8px;

      display:flex;

      flex-direction:column;

      align-items:center;

      justify-content:center;

      gap:8px;

      box-shadow:0 4px 12px #1c546412;

      color:#264653;

      font-weight:700;

      font-size:14px;

      cursor:pointer;

      text-align:center;

    }

    #content .tb-emoji {

      font-size:35px;

      line-height:1.2;

    }

    #content .tb-menu-btn small {

      font-size:12px;

      font-weight:500;

      opacity:.75;

    }

    #content .tb-blue {background:#d5edff}

    #content .tb-green {background:#d7f5e6}

    #content .tb-purple {background:#e9ddff}

    #content .tb-yellow {background:#fff0c7}

    #content .tb-pink {background:#ffe0e9}

    #content .tb-orange {background:#ffe4d5}

    #content .tb-mint {background:#d2f3f0}

    #content .tb-gray {background:#e1eaf3}

    #content .tb-stats {

      display:grid;

      grid-template-columns:repeat(3,minmax(0,1fr));

      gap:9px;

      margin-bottom:17px;

    }

    #content .tb-stat {

      padding:13px 5px;

      border-radius:16px;

      text-align:center;

      background:white;

    }

    #content .tb-stat strong {

      display:block;

      font-size:25px;

      color:#087e90;

    }

    #content .tb-stat span {

      font-size:11px;

      color:#456773;

    }

    #content .tb-card {

      background:white;

      border-radius:19px;

      padding:18px;

      margin:14px 0;

      box-shadow:0 4px 16px #205b6810;

    }

    #content .tb-card h2 {

      font-size:19px;

      color:#087e90;

      margin:0 0 15px;

    }

    #content .tb-line {

      display:flex;

      justify-content:space-between;

      gap:15px;

      border-bottom:1px solid #edf1f3;

      padding:11px 0;

      font-size:13px;

    }

    #content .tb-line span {

      color:#57707b;

      flex:1;

    }

    #content .tb-line strong {

      text-align:right;

      overflow-wrap:anywhere;

      flex:1;

    }

    #content .tb-action,

    #content .tb-save,

    #content .tb-back {

      border:0;

      border-radius:13px;

      padding:12px 15px;

      background:#087e90;

      color:white;

      font-weight:700;

      cursor:pointer;

      margin:5px 5px 5px 0;

    }

    #content .tb-back {

      background:#d5edff;

      color:#15566d;

      margin-bottom:13px;

    }

    #content .tb-save {

      width:100%;

      margin-top:12px;

      padding:15px;

      background:#079d8c;

    }

    #content .tb-person {

      width:100%;

      display:flex;

      align-items:center;

      gap:12px;

      padding:15px 10px;

      border:0;

      border-bottom:1px solid #edf1f3;

      background:white;

      text-align:left;

      color:#244653;

    }

    #content .tb-person-text {

      flex:1;

      display:flex;

      flex-direction:column;

      gap:4px;

      min-width:0;

    }

    #content .tb-person-text small {

      color:#66818b;

    }

    #content .tb-field {

      display:block;

      margin:15px 0;

      font-weight:600;

      font-size:14px;

      color:#345664;

    }

    #content .tb-field input,

    #content .tb-field select,

    #content .tb-field textarea {

      display:block;

      width:100%;

      margin-top:7px;

      padding:12px;

      background:#f8fbfc;

      border:1px solid #cddfe4;

      border-radius:12px;

      color:#243f4b;

      font-size:16px;

      font-weight:400;

    }

    #content .tb-record {

      border-left:4px solid #13a49b;

      background:#f2faf9;

      border-radius:8px;

      padding:12px;

      margin:9px 0;

      overflow-wrap:anywhere;

    }

    #content .tb-muted {

      color:#6c858d;

      font-size:13px;

    }

    #content .tb-notice {

      background:#fff0c9;

      padding:13px;

      border-radius:12px;

      margin:12px 0;

      color:#795b1b;

      font-size:13px;

    }

    #content .tb-alert {

      background:#ffe4de;

      color:#923c32;

      padding:12px;

      border-radius:12px;

      margin:8px 0;

    }

    #content .tb-calendar {

      display:grid;

      grid-template-columns:repeat(7,minmax(0,1fr));

      gap:4px;

      margin-top:12px;

    }

    #content .tb-day {

      border:0;

      border-radius:9px;

      background:#edf3f6;

      padding:10px 2px;

      font-size:12px;

      min-height:48px;

      color:#244653;

    }

    #content .tb-day.tdo,

    #content .tb-day.presenca {

      background:#bcebd3;

    }

    #content .tb-day.falta {

      background:#ffc9c4;

    }

    #content .tb-day.informada {

      background:#fff0ba;

    }

    #content .tb-day.retirada {

      background:#dcd0ff;

    }

    #content .tb-head {

      font-size:10px;

      text-align:center;

      font-weight:700;

    }

    #content .tb-choices label {

      display:inline-block;

      margin:7px 9px 7px 0;

      font-size:13px;

    }

    #content .tb-choices input {

      width:auto;

      display:inline;

    }

    @media(min-width:700px) {

      #content .tb-menu {

        grid-template-columns:repeat(3,minmax(0,1fr));

      }

    }

  `;

  document.head.appendChild(s);

}

function menuItem(emoji,title,target,color,subtitle='') {

  return `<button type="button"

    class="tb-menu-btn ${color}"

    data-view="${target}">

    <span class="tb-emoji">${emoji}</span>

    <span>${title}</span>

    ${subtitle?`<small>${subtitle}</small>`:''}

  </button>`;

}

function back(title) {

  return `

    <button type="button" class="tb-back" data-view="painel">

      🏠 Voltar ao início

    </button>

    <div class="tb-hero">

      <h1>${title}</h1>

      <p>${patient() ? esc(patient().name) : 'TB em Dia'}</p>

    </div>

  `;

}

/* SERVIDOR */

async function api(url,options={}) {

  const res=await fetch(url,{

    credentials:'same-origin',

    headers:{'Content-Type':'application/json'},

    ...options

  });

  if(res.status===401) {

    $('#app').hidden=true;

    $('#login').hidden=false;

    throw Error('Faça login novamente.');

  }

  const result=await res.json().catch(()=>null);

  if(!res.ok) {

    throw Error(result?.error||`Erro do servidor (${res.status})`);

  }

  return result;

}

async function refresh() {

  const result=await api('/api/patients');

  if(!Array.isArray(result)) {

    throw Error('O servidor não retornou a lista de pacientes.');

  }

  patients=result;

  if(!patients.some(x=>String(x.id)===String(selected))) {

    selected=patients[0]?.id||'';

  }

  render();

}

async function save(changes) {

  const x=patient();

  if(!x) throw Error('Selecione um paciente.');

  await api(`/api/patients/${encodeURIComponent(x.id)}`,{

    method:'PUT',

    body:JSON.stringify(changes)

  });

  await refresh();

}

async function safe(fn) {

  try {

    await fn();

  } catch(e) {

    console.error(e);

    alert(e.message||'Não foi possível concluir.');

  }

}

/* ALERTAS */

function alerts(x) {

  const result=[];

  if(['Encerrado','Abandono'].includes(state(x))) return result;

  if(x.start &&

    ym()>=x.start.slice(0,7) &&

    ym()<=today().slice(0,7) &&

    !arr(x.bks).some(b=>String(b?.date||'').startsWith(ym()))

  ) {

    result.push('Verificar indicação e registro do BK mensal.');

  }

  if(Object.entries(obj(x.dayRecords)).some(

    ([d,v])=>d.startsWith(ym())&&v==='falta'

  )) {

    result.push('Há falta de medicação registrada.');

  }

  if(arr(x.visits).some(

    v=>v?.status==='Agendada' && v.date<today()

  )) {

    result.push('Consulta com data passada ainda consta agendada.');

  }

  if(state(x)==='Pausado') {

    result.push('Tratamento interrompido: verificar plano de acompanhamento.');

  }

  return result;

}

/* TELA INICIAL */

function painel() {

  const counts={

    total:patients.length,

    active:patients.filter(x=>!['Encerrado','Abandono'].includes(state(x))).length,

    alerts:patients.filter(x=>alerts(x).length).length,

    closed:patients.filter(x=>state(x)==='Encerrado').length

  };

  return `

    <div class="tb-hero">

      <h1>🫁 TB em Dia</h1>

      <p>Monitoramento do tratamento da tuberculose</p>

      <p>Olá, profissional! 👋</p>

    </div>

    <div class="tb-stats">

      <div class="tb-stat tb-green">

        <strong>${counts.active}</strong><span>Em acompanhamento</span>

      </div>

      <div class="tb-stat tb-yellow">

        <strong>${counts.alerts}</strong><span>Com alertas</span>

      </div>

      <div class="tb-stat tb-purple">

        <strong>${counts.closed}</strong><span>Encerrados</span>

      </div>

    </div>

    <h2>Escolha uma função</h2>

    <div class="tb-menu">

      ${menuItem('👥','Todos os pacientes','pacientes','tb-blue')}

      ${menuItem('💊','Primeira fase','primeira','tb-yellow','Fase intensiva')}

      ${menuItem('🌿','Segunda fase','segunda','tb-green','Manutenção')}

      ${menuItem('👤','Ficha individual','ficha','tb-mint')}

      ${menuItem('📅','Calendário TDO','calendario','tb-blue')}

      ${menuItem('🔬','Exames e BK','exames','tb-purple')}

      ${menuItem('👩‍⚕️','Consultas','consultas','tb-pink')}

      ${menuItem('💉','Tratamento','tratamento','tb-green')}

      ${menuItem('📦','Retiradas','retiradas','tb-yellow')}

      ${menuItem('🚨','Faltas e busca ativa','faltas','tb-orange')}

      ${menuItem('⏸️','Interrompidos','pausados','tb-yellow')}

      ${menuItem('⚠️','Abandono','abandonos','tb-orange')}

      ${menuItem('📋','Histórico','historico','tb-blue')}

      ${menuItem('🏁','Encerrados','encerrados','tb-purple')}

      ${menuItem('➕','Novo paciente','novo','tb-mint')}

    </div>

    ${card('🚨 Prioridades da equipe',

      patients.filter(x=>alerts(x).length).map(x=>`

        ${patientButton(x)}

        ${alerts(x).map(a=>`<div class="tb-alert">⚠ ${esc(a)}</div>`).join('')}

      `).join('')||empty('Nenhum alerta identificado. Confira os registros.'))

    }

  `;

}

function listScreen(title,predicate) {

  const list=patients.filter(predicate).filter(x=>

    !filter || String(x.name||'').toLowerCase().includes(filter.toLowerCase())

  );

  return back(title)+card(title,`

    <label class="tb-field">Buscar paciente

      <input id="tbSearch" placeholder="Digite o nome"

        value="${esc(filter)}">

    </label>

    <div id="tbList">

      ${list.map(patientButton).join('')||

        empty('Nenhum paciente encontrado nesta categoria.')}

    </div>

  `);

}

/* FICHA INDIVIDUAL */

function ficha(x) {

  const bk=last(x.bks);

  const rx=last(x.rx);

  const next=nextVisit(x);

  const expected=x.expectedEnd||addMonths(x.start,6);

  return back('👤 Ficha individual')+

    card(`👤 ${esc(x.name)}`,`

      ${line('Situação',state(x))}

      ${line('Início',fmt(x.start))}

      ${line('Término previsto',

        fmt(expected)+(x.expectedEnd?'':' (estimativa)'))}

      ${line('Término efetivo',fmt(x.actualEnd))}

      ${line('Fase',x.phase||'Não informada')}

      ${line('Esquema',x.scheme||'Não informado')}

      ${line('Modalidade',x.mode||'Não informado')}

      ${line('Acompanhamento',x.careSite||'Não informado')}

      ${line('Último BK',

        bk?`${fmt(bk.date)} • ${bk.result}`:'Não registrado')}

      ${line('Último raio X',

        rx?`${fmt(rx.date)} • ${rx.result}`:'Não registrado')}

      ${line('Próxima consulta',

        next?`${fmt(next.date)} • ${next.kind}`:'Não agendada')}

      ${line('SINAN',x.sinan||'Não informado')}

      ${line('Prontuário',x.pront||'Não informado')}

      ${alerts(x).map(a=>`<div class="tb-alert">⚠ ${esc(a)}</div>`).join('')}

      ${action('🔄 Alterar fase / situação','situacao')}

      ${action('💊 Editar tratamento','tratamento')}

      ${action('🔬 Exames','exames')}

      ${action('👩‍⚕️ Consultas','consultas')}

      ${action('📅 Calendário','calendario')}

      ${action('📋 Histórico','historico')}

    `)+

    card('Observações gerais',

      `<p>${esc(x.notes||'Nenhuma observação.')}</p>`);

}

/* ALTERAÇÃO DE FASE E SITUAÇÃO */

function situacao(x) {

  return back('🔄 Alterar fase ou situação')+

    card('Situação atual',line('Classificação',state(x)))+

    card('Registrar mudança',`

      ${notice(

        'Mudanças de fase, interrupção, abandono e encerramento devem refletir decisão ou classificação documentada. O aplicativo não determina automaticamente o desfecho.'

      )}

      <form id="statusForm">

        ${selectField('destination','Nova situação',[

          'Intensiva',

          'Manutenção',

          'Pausado',

          'Abandono',

          'Encerrado'

        ],state(x))}

        ${field('date','Data da mudança','date',today(),

          `required max="${today()}"`)}

        ${selectField('outcome','Desfecho, quando aplicável',[

          'Não informado',

          'Cura',

          'Tratamento completo',

          'Transferência',

          'Mudança de diagnóstico',

          'Óbito',

          'Abandono',

          'Outro'

        ],x.outcome||'Não informado')}

        ${textareaField('reason','Justificativa e registro clínico')}

        ${saveButton('Confirmar mudança de situação')}

      </form>

    `);

}

/* TRATAMENTO */

function tratamento(x) {

  return back('💊 Tratamento')+

    card('Dados do tratamento',`

      ${notice(

        'Alterações de esquema e fase devem corresponder a condutas clínicas documentadas.'

      )}

      <form id="treatmentForm">

        ${field('start','Início','date',x.start||'')}

        ${field('expectedEnd','Término previsto','date',x.expectedEnd||'')}

        ${selectField('scheme','Esquema',[

          'Não informado','RHZE','RH',

          'Individualizado','Suspenso por decisão clínica'

        ],x.scheme||'Não informado')}

        ${selectField('mode','Modalidade',[

          'Não informado','TDO presencial','TDO digital',

          'Retirada semanal','Autoadministrado','Hospitalar'

        ],x.mode||'Não informado')}

        ${selectField('careSite','Local de acompanhamento',[

          'Não informado','Somente UBS',

          'UBS e Clemente Ferreira',

          'Clemente Ferreira','Outro serviço'

        ],x.careSite||'Não informado')}

        ${field('weight','Peso atual em kg','number','',

          'min="1" max="400" step="0.1"')}

        ${field('date','Data do registro','date',today(),

          `required max="${today()}"`)}

        ${textareaField('notes','Observações gerais',x.notes||'')}

        ${textareaField('reason','Justificativa da alteração')}

        ${saveButton('Salvar tratamento')}

      </form>

      ${action('🔄 Alterar fase ou situação','situacao')}

    `);

}

/* EXAMES */

function exames(x) {

  const records=[

    ...arr(x.bks).map(e=>({...e,type:'BK'})),

    ...arr(x.rx).map(e=>({...e,type:'Raio X'}))

  ];

  return back('🔬 Exames e BK')+

    card('Resumo dos exames',`

      ${line('Último BK',

        last(x.bks)?`${fmt(last(x.bks).date)} • ${last(x.bks).result}`:'Não registrado')}

      ${line('Último raio X',

        last(x.rx)?`${fmt(last(x.rx).date)} • ${last(x.rx).result}`:'Não registrado')}

      ${line('BK no mês selecionado',

        arr(x.bks).some(e=>String(e.date||'').startsWith(ym()))

          ? 'Registrado':'Sem registro')}

    `)+

    card('Registrar exame',`

      <form id="examForm">

        ${selectField('type','Tipo de exame',['BK','Raio X'],'BK')}

        ${field('date','Data','date',today(),

          `required max="${today()}"`)}

        ${selectField('result','Resultado / situação',[

          'Aguardando resultado','Negativo','Positivo',

          'Realizado','Não realizado'

        ],'Aguardando resultado')}

        ${textareaField('notes','Observações')}

        ${saveButton('Salvar exame')}

      </form>

    `)+

    card('Histórico de exames',

      sorted(records).map(e=>`

        <div class="tb-record">

          <strong>${fmt(e.date)} • ${esc(e.type)}: ${esc(e.result)}</strong>

          <p>${esc(e.notes||'')}</p>

        </div>

      `).join('')||empty('Nenhum exame registrado.'));

}

/* CONSULTAS */

function consultas(x) {

  const next=nextVisit(x);

  return back('👩‍⚕️ Consultas')+

    card('Agenda',line('Próxima consulta',

      next?`${fmt(next.date)} • ${next.kind}`:'Não agendada'))+

    card('Registrar consulta',`

      <form id="visitForm">

        ${field('date','Data','date','', 'required')}

        ${selectField('kind','Tipo',[

          'Enfermagem','Médica','Multiprofissional',

          'Clemente Ferreira'

        ],'Enfermagem')}

        ${selectField('status','Situação',[

          'Agendada','Compareceu','Faltou',

          'Remarcada','Cancelada'

        ],'Agendada')}

        ${textareaField('outcome','Desfecho e observações')}

        ${saveButton('Salvar consulta')}

      </form>

    `)+

    card('Histórico de consultas',

      sorted(x.visits).map(v=>`

        <div class="tb-record">

          <strong>${fmt(v.date)} • ${esc(v.kind)}</strong>

          <p>${esc(v.status)} • ${esc(v.outcome||'')}</p>

        </div>

      `).join('')||empty('Nenhuma consulta registrada.'));

}

/* CALENDÁRIO TDO */

function calendario(x) {

  const first=(new Date(+year,+month,1).getDay()+6)%7;

  const n=new Date(+year,+month+1,0).getDate();

  const records=obj(x.dayRecords);

  const days=[];

  for(let i=0;i<first;i++) {

    days.push('<div></div>');

  }

  for(let i=1;i<=n;i++) {

    const d=`${ym()}-${String(i).padStart(2,'0')}`;

    const v=records[d]||'';

    days.push(`

      <button type="button" class="tb-day ${esc(v)}"

        data-day="${d}">

        ${i}<br>${v==='falta'?'✕':v?'✓':'·'}

      </button>

    `);

  }

  const monthly=Object.entries(records)

    .filter(([d])=>d.startsWith(ym()))

    .map(([,v])=>v);

  return back('📅 Calendário TDO')+

    card(`${MONTHS[+month]} de ${year}`,`

      ${line('TDO observado',

        monthly.filter(v=>v==='tdo').length)}

      ${line('Comparecimentos',

        monthly.filter(v=>v==='presenca').length)}

      ${line('Faltas',

        monthly.filter(v=>v==='falta').length)}

      ${line('Tomadas informadas',

        monthly.filter(v=>v==='informada').length)}

      <p>Selecione o registro e toque no dia.</p>

      <div class="tb-choices">

        ${[

          ['tdo','TDO observado'],

          ['presenca','Compareceu'],

          ['falta','Falta'],

          ['informada','Tomada informada'],

          ['retirada','Retirada']

        ].map(([v,label])=>`

          <label>

            <input type="radio" name="mark" value="${v}"

              ${mark===v?'checked':''}>

            ${label}

          </label>

        `).join('')}

      </div>

      <div class="tb-calendar">

        ${['SEG','TER','QUA','QUI','SEX','SÁB','DOM']

          .map(d=>`<div class="tb-head">${d}</div>`).join('')}

        ${days.join('')}

      </div>

      <p class="tb-muted">

        Sem registro não significa falta. Retirada não comprova tomada.

      </p>

    `);

}

/* RETIRADAS */

function retiradas(x) {

  return back('📦 Retiradas de medicação')+

    card('Registrar entrega',`

      <form id="pickupForm">

        ${field('date','Data da entrega','date','',

          `required max="${today()}"`)}

        ${field('quantity','Quantidade de doses','number','',

          'required min="1"')}

        ${field('returnDate','Próximo retorno','date','','required')}

        ${saveButton('Registrar retirada')}

      </form>

    `)+

    card('Histórico de retiradas',

      sorted(x.pickups).map(v=>`

        <div class="tb-record">

          <strong>${fmt(v.date)}</strong>

          <p>${esc(v.quantity)} doses • Retorno ${fmt(v.returnDate)}</p>

        </div>

      `).join('')||empty('Nenhuma retirada registrada.'));

}

/* FALTAS E BUSCA ATIVA */

function faltas(x) {

  const dates=Object.entries(obj(x.dayRecords))

    .filter(([,v])=>v==='falta')

    .map(([d])=>d)

    .sort()

    .reverse();

  return back('🚨 Faltas e busca ativa')+

    card('Faltas registradas',

      dates.map(d=>line('Falta',fmt(d))).join('')||

      empty('Nenhuma falta registrada.'))+

    card('Registrar busca ativa',`

      <form id="contactForm">

        ${field('date','Data','date',today(),

          `required max="${today()}"`)}

        ${selectField('type','Tipo de contato',[

          'Busca ativa telefônica',

          'Visita domiciliar',

          'Contato com ACS/equipe',

          'Contato com serviço de referência',

          'Outro'

        ],'Busca ativa telefônica')}

        ${textareaField('detail','Resultado e providências')}

        ${saveButton('Salvar busca ativa')}

      </form>

    `)+

    card('Histórico de contatos',

      sorted(x.contacts).map(e=>`

        <div class="tb-record">

          <strong>${fmt(e.date)} • ${esc(e.type)}</strong>

          <p>${esc(e.detail)}</p>

        </div>

      `).join('')||empty('Nenhum contato registrado.'));

}

/* HISTÓRICO */

function historico(x) {

  const records=[

    ...arr(x.events),

    ...arr(x.phaseHistory).map(e=>({

      date:e.date,

      type:'Mudança de fase',

      detail:`${e.from||''} → ${e.to||''} | ${e.notes||''}`

    })),

    ...arr(x.weightHistory).map(e=>({

      date:e.date,

      type:'Peso',

      detail:`${e.kg} kg`

    })),

    ...arr(x.bks).map(e=>({

      date:e.date,

      type:'BK',

      detail:`${e.result} • ${e.notes||''}`

    })),

    ...arr(x.rx).map(e=>({

      date:e.date,

      type:'Raio X',

      detail:`${e.result} • ${e.notes||''}`

    })),

    ...arr(x.visits).map(e=>({

      date:e.date,

      type:`Consulta ${e.kind||''}`,

      detail:`${e.status||''} • ${e.outcome||''}`

    })),

    ...arr(x.pickups).map(e=>({

      date:e.date,

      type:'Retirada',

      detail:`${e.quantity} doses • retorno ${fmt(e.returnDate)}`

    })),

    ...arr(x.contacts).map(e=>({

      date:e.date,

      type:e.type||'Busca ativa',

      detail:e.detail||''

    }))

  ];

  return back('📋 Histórico completo')+

    card('Linha do tempo',`

      ${sorted(records).map(e=>`

        <div class="tb-record">

          <strong>${fmt(e.date)} • ${esc(e.type)}</strong>

          <p>${esc(e.detail||'')}</p>

        </div>

      `).join('')||empty('Nenhum registro adicional.')}

    `);

}

/* CADASTRO */

function novo() {

  return back('➕ Novo paciente')+

    card('Cadastrar paciente',`

      <form id="newPatientForm">

        ${field('name','Nome','text','','required maxlength="200"')}

        ${field('start','Início do tratamento','date')}

        ${field('sinan','SINAN')}

        ${field('pront','Prontuário')}

        ${saveButton('Cadastrar paciente')}

      </form>

    `);

}

/* RENDERIZAÇÃO */

function render() {

  if($('#app').hidden) return;

  installStyle();

  const dropdown=$('#patient');

  const content=$('#content');

  dropdown.innerHTML=patients.map(x=>`

    <option value="${esc(x.id)}"

      ${String(x.id)===String(selected)?'selected':''}>

      ${esc(x.name)}

    </option>

  `).join('')||'<option value="">Sem pacientes</option>';

  if($('#year')) $('#year').value=year;

  if($('#month')) $('#month').value=month;

  const x=patient();

  try {

    let html='';

    if(view==='painel') html=painel();

    else if(view==='novo') html=novo();

    else if(view==='pacientes') {

      html=listScreen('👥 Todos os pacientes',()=>true);

    }

    else if(view==='primeira') {

      html=listScreen('💊 Primeira fase',

        q=>state(q)==='Intensiva');

    }

    else if(view==='segunda') {

      html=listScreen('🌿 Segunda fase',

        q=>state(q)==='Manutenção');

    }

    else if(view==='pausados') {

      html=listScreen('⏸️ Tratamentos interrompidos',

        q=>state(q)==='Pausado');

    }

    else if(view==='abandonos') {

      html=listScreen('⚠️ Abandono',

        q=>state(q)==='Abandono');

    }

    else if(view==='encerrados') {

      html=listScreen('🏁 Tratamentos encerrados',

        q=>state(q)==='Encerrado');

    }

    else if(!x) {

      html=back('Nenhum paciente selecionado')+

        card('Cadastro',empty('Cadastre um paciente para começar.'));

    }

    else {

      const screens={

        ficha,situacao,tratamento,exames,

        consultas,calendario,retiradas,faltas,historico

      };

      html=(screens[view]||ficha)(x);

    }

    content.innerHTML=html;

  } catch(e) {

    console.error('Erro na tela',e);

    content.innerHTML=card('Erro ao exibir a tela',`

      <p>${esc(e.message)}</p>

      ${action('Voltar ao início','painel')}

    `);

  }

  bind();

}

function bind() {

  document.querySelectorAll('#content [data-view]').forEach(b=>{

    b.onclick=()=>{

      view=b.dataset.view;

      filter='';

      render();

      window.scrollTo(0,0);

    };

  });

  document.querySelectorAll('#content [data-patient]').forEach(b=>{

    b.onclick=()=>{

      selected=b.dataset.patient;

      view='ficha';

      filter='';

      render();

      window.scrollTo(0,0);

    };

  });

  const search=$('#tbSearch');

  if(search) {

    search.oninput=()=>{

      filter=search.value.toLowerCase();

      const list=$('#tbList');

      if(!list) return;

      list.querySelectorAll('[data-patient]').forEach(b=>{

        const name=b.querySelector('strong')?.textContent||'';

        b.hidden=!name.toLowerCase().includes(filter);

      });

    };

  }

  document.querySelectorAll('#content [name=mark]').forEach(b=>{

    b.onchange=()=>mark=b.value;

  });

  document.querySelectorAll('#content [data-day]').forEach(b=>{

    b.onclick=()=>safe(async()=>{

      const x=patient();

      const records={...obj(x.dayRecords)};

      const d=b.dataset.day;

      if(records[d]===mark) delete records[d];

      else records[d]=mark;

      await save({dayRecords:records});

    });

  });

  const n=$('#newPatientForm');

  if(n) n.onsubmit=e=>{

    e.preventDefault();

    safe(async()=>{

      const data=Object.fromEntries(new FormData(n));

      const created=await api('/api/patients',{

        method:'POST',

        body:JSON.stringify(data)

      });

      selected=created.id;

      view='ficha';

      await refresh();

    });

  };

  const statusForm=$('#statusForm');

  if(statusForm) statusForm.onsubmit=e=>{

    e.preventDefault();

    safe(async()=>{

      const x=patient();

      const o=Object.fromEntries(new FormData(statusForm));

      if(!o.reason.trim()) {

        throw Error('Informe a justificativa da mudança.');

      }

      if(o.date>today()) {

        throw Error('A data não pode ser futura.');

      }

      if(o.destination==='Encerrado' &&

         o.outcome==='Não informado') {

        throw Error('Informe o desfecho do encerramento.');

      }

      const old=state(x);

      const destination=o.destination;

      const patch={

        events:[

          ...arr(x.events),

          {

            date:o.date,

            type:'Mudança de situação',

            detail:`${old} → ${destination}. ${o.reason}`

          }

        ]

      };

      if(destination==='Pausado'||destination==='Abandono') {

        patch.status=destination;

        patch.phase=x.phase||'Não informada';

      } else if(destination==='Encerrado') {

        patch.status='Encerrado';

        patch.phase='Encerrado';

        patch.actualEnd=o.date;

        patch.outcome=o.outcome;

      } else {

        patch.status='Ativo';

        patch.phase=destination;

        patch.actualEnd='';

        patch.outcome='Não informado';

      }

      if(old!==destination) {

        patch.phaseHistory=[

          ...arr(x.phaseHistory),

          {

            date:o.date,

            from:old,

            to:destination,

            notes:o.reason

          }

        ];

      }

      await save(patch);

      view='ficha';

      render();

    });

  };

  const t=$('#treatmentForm');

  if(t) t.onsubmit=e=>{

    e.preventDefault();

    safe(async()=>{

      const x=patient();

      const o=Object.fromEntries(new FormData(t));

      if(o.date>today()) {

        throw Error('Data futura não permitida.');

      }

      if(o.scheme!==x.scheme && !o.reason.trim()) {

        throw Error('Justifique a mudança do esquema.');

      }

      const patch={

        start:o.start,

        expectedEnd:o.expectedEnd,

        scheme:o.scheme,

        mode:o.mode,

        careSite:o.careSite,

        notes:o.notes,

        events:[

          ...arr(x.events),

          {

            date:o.date,

            type:'Atualização do tratamento',

            detail:o.reason||'Dados de acompanhamento atualizados'

          }

        ]

      };

      if(Number(o.weight)>0) {

        patch.weightHistory=[

          ...arr(x.weightHistory),

          {

            date:o.date,

            kg:Number(o.weight),

            notes:o.reason

          }

        ];

      }

      await save(patch);

      view='ficha';

      render();

    });

  };

  const exam=$('#examForm');

  if(exam) exam.onsubmit=e=>{

    e.preventDefault();

    safe(async()=>{

      const x=patient();

      const o=Object.fromEntries(new FormData(exam));

      if(o.date>today()) throw Error('Data futura.');

      const record={

        date:o.date,

        result:o.result,

        notes:o.notes

      };

      await save(

        o.type==='BK'

          ? {bks:[...arr(x.bks),record]}

          : {rx:[...arr(x.rx),record]}

      );

    });

  };

  const visit=$('#visitForm');

  if(visit) visit.onsubmit=e=>{

    e.preventDefault();

    safe(async()=>{

      const x=patient();

      const o=Object.fromEntries(new FormData(visit));

      await save({

        visits:[...arr(x.visits),o]

      });

    });

  };

  const pickup=$('#pickupForm');

  if(pickup) pickup.onsubmit=e=>{

    e.preventDefault();

    safe(async()=>{

      const x=patient();

      const o=Object.fromEntries(new FormData(pickup));

      if(o.date>today()||o.returnDate<=o.date) {

        throw Error('Verifique as datas da entrega e do retorno.');

      }

      await save({

        pickups:[

          ...arr(x.pickups),

          {...o,quantity:Number(o.quantity)}

        ]

      });

    });

  };

  const contact=$('#contactForm');

  if(contact) contact.onsubmit=e=>{

    e.preventDefault();

    safe(async()=>{

      const x=patient();

      const o=Object.fromEntries(new FormData(contact));

      if(!o.detail.trim()) {

        throw Error('Descreva o resultado do contato.');

      }

      await save({

        contacts:[...arr(x.contacts),o]

      });

    });

  };

}

/* LOGIN E NAVEGAÇÃO */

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

    view='painel';

    await refresh();

  });

};

$('#logout').onclick=()=>safe(async()=>{

  await api('/api/logout',{method:'POST'});

  patients=[];

  selected='';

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

installStyle();

api('/api/me')

  .then(async()=>{

    $('#login').hidden=true;

    $('#app').hidden=false;

    $('#logout').hidden=false;

    await refresh();

  })

  .catch(e=>{

    console.error('Inicialização:',e);

    $('#app').hidden=true;

    $('#login').hidden=false;

  });
