'use strict';

const express = require('express');

const helmet = require('helmet');

const rateLimit = require('express-rate-limit');

const { Pool } = require('pg');

const crypto = require('crypto');

const path = require('path');

const app = express();

const PORT = process.env.PORT || 3000;

const LOGIN_USER = process.env.TB_ADMIN_USER;

const LOGIN_PASSWORD = process.env.TB_ADMIN_PASSWORD;

const SESSION_SECRET = process.env.TB_SESSION_SECRET;

const DATABASE_URL = process.env.DATABASE_URL;

const NODE_ENV = process.env.NODE_ENV || 'development';

if (

  !LOGIN_USER ||

  !LOGIN_PASSWORD ||

  !SESSION_SECRET ||

  SESSION_SECRET.length < 32

) {

  console.error('Variáveis de autenticação ausentes ou inválidas.');

  process.exit(1);

}

if (LOGIN_PASSWORD.length < 16) {

  console.error('A senha de login precisa de pelo menos 16 caracteres.');

  process.exit(1);

}

if (!DATABASE_URL) {

  console.error('Configure DATABASE_URL no Render.');

  process.exit(1);

}

const pool = new Pool({

  connectionString: DATABASE_URL,

  ssl: {
  rejectUnauthorized: true,
  ca: require('fs').readFileSync('/etc/secrets/prod-ca-2021.crt', 'utf8')
},

  max: 5,

  connectionTimeoutMillis: 10000,

  idleTimeoutMillis: 30000

});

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

    crypto.scryptSync(value, salt, 64).toString('hex');

}

function checkPassword(value, stored) {

  try {

    const [salt, hex] = stored.split(':');

    if (!salt || !hex) return false;

    const a = crypto.scryptSync(value, salt, 64);

    const b = Buffer.from(hex, 'hex');

    return a.length === b.length &&

      crypto.timingSafeEqual(a, b);

  } catch {

    return false;

  }

}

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

  `);

  await pool.query(

    `INSERT INTO users (id, user_hash, password_hash)

     VALUES (1, $1, $2)

     ON CONFLICT (id) DO NOTHING`,

    [

      hashIdentifier(LOGIN_USER),

      hashPassword(LOGIN_PASSWORD)

    ]

  );

}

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

app.use(express.json({ limit: '150kb' }));

app.use('/api', (req, res, next) => {

  res.set('Cache-Control', 'no-store');

  next();

});

const limiter = rateLimit({

  windowMs: 15 * 60 * 1000,

  limit: 20,

  standardHeaders: 'draft-7',

  legacyHeaders: false

});

app.use('/api/login', limiter);

const COOKIE = 'tb_session';

function parseCookies(req) {

  return Object.fromEntries(

    (req.headers.cookie || '')

      .split(';')

      .filter(Boolean)

      .map(item => {

        const index = item.indexOf('=');

        return [

          item.slice(0, index).trim(),

          item.slice(index + 1).trim()

        ];

      })

  );

}

async function requireAuth(req, res, next) {

  try {

    const token = parseCookies(req)[COOKIE];

    if (!token) {

      return res.status(401).json({

        error: 'Sessão necessária'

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

      Number(session.expires_at) < Date.now()

    ) {

      return res.status(401).json({

        error: 'Sessão expirada'

      });

    }

    req.tokenHash = digest;

    next();

  } catch (error) {

    next(error);

  }

}

function csrf(req, res, next) {

  const origin = req.get('origin');

  const base = `${req.protocol}://${req.get('host')}`;

  if (origin && origin !== base) {

    return res.status(403).json({

      error: 'Origem não autorizada'

    });

  }

  next();

}

app.post('/api/login', csrf, async (req, res, next) => {

  try {

    const { username, password } = req.body || {};

    const result = await pool.query(

      'SELECT * FROM users WHERE id = 1'

    );

    const user = result.rows[0];

    let validUsername = false;

    if (

      user &&

      typeof username === 'string'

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

        crypto.timingSafeEqual(supplied, expected);

    }

    if (

      !user ||

      !validUsername ||

      !checkPassword(

        String(password || ''),

        user.password_hash

      )

    ) {

      return res.status(401).json({

        error: 'Usuário ou senha inválidos'

      });

    }

    const token = crypto.randomBytes(32).toString('hex');

    await pool.query(

      `INSERT INTO sessions (token_hash, expires_at)

       VALUES ($1, $2)`,

      [

        hashIdentifier(token),

        Date.now() + 8 * 3600000

      ]

    );

    res.cookie(COOKIE, token, {

      httpOnly: true,

      sameSite: 'strict',

      secure: NODE_ENV === 'production',

      maxAge: 8 * 3600000,

      path: '/'

    });

    res.json({ ok: true });

  } catch (error) {

    next(error);

  }

});

