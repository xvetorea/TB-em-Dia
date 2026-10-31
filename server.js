
'use strict';

/*
 TB EM DIA
 Servidor Node.js + Express + PostgreSQL

 UBS Costa Melo

 Recursos:
 - Autenticação e sessões
 - Cadastro e atualização de pacientes
 - Tratamento e acompanhamento
 - Exames e controle mensal de BK
 - Consultas e busca ativa
 - Calendário TDO auditado
 - Histórico de alterações

 Protótipo para testes com dados fictícios.
*/

const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { Pool } = require('pg');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();

const PORT = process.env.PORT || 3000;
const LOGIN_USER = process.env.TB_ADMIN_USER;
const LOGIN_PASSWORD = process.env.TB_ADMIN_PASSWORD;
const SESSION_SECRET = process.env.TB_SESSION_SECRET;
const DATABASE_URL = process.env.DATABASE_URL;
const NODE_ENV = process.env.NODE_ENV || 'development';

const COOKIE = 'tb_session';
const SESSION_DURATION = 8 * 60 * 60 * 1000;

const caPath = '/etc/secrets/prod-ca-2021.crt';

/* CONFIGURAÇÕES OBRIGATÓRIAS */

if (
  !LOGIN_USER ||
  !LOGIN_PASSWORD ||
  !SESSION_SECRET ||
  SESSION_SECRET.length < 32
) {
  console.error('Configuração de autenticação inválida.');
  process.exit(1);
}

if (LOGIN_PASSWORD.length < 16) {
  console.error('A senha precisa de pelo menos 16 caracteres.');
  process.exit(1);
}

if (!DATABASE_URL) {
  console.error('DATABASE_URL não configurada.');
  process.exit(1);
}

if (!fs.existsSync(caPath)) {
  console.error('Certificado do banco não encontrado.');
  process.exit(1);
}

/* CONEXÃO COM O SUPABASE */

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: {
    rejectUnauthorized: true,
    ca: fs.readFileSync(caPath, 'utf8')
  },
  max: 5,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000
});

/* CAMPOS PERMITIDOS */

const FIELDS = [
  'name',
  'start',
  'sinan',
  'pront',
  'phase',
  'status',
  'scheme',
  'mode',
  'careSite',
  'expectedEnd',
  'actualEnd',
  'outcome',
  'weightHistory',
  'bks',
  'rx',
  'visits',
  'pickups',
  'contacts',
  'events',
  'dayRecords',
  'phaseHistory',
  'notes',

  /*
   Controle mensal complementar de BK.

   Não substitui o histórico de exames
   já existente no campo bks.
  */
  'bkTracking'
];

const ARRAY_FIELDS = [
  'weightHistory',
  'bks',
  'rx',
  'visits',
  'pickups',
  'contacts',
  'events',
  'phaseHistory'
];

const OBJECT_FIELDS = [
  'dayRecords',
  'bkTracking'
];

const STRING_FIELDS = FIELDS.filter(
  key =>
    !ARRAY_FIELDS.includes(key) &&
    !OBJECT_FIELDS.includes(key)
);

const ALLOWED_MARKS = [
  'tdo',
  'presenca',
  'falta',
  'informada',
  'retirada'
];

const BK_STATUSES = [
  'Não avaliado',
  'Indicado',
  'Pendente',
  'Coletado',
  'Resultado disponível',
  'Não indicado'
];

/* FUNÇÕES AUXILIARES */

function isObject(value) {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value);
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(
    object,
    key
  );
}

function hashIdentifier(value) {
  return crypto
    .createHash('sha256')
    .update(String(value))
    .digest('hex');
}

function hashPassword(
  value,
  salt = crypto.randomBytes(16).toString('hex')
) {
  return salt + ':' +
    crypto
      .scryptSync(value, salt, 64)
      .toString('hex');
}

