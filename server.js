'use strict';

/*
 TB EM DIA
 Servidor Node.js + Express

 - Produção: PostgreSQL quando DATABASE_URL e o certificado CA existem.
 - Local/demo: SQLite em arquivo privado quando não há PostgreSQL
   utilizável. Nenhum dado de paciente é enviado para fora do servidor.

 Protótipo para testes com dados fictícios. O uso com dados reais depende
 de autorização institucional, segurança e adequação à LGPD.
*/

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { PostgresStore, SqliteStore } = require('./store');

const COOKIE = 'tb_session';
const SESSION_DURATION = 8 * 60 * 60 * 1000;
const DEFAULT_CA_PATH = '/etc/secrets/prod-ca-2021.crt';
const DEMO_USER = 'demo';
const DEMO_PASSWORD = 'demo-tb-em-dia-2026';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function parseEnvValue(raw) {
  const value = raw.trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    const unquoted = value.slice(1, -1);
    return value.startsWith('"')
      ? unquoted
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, '\r')
          .replace(/\\"/g, '"')
          .replace(/\\\\/g, '\\')
      : unquoted;
  }
  return value.replace(/\s+#.*$/, '').trim();
}

function loadEnvFile(file = path.join(__dirname, '.env'), env = process.env) {
  if (!fs.existsSync(file)) return false;

  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const match = trimmed.match(
      /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/
    );
    if (!match) continue;

    const [, key, rawValue] = match;
    // Variables already supplied by the host always win over .env.
    if (env[key] === undefined) env[key] = parseEnvValue(rawValue);
  }
  return true;
}

function isLoopback(host) {
  return ['127.0.0.1', 'localhost', '::1'].includes(host);
}

function truthy(value) {
  return ['1', 'true', 'yes', 'sim'].includes(
    String(value || '').trim().toLowerCase()
  );
}

function resolveConfig(options = {}) {
  const env = options.env || process.env;
  const demo = Boolean(options.demo || truthy(env.TB_DEMO));

  // A demonstração é isolada: não lê credenciais nem banco do .env local.
  if (options.loadEnv !== false && !options.env && !demo) {
    loadEnvFile(options.envFile, env);
  }
  const nodeEnv = env.NODE_ENV || 'development';
  const production = nodeEnv === 'production';
  const host = options.host || env.HOST ||
    (production && !demo ? '0.0.0.0' : '127.0.0.1');
  const port = Number(options.port ?? env.PORT ?? 3000);

  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('PORT inválida.');
  }

  let loginUser = env.TB_ADMIN_USER;
  let loginPassword = env.TB_ADMIN_PASSWORD;
  let usingDemoCredentials = false;

  if (demo && !options.env) {
    loginUser = DEMO_USER;
    loginPassword = DEMO_PASSWORD;
    usingDemoCredentials = true;
  } else if (!loginUser || !loginPassword) {
    if (production && !demo) {
      throw new Error(
        'Defina TB_ADMIN_USER e TB_ADMIN_PASSWORD em produção.'
      );
    }
    if (!isLoopback(host)) {
      throw new Error(
        'Credenciais de demonstração só podem ser usadas em localhost.'
      );
    }
    loginUser = DEMO_USER;
    loginPassword = DEMO_PASSWORD;
    usingDemoCredentials = true;
  }

  if (!usingDemoCredentials && loginPassword.length < 16) {
    throw new Error('A senha precisa de pelo menos 16 caracteres.');
  }

  let sessionSecret = env.TB_SESSION_SECRET;
  if (!sessionSecret || sessionSecret.length < 32) {
    if (production && !demo) {
      throw new Error(
        'Defina TB_SESSION_SECRET com pelo menos 32 caracteres em produção.'
      );
    }
    sessionSecret = crypto.randomBytes(48).toString('hex');
  }

  const databaseUrl = demo ? '' : env.DATABASE_URL;
  const caPath = env.DATABASE_CA_PATH || DEFAULT_CA_PATH;
  const sslDisable = String(env.DATABASE_SSL || '').toLowerCase() === 'disable';
  const requirePostgres = truthy(env.TB_REQUIRE_POSTGRES);
  let storageMode = 'local-sqlite';
  let storageWarning = '';

  if (databaseUrl && (sslDisable || fs.existsSync(caPath))) {
    storageMode = 'postgres';
  } else if (databaseUrl) {
    storageWarning =
      'DATABASE_URL existe, mas o certificado CA não foi encontrado; ' +
      'usando SQLite local. Defina DATABASE_CA_PATH para usar PostgreSQL.';
    if (requirePostgres) {
      throw new Error(
        'Certificado CA do PostgreSQL não encontrado em ' + caPath + '.'
      );
    }
  } else if (requirePostgres) {
    throw new Error('DATABASE_URL não configurada.');
  }

  const defaultDbName = demo
    ? 'tb-em-dia-demo.sqlite'
    : 'tb-em-dia.sqlite';
  const localDbPath = options.localDbPath || env.TB_LOCAL_DB_PATH ||
    path.join(__dirname, 'data', defaultDbName);

  const secureCookies = env.TB_COOKIE_SECURE === undefined
    ? production && !isLoopback(host)
    : truthy(env.TB_COOKIE_SECURE);

  return {
    demo,
    nodeEnv,
    production,
    host,
    port,
    loginUser,
    loginPassword,
    usingDemoCredentials,
    sessionSecret,
    databaseUrl,
    caPath,
    sslDisable,
    storageMode,
    storageWarning,
    localDbPath,
    secureCookies,
    trustProxy: truthy(env.TB_TRUST_PROXY) || production
  };
}