app.post(

  '/api/logout',

  requireAuth,

  csrf,

  async (req, res, next) => {

    try {

      await pool.query(

        'DELETE FROM sessions WHERE token_hash = $1',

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

app.get('/api/me', requireAuth, (req, res) => {

  res.json({ ok: true });

});

app.get(

  '/api/patients',

  requireAuth,

  async (req, res, next) => {

    try {

      const result = await pool.query(

        `SELECT id, data

         FROM patients

         ORDER BY created_at`

      );

      res.json(

        result.rows.map(row => ({

          id: row.id,

          ...row.data

        }))

      );

    } catch (error) {

      next(error);

    }

  }

);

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

          error: 'Nome inválido'

        });

      }

      const id = crypto.randomUUID();

      const patient = {

        name: input.name.trim(),

        start: input.start || '',

        sinan: input.sinan || '',

        pront: input.pront || '',

        phase: 'Não informada',

        scheme: 'Não informado',

        mode: 'Não informado',

        weightHistory: [],

        bks: [],

        rx: [],

        visits: [],

        pickups: [],

        contacts: [],

        events: [],

        dayRecords: {},

        phaseHistory: [],

        notes: ''

      };

      const client = await pool.connect();

      try {

        await client.query('BEGIN');

        await client.query(

          `INSERT INTO patients (id, data)

           VALUES ($1, $2::jsonb)`,

          [id, JSON.stringify(patient)]

        );

        await client.query(

          `INSERT INTO audit (patient_id, action)

           VALUES ($1, $2)`,

          [id, 'create']

        );

        await client.query('COMMIT');

      } catch (error) {

        await client.query('ROLLBACK');

        throw error;

      } finally {

        client.release();

      }

      res.status(201).json({

        id,

        ...patient

      });

    } catch (error) {

      next(error);

    }

  }

);

app.put(

  '/api/patients/:id',

  requireAuth,

  csrf,

  async (req, res, next) => {

    const client = await pool.connect();

    try {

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

          error: 'Não encontrado'

        });

      }

      const previous = result.rows[0].data;

      const input = req.body || {};

      const allowed = [

        'name',

        'start',

        'sinan',

        'pront',

        'phase',

        'scheme',

        'mode',

        'weightHistory',

        'bks',

        'rx',

        'visits',

        'pickups',

        'contacts',

        'events',

        'dayRecords',

        'phaseHistory',

        'notes'

      ];

      const patch = {};

      for (const key of allowed) {

        if (

          Object.prototype.hasOwnProperty.call(

            input,

            key

          )

        ) {

          patch[key] = input[key];

        }

      }

      if (

        patch.name !== undefined &&

        (

          typeof patch.name !== 'string' ||

          !patch.name.trim() ||

          patch.name.length > 200

        )

      ) {

        await client.query('ROLLBACK');

        return res.status(400).json({

          error: 'Nome inválido'

        });

      }

      if (JSON.stringify(patch).length > 120000) {

        await client.query('ROLLBACK');

        return res.status(413).json({

          error: 'Registro excede limite'

        });

      }

      const updated = {

        ...previous,

        ...patch

      };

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

      await client.query(

        `INSERT INTO audit

         (patient_id, action, detail)

         VALUES ($1, $2, $3)`,

        [

          req.params.id,

          'update',

          Object.keys(patch).join(',')

        ]

      );

      await client.query('COMMIT');

      res.json({

        id: req.params.id,

        ...updated

      });

    } catch (error) {

      try {

        await client.query('ROLLBACK');

      } catch {}

      next(error);

    } finally {

      client.release();

    }

  }

);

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

app.use(

  express.static(

    path.join(__dirname, 'public'),

    {

      index: 'index.html',

      setHeaders(res) {

        res.set('Cache-Control', 'no-store');

      }

    }

  )

);

app.use((error, req, res, next) => {

  console.error('Erro interno:', error.message);

  if (res.headersSent) {

    return next(error);

  }

  res.status(500).json({

    error: 'Erro interno do servidor'

  });

});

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

      'Falha ao iniciar o banco de dados:',

      error.message

    );

    process.exit(1);

  }

}

main();