function checkPassword(value, stored) {
  try {
    const [salt, hex] = stored.split(':');

    if (!salt || !hex) return false;

    const supplied = crypto.scryptSync(
      value,
      salt,
      64
    );

    const expected = Buffer.from(hex, 'hex');

    return supplied.length === expected.length &&
      crypto.timingSafeEqual(
        supplied,
        expected
      );
  } catch {
    return false;
  }
}

function validDate(value) {
  if (value === '') return true;

  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(
    value + 'T12:00:00Z'
  );

  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
}

function validCalendarDate(value) {
  return typeof value === 'string' &&
    value !== '' &&
    validDate(value);
}

function validMonth(value) {
  return typeof value === 'string' &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

function validOptionalString(value, max = 500) {
  return typeof value === 'string' &&
    value.length <= max;
}

function validBkTracking(value) {
  if (
    !isObject(value) ||
    Object.keys(value).length > 120
  ) {
    return false;
  }

  for (const [month, record] of Object.entries(value)) {
    if (!validMonth(month)) return false;

    if (!isObject(record)) return false;

    const allowedKeys = [
      'status',
      'date',
      'result',
      'notes',
      'reason'
    ];

    if (
      Object.keys(record).some(
        key => !allowedKeys.includes(key)
      )
    ) {
      return false;
    }

    if (
      !BK_STATUSES.includes(record.status)
    ) {
      return false;
    }

    if (
      record.date !== undefined &&
      !validDate(record.date)
    ) {
      return false;
    }

    if (
      record.result !== undefined &&
      !validOptionalString(record.result)
    ) {
      return false;
    }

    if (
      record.notes !== undefined &&
      !validOptionalString(record.notes, 2000)
    ) {
      return false;
    }

    if (
      record.reason !== undefined &&
      !validOptionalString(record.reason, 2000)
    ) {
      return false;
    }

    if (
      record.status === 'Não indicado' &&
      !String(record.reason || '').trim()
    ) {
      return false;
    }
  }

  return true;
}

function validatePatch(patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (!FIELDS.includes(key)) {
      return `Campo não permitido: ${key}`;
    }

    if (STRING_FIELDS.includes(key)) {
      const max = key === 'notes'
        ? 10000
        : key === 'name'
          ? 200
          : 500;

      if (!validOptionalString(value, max)) {
        return `Campo inválido: ${key}`;
      }
    }

    if (ARRAY_FIELDS.includes(key)) {
      if (
        !Array.isArray(value) ||
        value.length > 5000
      ) {
        return `Lista inválida: ${key}`;
      }

      if (
        value.some(item => !isObject(item))
      ) {
        return `Registro inválido em ${key}`;
      }
    }

    if (key === 'dayRecords') {
      if (
        !isObject(value) ||
        Object.keys(value).length > 5000
      ) {
        return 'Calendário inválido';
      }

      for (const [date, mark] of Object.entries(value)) {
        if (
          !validCalendarDate(date) ||
          ![...ALLOWED_MARKS, ''].includes(mark)
        ) {
          return 'Data ou marcação inválida no calendário';
        }
      }
    }

    if (
      key === 'bkTracking' &&
      !validBkTracking(value)
    ) {
      return 'Acompanhamento mensal de BK inválido';
    }
  }

  if (
    patch.name !== undefined &&
    !patch.name.trim()
  ) {
    return 'Nome inválido';
  }

  for (const field of [
    'start',
    'expectedEnd',
    'actualEnd'
  ]) {
    if (
      patch[field] !== undefined &&
      !validDate(patch[field])
    ) {
      return `Data inválida: ${field}`;
    }
  }

  if (
    patch.phase !== undefined &&
    ![
      'Não informada',
      'Intensiva',
      'Manutenção',
      'Intensiva prolongada',
      'Encerrado'
    ].includes(patch.phase)
  ) {
    return 'Fase inválida';
  }

  if (
    patch.status !== undefined &&
    ![
      'Ativo',
      'Pausado',
      'Abandono',
      'Encerrado'
    ].includes(patch.status)
  ) {
    return 'Situação inválida';
  }

  return null;
}