function createStore(config) {
  if (config.storageMode === 'postgres') {
    return new PostgresStore({
      databaseUrl: config.databaseUrl,
      caPath: config.caPath,
      sslDisable: config.sslDisable
    });
  }
  return new SqliteStore(config.localDbPath);
}

function hashIdentifier(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function hashPassword(
  value,
  salt = crypto.randomBytes(16).toString('hex')
) {
  return salt + ':' +
    crypto.scryptSync(value, salt, 64).toString('hex');
}

function checkPassword(value, stored) {
  try {
    const [salt, hex] = String(stored || '').split(':');
    if (!salt || !hex) return false;
    const supplied = crypto.scryptSync(String(value || ''), salt, 64);
    const expected = Buffer.from(hex, 'hex');
    return supplied.length === expected.length &&
      crypto.timingSafeEqual(supplied, expected);
  } catch {
    return false;
  }
}

function todayInSaoPaulo() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function demoPatient() {
  const today = todayInSaoPaulo();
  return {
    name: 'Paciente de demonstração',
    start: today,
    sinan: 'DEMO-0001',
    pront: 'DEMO',
    phase: 'Intensiva',
    status: 'Ativo',
    scheme: 'Esquema básico',
    mode: 'TDO',
    careSite: 'UBS (demonstração)',
    expectedEnd: '',
    actualEnd: '',
    outcome: 'Não informado',
    weightHistory: [],
    bks: [],
    rx: [],
    visits: [],
    pickups: [],
    contacts: [],
    events: [{
      date: today,
      type: 'Demonstração',
      detail: 'Registro fictício criado apenas para testar o aplicativo.'
    }],
    dayRecords: { [today]: 'tdo' },
    phaseHistory: [],
    bkTracking: {},
    notes: 'Dados fictícios. Não usar para atendimento real.'
  };
}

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

function createApp({ config, store }) {
  const app = express();
  const dummyPasswordHash = hashPassword(
    crypto.randomBytes(24).toString('hex')
  );

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy ? 1 : false);
  app.locals.config = config;
  app.locals.store = store;

  app.use(helmet({
    hsts: config.secureCookies,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        workerSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: config.secureCookies ? [] : null
      }
    }
  }));

  app.use(express.json({ limit: '150kb' }));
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

  function sessionDigest(token) {
    return crypto
      .createHmac('sha256', config.sessionSecret)
      .update(String(token))
      .digest('hex');
  }

  function parseCookies(req) {
    const result = {};
    for (const part of (req.headers.cookie || '').split(';')) {
      const index = part.indexOf('=');
      if (index < 1) continue;
      const key = part.slice(0, index).trim();
      const rawValue = part.slice(index + 1).trim();
      try {
        result[key] = decodeURIComponent(rawValue);
      } catch {
        result[key] = rawValue;
      }
    }
    return result;
  }

  async function requireAuth(req, res, next) {
    try {
      const token = parseCookies(req)[COOKIE];
      if (!token) {
        return res.status(401).json({ error: 'Faça login novamente' });
      }

      const digest = sessionDigest(token);
      const session = await store.getSession(digest);
      if (!session || Number(session.expires_at) <= Date.now()) {
        if (session) await store.deleteSession(digest);
        return res.status(401).json({ error: 'Sessão expirada' });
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
    const base = `${req.protocol}://${req.get('host')}`;
    const fetchSite = req.get('sec-fetch-site');

    if (
      (origin && origin !== base) ||
      fetchSite === 'cross-site'
    ) {
      return res.status(403).json({ error: 'Origem não autorizada' });
    }
    next();
  }

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, storage: store.mode, demo: config.demo });
  });

  app.post('/api/login', loginLimiter, csrf, async (req, res, next) => {
    try {
      const { username, password } = req.body || {};
      const user = await store.getUser();
      let validUsername = false;

      if (
        user &&
        typeof username === 'string' &&
        typeof password === 'string'
      ) {
        const supplied = Buffer.from(hashIdentifier(username), 'hex');
        const expected = Buffer.from(user.user_hash, 'hex');
        validUsername =
          supplied.length === expected.length &&
          crypto.timingSafeEqual(supplied, expected);
      }

      const validPassword = checkPassword(
        typeof password === 'string' ? password : '',
        user?.password_hash || dummyPasswordHash
      );

      if (!user || !validUsername || !validPassword) {
        return res.status(401).json({
          error: 'Usuário ou senha inválidos'
        });
      }

      const token = crypto.randomBytes(32).toString('hex');
      await store.createSession(
        sessionDigest(token),
        Date.now() + SESSION_DURATION
      );

      res.cookie(COOKIE, token, {
        httpOnly: true,
        sameSite: 'strict',
        secure: config.secureCookies,
        maxAge: SESSION_DURATION,
        path: '/'
      });
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/logout', requireAuth, csrf, async (req, res, next) => {
    try {
      await store.deleteSession(req.tokenHash);
      res.clearCookie(COOKIE, {
        httpOnly: true,
        sameSite: 'strict',
        secure: config.secureCookies,
        path: '/'
      });
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/me', requireAuth, (req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/patients', requireAuth, async (req, res, next) => {
    try {
      res.json(await store.listPatients());
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/patients', requireAuth, csrf, async (req, res, next) => {
    try {
      const input = isObject(req.body) ? req.body : {};

      if (
        typeof input.name !== 'string' ||
        !input.name.trim() ||
        input.name.length > 200
      ) {
        return res.status(400).json({ error: 'Informe um nome válido' });
      }

      for (const key of ['start', 'sinan', 'pront']) {
        if (input[key] !== undefined && typeof input[key] !== 'string') {
          return res.status(400).json({ error: `Campo inválido: ${key}` });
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
        sinan: (input.sinan || '').trim(),
        pront: (input.pront || '').trim(),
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

      await store.createPatient(id, patient);
      res.status(201).json({ ...patient, id });
    } catch (error) {
      next(error);
    }
  });

  app.patch(
    '/api/patients/:id/tdo',
    requireAuth,
    csrf,
    async (req, res, next) => {
      try {
        const input = req.body;
        if (
          !isObject(input) ||
          !validCalendarDate(input.date) ||
          !hasOwn(input, 'mark') ||
          !(input.mark === null || ALLOWED_MARKS.includes(input.mark))
        ) {
          return res.status(400).json({ error: 'Registro TDO inválido' });
        }

        if (input.date > todayInSaoPaulo()) {
          return res.status(400).json({
            error: 'Não é permitido registrar TDO em data futura.'
          });
        }

        const reason = input.reason === undefined ? '' : input.reason;
        if (typeof reason !== 'string' || reason.length > 1000) {
          return res.status(400).json({ error: 'Justificativa inválida' });
        }

        if (
          input.expectedMark !== undefined &&
          input.expectedMark !== null &&
          !ALLOWED_MARKS.includes(input.expectedMark)
        ) {
          return res.status(400).json({
            error: 'Registro anterior inválido'
          });
        }

        const outcome = await store.updatePatient(
          req.params.id,
          previous => {
            const records = { ...(previous.dayRecords || {}) };
            const oldMark = records[input.date] || null;
            const newMark = input.mark || null;

            if (
              hasOwn(input, 'expectedMark') &&
              oldMark !== input.expectedMark
            ) {
              throw new HttpError(
                409,
                'O registro foi alterado. Atualize a tela antes de continuar.'
              );
            }

            if (oldMark === newMark) {
              return {
                changed: false,
                result: {
                  ok: true,
                  changed: false,
                  date: input.date,
                  mark: oldMark
                }
              };
            }

            if (oldMark !== null && !reason.trim()) {
              throw new HttpError(
                400,
                'Informe a justificativa para alterar ou remover um registro.'
              );
            }

            if (newMark === null) delete records[input.date];
            else records[input.date] = newMark;

            if (Object.keys(records).length > 5000) {
              throw new HttpError(
                400,
                'Calendário excede o limite permitido'
              );
            }

            return {
              changed: true,
              patient: { ...previous, dayRecords: records },
              tdoAudit: {
                date: input.date,
                previousMark: oldMark,
                newMark,
                userId: req.userId,
                reason: reason.trim()
              },
              audit: { action: 'tdo_update', detail: input.date },
              result: {
                ok: true,
                changed: true,
                date: input.date,
                previousMark: oldMark,
                mark: newMark
              }
            };
          }
        );

        if (!outcome) {
          return res.status(404).json({
            error: 'Paciente não encontrado'
          });
        }
        res.json(outcome.result);
      } catch (error) {
        next(error);
      }
    }
  );

  app.get(
    '/api/patients/:id/tdo/history',
    requireAuth,
    async (req, res, next) => {
      try {
        if (!(await store.patientExists(req.params.id))) {
          return res.status(404).json({
            error: 'Paciente não encontrado'
          });
        }
        res.json(await store.listTdoHistory(req.params.id));
      } catch (error) {
        next(error);
      }
    }
  );

  app.put('/api/patients/:id', requireAuth, csrf, async (req, res, next) => {
    try {
      const input = req.body;
      if (!isObject(input)) {
        return res.status(400).json({ error: 'Dados inválidos' });
      }

      const unknown = Object.keys(input)
        .filter(key => !FIELDS.includes(key));
      if (unknown.length) {
        return res.status(400).json({
          error: 'Campos não permitidos: ' + unknown.join(', ')
        });
      }

      const patch = {};
      for (const key of FIELDS) {
        if (hasOwn(input, key)) patch[key] = input[key];
      }

      if (!Object.keys(patch).length) {
        return res.status(400).json({ error: 'Nenhuma alteração informada' });
      }

      if (hasOwn(patch, 'dayRecords')) {
        return res.status(400).json({
          error: 'Use a rota específica do calendário TDO.'
        });
      }

      const validationError = validatePatch(patch);
      if (validationError) {
        return res.status(400).json({ error: validationError });
      }

      if (JSON.stringify(patch).length > 120000) {
        return res.status(413).json({
          error: 'Registro excede o limite permitido'
        });
      }

      const outcome = await store.updatePatient(
        req.params.id,
        previous => {
          const updated = { ...previous, ...patch };

          if (
            updated.status === 'Encerrado' &&
            updated.phase !== 'Encerrado'
          ) {
            throw new HttpError(
              400,
              'Encerramento incompatível com a fase'
            );
          }

          if (
            updated.status === 'Encerrado' &&
            (!updated.actualEnd || !validDate(updated.actualEnd))
          ) {
            throw new HttpError(
              400,
              'Informe a data de encerramento'
            );
          }

          return {
            changed: true,
            patient: updated,
            audit: {
              action: 'update',
              detail: Object.keys(patch).join(',')
            },
            result: { ...updated, id: req.params.id }
          };
        }
      );

      if (!outcome) {
        return res.status(404).json({
          error: 'Paciente não encontrado'
        });
      }
      res.json(outcome.result);
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/audit', requireAuth, async (req, res, next) => {
    try {
      res.json(await store.listAudit());
    } catch (error) {
      next(error);
    }
  });

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Rota não encontrada' });
  });

  app.use(express.static(path.join(__dirname, 'public'), {
    index: 'index.html',
    dotfiles: 'deny',
    setHeaders(res) {
      res.set('Cache-Control', 'no-store');
    }
  }));

  app.use((req, res) => {
    res.status(404).json({ error: 'Página não encontrada' });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    if (error instanceof SyntaxError && error.status === 400) {
      return res.status(400).json({ error: 'JSON inválido' });
    }
    if (error.type === 'entity.too.large') {
      return res.status(413).json({
        error: 'Registro excede o limite permitido'
      });
    }
    if (error instanceof HttpError) {
      return res.status(error.status).json({ error: error.message });
    }

    console.error('Erro interno:', error.message);
    res.status(500).json({ error: 'Erro interno do servidor' });
  });

  return app;
}

async function initializeStore(config, store) {
  await store.init({
    userHash: hashIdentifier(config.loginUser),
    passwordHash: hashPassword(config.loginPassword)
  });

  if (config.demo) {
    await store.seedDemoPatient(
      'paciente-demonstracao',
      demoPatient()
    );
  }
}

async function startServer(options = {}) {
  const config = options.config || resolveConfig(options);
  const store = options.store || createStore(config);
  const app = createApp({ config, store });

  try {
    await initializeStore(config, store);
  } catch (error) {
    await store.close().catch(() => {});
    throw error;
  }

  const server = await new Promise((resolve, reject) => {
    const instance = app.listen(config.port, config.host, () => {
      resolve(instance);
    });
    instance.once('error', reject);
  });

  const address = server.address();
  const urlHost = config.host === '0.0.0.0' ? '127.0.0.1' : config.host;
  const url = `http://${urlHost}:${address.port}`;

  if (!options.quiet) {
    if (config.storageWarning) console.warn(config.storageWarning);
    console.log(
      `TB em Dia iniciado em ${url} (${store.mode}` +
      `${config.demo ? ', demonstração' : ''})`
    );
    if (config.usingDemoCredentials) {
      console.log(
        `Login local de demonstração: ${DEMO_USER} / ${DEMO_PASSWORD}`
      );
    }
  }

  return { app, config, server, store, url };
}

if (require.main === module) {
  startServer({ demo: process.argv.includes('--demo') })
    .then(({ server, store }) => {
      const shutdown = () => {
        server.close(async () => {
          await store.close().catch(() => {});
          process.exit(0);
        });
      };
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
    })
    .catch(error => {
      console.error('Falha ao iniciar:', error.message);
      process.exit(1);
    });
}

module.exports = {
  createApp,
  createStore,
  demoPatient,
  initializeStore,
  loadEnvFile,
  resolveConfig,
  startServer
};
