'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  loadEnvFile,
  resolveConfig,
  startServer
} = require('../server');

async function withServer(options, callback) {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'tb-em-dia-test-')
  );
  const started = await startServer({
    quiet: true,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '0',
      TB_ADMIN_USER: 'equipe.teste',
      TB_ADMIN_PASSWORD: 'senha-de-teste-com-mais-de-16',
      TB_SESSION_SECRET: 'segredo-de-teste-com-mais-de-32-caracteres',
      ...(options.env || {})
    },
    demo: Boolean(options.demo),
    localDbPath: path.join(directory, 'test.sqlite')
  });

  try {
    await callback(started);
  } finally {
    await new Promise(resolve => started.server.close(resolve));
    await started.store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

async function request(base, route, options = {}) {
  const response = await fetch(base + route, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { response, body };
}

test('loadEnvFile lê .env sem sobrescrever variáveis do ambiente', () => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'tb-em-dia-env-')
  );
  const file = path.join(directory, '.env');
  fs.writeFileSync(
    file,
    [
      '# comentário',
      'TB_ADMIN_USER=usuario-do-arquivo',
      'TB_ADMIN_PASSWORD="senha com espaços"',
      'PORT=4567'
    ].join('\n')
  );

  try {
    const env = { PORT: '1234' };
    assert.equal(loadEnvFile(file, env), true);
    assert.equal(env.TB_ADMIN_USER, 'usuario-do-arquivo');
    assert.equal(env.TB_ADMIN_PASSWORD, 'senha com espaços');
    assert.equal(env.PORT, '1234');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('sem certificado CA, DATABASE_URL cai para SQLite local', () => {
  const config = resolveConfig({
    env: {
      NODE_ENV: 'development',
      TB_ADMIN_USER: 'equipe',
      TB_ADMIN_PASSWORD: 'senha-longa-de-teste-123',
      TB_SESSION_SECRET: 'segredo-longo-de-teste-com-mais-de-32',
      DATABASE_URL: 'postgresql://example.invalid/banco',
      DATABASE_CA_PATH: '/tmp/certificado-que-nao-existe.crt'
    }
  });

  assert.equal(config.storageMode, 'local-sqlite');
  assert.match(config.storageWarning, /SQLite local/);
});

test('produção exige credenciais e segredo próprios', () => {
  assert.throws(
    () => resolveConfig({
      env: { NODE_ENV: 'production' }
    }),
    /TB_ADMIN_USER/
  );
});

test('login, paciente, TDO auditado e logout funcionam no SQLite', async () => {
  await withServer({}, async ({ url }) => {
    const health = await request(url, '/api/health');
    assert.equal(health.response.status, 200);
    assert.equal(health.body.storage, 'local-sqlite');

    const unauthenticated = await request(url, '/api/patients');
    assert.equal(unauthenticated.response.status, 401);

    const wrongLogin = await request(url, '/api/login', {
      method: 'POST',
      body: JSON.stringify({
        username: 'equipe.teste',
        password: 'senha-errada'
      })
    });
    assert.equal(wrongLogin.response.status, 401);

    const login = await request(url, '/api/login', {
      method: 'POST',
      body: JSON.stringify({
        username: 'equipe.teste',
        password: 'senha-de-teste-com-mais-de-16'
      })
    });
    assert.equal(login.response.status, 200);

    const cookie = login.response.headers.get('set-cookie');
    assert.match(cookie, /tb_session=/);
    assert.match(cookie, /HttpOnly/i);
    const auth = { Cookie: cookie.split(';')[0] };

    const me = await request(url, '/api/me', { headers: auth });
    assert.equal(me.response.status, 200);

    const created = await request(url, '/api/patients', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        name: 'Paciente Fictício',
        start: '2026-12-01',
        sinan: 'TESTE-1',
        pront: 'TESTE'
      })
    });
    assert.equal(created.response.status, 201);
    assert.equal(created.body.name, 'Paciente Fictício');
    const patientId = created.body.id;

    const updated = await request(
      url,
      `/api/patients/${patientId}`,
      {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({
          phase: 'Intensiva',
          scheme: 'Esquema básico'
        })
      }
    );
    assert.equal(updated.response.status, 200);
    assert.equal(updated.body.phase, 'Intensiva');

    const emptyUpdate = await request(
      url,
      `/api/patients/${patientId}`,
      {
        method: 'PUT',
        headers: auth,
        body: JSON.stringify({})
      }
    );
    assert.equal(emptyUpdate.response.status, 400);

    const future = new Date(Date.now() + 86400000)
      .toISOString()
      .slice(0, 10);
    const futureTdo = await request(
      url,
      `/api/patients/${patientId}/tdo`,
      {
        method: 'PATCH',
        headers: auth,
        body: JSON.stringify({
          date: future,
          mark: 'tdo',
          expectedMark: null
        })
      }
    );
    assert.equal(futureTdo.response.status, 400);

    const tdo = await request(
      url,
      `/api/patients/${patientId}/tdo`,
      {
        method: 'PATCH',
        headers: auth,
        body: JSON.stringify({
          date: '2026-12-10',
          mark: 'tdo',
          expectedMark: null
        })
      }
    );
    assert.equal(tdo.response.status, 200);
    assert.equal(tdo.body.changed, true);

    const conflict = await request(
      url,
      `/api/patients/${patientId}/tdo`,
      {
        method: 'PATCH',
        headers: auth,
        body: JSON.stringify({
          date: '2026-12-10',
          mark: 'falta',
          expectedMark: null,
          reason: 'Correção de teste'
        })
      }
    );
    assert.equal(conflict.response.status, 409);

    const withoutReason = await request(
      url,
      `/api/patients/${patientId}/tdo`,
      {
        method: 'PATCH',
        headers: auth,
        body: JSON.stringify({
          date: '2026-12-10',
          mark: 'falta',
          expectedMark: 'tdo'
        })
      }
    );
    assert.equal(withoutReason.response.status, 400);

    const changed = await request(
      url,
      `/api/patients/${patientId}/tdo`,
      {
        method: 'PATCH',
        headers: auth,
        body: JSON.stringify({
          date: '2026-12-10',
          mark: 'falta',
          expectedMark: 'tdo',
          reason: 'Correção de teste'
        })
      }
    );
    assert.equal(changed.response.status, 200);
    assert.equal(changed.body.previousMark, 'tdo');
    assert.equal(changed.body.mark, 'falta');

    const history = await request(
      url,
      `/api/patients/${patientId}/tdo/history`,
      { headers: auth }
    );
    assert.equal(history.response.status, 200);
    assert.equal(history.body.length, 2);
    assert.equal(history.body[0].record_date, '2026-12-10');
    assert.equal(history.body[0].reason, 'Correção de teste');

    const patients = await request(url, '/api/patients', {
      headers: auth
    });
    assert.equal(patients.body.length, 1);
    assert.equal(
      patients.body[0].dayRecords['2026-12-10'],
      'falta'
    );

    const unknownApi = await request(url, '/api/nao-existe', {
      headers: auth
    });
    assert.equal(unknownApi.response.status, 404);

    const invalidJson = await fetch(url + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{json-invalido'
    });
    assert.equal(invalidJson.status, 400);

    const logout = await request(url, '/api/logout', {
      method: 'POST',
      headers: auth
    });
    assert.equal(logout.response.status, 200);

    const afterLogout = await request(url, '/api/me', {
      headers: auth
    });
    assert.equal(afterLogout.response.status, 401);
  });
});

test('demonstração cria somente paciente fictício em banco vazio', async () => {
  await withServer({ demo: true }, async ({ url }) => {
    const login = await request(url, '/api/login', {
      method: 'POST',
      body: JSON.stringify({
        username: 'equipe.teste',
        password: 'senha-de-teste-com-mais-de-16'
      })
    });
    assert.equal(login.response.status, 200);
    const cookie = login.response.headers.get('set-cookie');
    const auth = { Cookie: cookie.split(';')[0] };

    const patients = await request(url, '/api/patients', {
      headers: auth
    });
    assert.equal(patients.body.length, 1);
    assert.equal(patients.body[0].name, 'Paciente de demonstração');
    assert.match(patients.body[0].notes, /fictícios/i);
  });
});