/* INICIALIZAÇÃO DO BANCO */

async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      user_hash TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      expires_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS patients (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS audit (
      id BIGSERIAL PRIMARY KEY,
      patient_id TEXT,
      action TEXT NOT NULL,
      detail TEXT,
      at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS tdo_audit (
      id BIGSERIAL PRIMARY KEY,
      patient_id TEXT NOT NULL,
      record_date DATE NOT NULL,
      previous_mark TEXT,
      new_mark TEXT,
      user_id INTEGER NOT NULL,
      reason TEXT,
      at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_tdo_audit_patient
      ON tdo_audit (patient_id, id DESC);
  `);

  const existing = await pool.query(
    'SELECT id FROM users WHERE id = 1'
  );

  if (!existing.rows.length) {
    await pool.query(
      `INSERT INTO users
       (id, user_hash, password_hash)
       VALUES (1, $1, $2)
       ON CONFLICT (id) DO NOTHING`,
      [
        hashIdentifier(LOGIN_USER),
        hashPassword(LOGIN_PASSWORD)
      ]
    );
  }

  /*
   Remove apenas sessões expiradas.
   Não altera os cadastros de pacientes.
  */

  await pool.query(
    'DELETE FROM sessions WHERE expires_at <= $1',
    [Date.now()]
  );

  console.log('Banco de dados disponível.');
}

/* SEGURANÇA HTTP */

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"]
    }
  }
}));

app.use(express.json({
  limit: '150kb'
}));

app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false
});

app.use('/api/login', loginLimiter);

/* COOKIES E SESSÕES */

function parseCookies(req) {
  const result = {};

  for (const part of (
    req.headers.cookie || ''
  ).split(';')) {
    const index = part.indexOf('=');

    if (index < 1) continue;

    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();

    result[key] = value;
  }

  return result;
}

async function requireAuth(req, res, next) {
  try {
    const token = parseCookies(req)[COOKIE];

    if (!token) {
      return res.status(401).json({
        error: 'Faça login novamente'
      });
    }

    const digest = hashIdentifier(token);

    const result = await pool.query(
      `SELECT expires_at
       FROM sessions
       WHERE token_hash = $1`,
      [digest]
    );

    const session = result.rows[0];

    if (
      !session ||
      Number(session.expires_at) <= Date.now()
    ) {
      return res.status(401).json({
        error: 'Sessão expirada'
      });
    }

    req.tokenHash = digest;
    req.userId = 1;

    next();
  } catch (error) {
    next(error);
  }
}

function csrf(req, res, next) {
  const origin = req.get('origin');

  const base =
    `${req.protocol}://${req.get('host')}`;

  if (origin && origin !== base) {
    return res.status(403).json({
      error: 'Origem não autorizada'
    });
  }

  next();
}

/* LOGIN */

app.post(
  '/api/login',
  csrf,
  async (req, res, next) => {
    try {
      const { username, password } = req.body || {};

      const result = await pool.query(
        'SELECT * FROM users WHERE id = 1'
      );

      const user = result.rows[0];

      let validUsername = false;

      if (
        user &&
        typeof username === 'string' &&
        typeof password === 'string'
      ) {
        const supplied = Buffer.from(
          hashIdentifier(username),
          'hex'
        );

        const expected = Buffer.from(
          user.user_hash,
          'hex'
        );

        validUsername =
          supplied.length === expected.length &&
          crypto.timingSafeEqual(
            supplied,
            expected
          );
      }

      if (
        !user ||
        !validUsername ||
        !checkPassword(
          password || '',
          user.password_hash
        )
      ) {
        return res.status(401).json({
          error: 'Usuário ou senha inválidos'
        });
      }

      const token = crypto
        .randomBytes(32)
        .toString('hex');

      await pool.query(
        `INSERT INTO sessions
         (token_hash, expires_at)
         VALUES ($1, $2)`,
        [
          hashIdentifier(token),
          Date.now() + SESSION_DURATION
        ]
      );

      res.cookie(COOKIE, token, {
        httpOnly: true,
        sameSite: 'strict',
        secure: NODE_ENV === 'production',
        maxAge: SESSION_DURATION,
        path: '/'
      });

      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  }
);

/* SAIR */

app.post(
  '/api/logout',
  requireAuth,
  csrf,
  async (req, res, next) => {
    try {
      await pool.query(
        `DELETE FROM sessions
         WHERE token_hash = $1`,
        [req.tokenHash]
      );

      res.clearCookie(COOKIE, {
        sameSite: 'strict',
        secure: NODE_ENV === 'production',
        path: '/'
      });

      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  }
);

/* VERIFICAR SESSÃO */

app.get(
  '/api/me',
  requireAuth,
  (req, res) => {
    res.json({ ok: true });
  }
);

/* LISTAR PACIENTES */

app.get(
  '/api/patients',
  requireAuth,
  async (req, res, next) => {
    try {
      const result = await pool.query(
        `SELECT id, data
         FROM patients
         ORDER BY created_at, id`
      );

      res.json(
        result.rows.map(row => ({
          ...row.data,
          id: row.id
        }))
      );
    } catch (error) {
      next(error);
    }
  }
);

/* CADASTRAR PACIENTE */

app.post(
  '/api/patients',
  requireAuth,
  csrf,
  async (req, res, next) => {
    try {
      const input = req.body || {};

      if (
        typeof input.name !== 'string' ||
        !input.name.trim() ||
        input.name.length > 200
      ) {
        return res.status(400).json({
          error: 'Informe um nome válido'
        });
      }

      for (const key of [
        'start',
        'sinan',
        'pront'
      ]) {
        if (
          input[key] !== undefined &&
          typeof input[key] !== 'string'
        ) {
          return res.status(400).json({
            error: `Campo inválido: ${key}`
          });
        }
      }

      if (
        !validDate(input.start || '') ||
        String(input.sinan || '').length > 500 ||
        String(input.pront || '').length > 500
      ) {
        return res.status(400).json({
          error: 'Dados de cadastro inválidos'
        });
      }

      const id = crypto.randomUUID();

      const patient = {
        name: input.name.trim(),
        start: input.start || '',
        sinan: input.sinan || '',
        pront: input.pront || '',
        phase: 'Não informada',
        status: 'Ativo',
        scheme: 'Não informado',
        mode: 'Não informado',
        careSite: 'Não informado',
        expectedEnd: '',
        actualEnd: '',
        outcome: 'Não informado',
        weightHistory: [],
        bks: [],
        rx: [],
        visits: [],
        pickups: [],
        contacts: [],
        events: [],
        dayRecords: {},
        phaseHistory: [],
        bkTracking: {},
        notes: ''
      };

      const client = await pool.connect();

      try {
        await client.query('BEGIN');

        await client.query(
          `INSERT INTO patients (id, data)
           VALUES ($1, $2::jsonb)`,
          [
            id,
            JSON.stringify(patient)
          ]
        );

        await client.query(
          `INSERT INTO audit
           (patient_id, action)
           VALUES ($1, 'create')`,
          [id]
        );

        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }

      res.status(201).json({
        ...patient,
        id
      });
    } catch (error) {
      next(error);
    }
  }
);

/* CALENDÁRIO TDO AUDITADO */

app.patch(
  '/api/patients/:id/tdo',
  requireAuth,
  csrf,
  async (req, res, next) => {
    let client;

    try {
      const input = req.body;

      if (
        !isObject(input) ||
        !validCalendarDate(input.date) ||
        !hasOwn(input, 'mark') ||
        !(
          input.mark === null ||
          ALLOWED_MARKS.includes(input.mark)
        )
      ) {
        return res.status(400).json({
          error: 'Registro TDO inválido'
        });
      }

      const reason =
        input.reason === undefined
          ? ''
          : input.reason;

      if (
        typeof reason !== 'string' ||
        reason.length > 1000
      ) {
        return res.status(400).json({
          error: 'Justificativa inválida'
        });
      }

      if (
        input.expectedMark !== undefined &&
        input.expectedMark !== null &&
        !ALLOWED_MARKS.includes(
          input.expectedMark
        )
      ) {
        return res.status(400).json({
          error: 'Registro anterior inválido'
        });
      }

      client = await pool.connect();

      await client.query('BEGIN');

      const result = await client.query(
        `SELECT data
         FROM patients
         WHERE id = $1
         FOR UPDATE`,
        [req.params.id]
      );

      if (!result.rows.length) {
        await client.query('ROLLBACK');

        return res.status(404).json({
          error: 'Paciente não encontrado'
        });
      }

      const previous = result.rows[0].data;

      const records = {
        ...(previous.dayRecords || {})
      };

      const oldMark =
        records[input.date] || null;

      const newMark =
        input.mark || null;

      if (
        hasOwn(input, 'expectedMark') &&
        oldMark !== input.expectedMark
      ) {
        await client.query('ROLLBACK');

        return res.status(409).json({
          error:
            'O registro foi alterado. ' +
            'Atualize a tela antes de continuar.'
        });
      }

      if (oldMark === newMark) {
        await client.query('ROLLBACK');

        return res.json({
          ok: true,
          changed: false,
          date: input.date,
          mark: oldMark
        });
      }

      if (
        oldMark !== null &&
        !reason.trim()
      ) {
        await client.query('ROLLBACK');

        return res.status(400).json({
          error:
            'Informe a justificativa para ' +
            'alterar ou remover um registro.'
        });
      }

      if (newMark === null) {
        delete records[input.date];
      } else {
        records[input.date] = newMark;
      }

      if (
        Object.keys(records).length > 5000
      ) {
        await client.query('ROLLBACK');

        return res.status(400).json({
          error:
            'Calendário excede o limite permitido'
        });
      }

      await client.query(
        `UPDATE patients
         SET data = jsonb_set(
           data,
           '{dayRecords}',
           $1::jsonb,
           true
         ),
         updated_at = NOW()
         WHERE id = $2`,
        [
          JSON.stringify(records),
          req.params.id
        ]
      );

      await client.query(
        `INSERT INTO tdo_audit
         (
           patient_id,
           record_date,
           previous_mark,
           new_mark,
           user_id,
           reason
         )
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          req.params.id,
          input.date,
          oldMark,
          newMark,
          req.userId,
          reason.trim()
        ]
      );

      await client.query(
        `INSERT INTO audit
         (patient_id, action, detail)
         VALUES ($1, $2, $3)`,
        [
          req.params.id,
          'tdo_update',
          input.date
        ]
      );

      await client.query('COMMIT');

      res.json({
        ok: true,
        changed: true,
        date: input.date,
        previousMark: oldMark,
        mark: newMark
      });
    } catch (error) {
      if (client) {
        try {
          await client.query('ROLLBACK');
        } catch {}
      }

      next(error);
    } finally {
      if (client) {
        client.release();
      }
    }
  }
);

/* HISTÓRICO AUDITADO DO TDO */

app.get(
  '/api/patients/:id/tdo/history',
  requireAuth,
  async (req, res, next) => {
    try {
      const patientResult = await pool.query(
        `SELECT id
         FROM patients
         WHERE id = $1`,
        [req.params.id]
      );

      if (!patientResult.rows.length) {
        return res.status(404).json({
          error: 'Paciente não encontrado'
        });
      }

      const result = await pool.query(
        `SELECT
           id,
           record_date,
           previous_mark,
           new_mark,
           user_id,
           reason,
           at
         FROM tdo_audit
         WHERE patient_id = $1
         ORDER BY id DESC
         LIMIT 500`,
        [req.params.id]
      );

      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  }
);

/* ATUALIZAR PACIENTE */

app.put(
  '/api/patients/:id',
  requireAuth,
  csrf,
  async (req, res, next) => {
    let client;

    try {
      const input = req.body;

      if (!isObject(input)) {
        return res.status(400).json({
          error: 'Dados inválidos'
        });
      }

      const unknown = Object.keys(input)
        .filter(key => !FIELDS.includes(key));

      if (unknown.length) {
        return res.status(400).json({
          error:
            'Campos não permitidos: ' +
            unknown.join(', ')
        });
      }

      const patch = {};

      for (const key of FIELDS) {
        if (hasOwn(input, key)) {
          patch[key] = input[key];
        }
      }

      /*
       O calendário TDO só pode ser alterado
       pela rota específica com auditoria.
      */

      if (hasOwn(patch, 'dayRecords')) {
        return res.status(400).json({
          error:
            'Use a rota específica ' +
            'do calendário TDO.'
        });
      }

      const validationError =
        validatePatch(patch);

      if (validationError) {
        return res.status(400).json({
          error: validationError
        });
      }

      if (
        JSON.stringify(patch).length > 120000
      ) {
        return res.status(413).json({
          error:
            'Registro excede o limite permitido'
        });
      }

      client = await pool.connect();

      await client.query('BEGIN');

      const result = await client.query(
        `SELECT data
         FROM patients
         WHERE id = $1
         FOR UPDATE`,
        [req.params.id]
      );

      if (!result.rows.length) {
        await client.query('ROLLBACK');

        return res.status(404).json({
          error: 'Paciente não encontrado'
        });
      }

      const previous = result.rows[0].data;

      const updated = {
        ...previous,
        ...patch
      };

      if (
        updated.status === 'Encerrado' &&
        updated.phase !== 'Encerrado'
      ) {
        await client.query('ROLLBACK');

        return res.status(400).json({
          error:
            'Encerramento incompatível com a fase'
        });
      }

      if (
        updated.status === 'Encerrado' &&
        (
          !updated.actualEnd ||
          !validDate(updated.actualEnd)
        )
      ) {
        await client.query('ROLLBACK');

        return res.status(400).json({
          error:
            'Informe a data de encerramento'
        });
      }

      await client.query(
        `UPDATE patients
         SET data = $1::jsonb,
             updated_at = NOW()
         WHERE id = $2`,
        [
          JSON.stringify(updated),
          req.params.id
        ]
      );

      const changes = Object.keys(patch);

      await client.query(
        `INSERT INTO audit
         (patient_id, action, detail)
         VALUES ($1, $2, $3)`,
        [
          req.params.id,
          'update',
          changes.join(',')
        ]
      );

      await client.query('COMMIT');

      res.json({
        ...updated,
        id: req.params.id
      });
    } catch (error) {
      if (client) {
        try {
          await client.query('ROLLBACK');
        } catch {}
      }

      next(error);
    } finally {
      if (client) {
        client.release();
      }
    }
  }
);

/* AUDITORIA GERAL */

app.get(
  '/api/audit',
  requireAuth,
  async (req, res, next) => {
    try {
      const result = await pool.query(
        `SELECT *
         FROM audit
         ORDER BY id DESC
         LIMIT 150`
      );

      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  }
);

/* ARQUIVOS DO APLICATIVO */

app.use(
  express.static(
    path.join(__dirname, 'public'),
    {
      index: 'index.html',

      setHeaders(res) {
        res.set(
          'Cache-Control',
          'no-store'
        );
      }
    }
  )
);

/* TRATAMENTO DE ERROS */

app.use((error, req, res, next) => {
  console.error(
    'Erro interno:',
    error.message
  );

  if (res.headersSent) {
    return next(error);
  }

  res.status(500).json({
    error: 'Erro interno do servidor'
  });
});

/* INICIAR SERVIDOR */

async function main() {
  try {
    await initializeDatabase();

    app.listen(PORT, () => {
      console.log(
        `TB em Dia iniciado na porta ${PORT}`
      );
    });
  } catch (error) {
    console.error(
      'Falha ao iniciar:',
      error.message
    );

    process.exit(1);
  }
}

main();

