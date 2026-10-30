
/* TDO: REGISTROS AUDITADOS */

const TDO_LABELS = {
  tdo: 'TDO observado',
  presenca: 'Compareceu',
  falta: 'Falta',
  informada: 'Tomada informada',
  retirada: 'Retirada de medicação'
};

function tdoLabel(value) {
  return TDO_LABELS[value] || 'Sem registro';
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

  if (!window.confirm(message)) {
    return;
  }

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
      'Nenhuma alteração auditada registrada até o momento.'
    );
    return;
  }

  container.innerHTML = records.map(record => {
    const date = String(record.record_date || '').slice(0, 10);

    const timestamp = record.at
      ? new Date(record.at).toLocaleString('pt-BR')
      : 'Não informado';

    return `
      <div class="tb-record">
        <strong>${esc(fmt(date))}</strong>
        <p>Antes: ${esc(tdoLabel(record.previous_mark))}</p>
        <p>Depois: ${esc(tdoLabel(record.new_mark))}</p>
        <p>Alterado em: ${esc(timestamp)}</p>
        <p>Conta: ${esc(record.user_id)}</p>
        ${record.reason
          ? `<p>Justificativa: ${esc(record.reason)}</p>`
          : ''}
      </div>
    `;
  }).join('');
}
