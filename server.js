'use strict';
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const Database = require('better-sqlite3');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const app = express();
const PORT=process.env.PORT||3000;
const LOGIN_USER=process.env.TB_ADMIN_USER;
const LOGIN_PASSWORD=process.env.TB_ADMIN_PASSWORD;
const SESSION_SECRET=process.env.TB_SESSION_SECRET;
const NODE_ENV=process.env.NODE_ENV||'development';
if (!LOGIN_USER||!LOGIN_PASSWORD||!SESSION_SECRET||SESSION_SECRET.length<32) {console.error('Configure TB_ADMIN_USER, TB_ADMIN_PASSWORD e TB_SESSION_SECRET (32+ caracteres).');process.exit(1);}
if (LOGIN_PASSWORD.length<16){console.error('A senha precisa de pelo menos 16 caracteres.');process.exit(1);}
const DATA_DIR=process.env.TB_DATA_DIR||path.join(__dirname,'data');
fs.mkdirSync(DATA_DIR,{recursive:true,mode:0o700});
const db=new Database(path.join(DATA_DIR,'tb.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, user_hash TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS patients (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id TEXT, action TEXT NOT NULL, detail TEXT, at TEXT DEFAULT CURRENT_TIMESTAMP);`);
function hashIdentifier(v){return crypto.createHash('sha256').update(String(v)).digest('hex')}
function hashPassword(v,salt=crypto.randomBytes(16).toString('hex')){return salt+':'+crypto.scryptSync(v,salt,64).toString('hex')}
function checkPassword(v,h){const [salt,hex]=h.split(':');if(!salt||!hex)return false;const a=crypto.scryptSync(v,salt,64),b=Buffer.from(hex,'hex');return a.length===b.length&&crypto.timingSafeEqual(a,b)}
if(!db.prepare('SELECT id FROM users WHERE id=1').get()){db.prepare('INSERT INTO users (id,user_hash,password_hash) VALUES (1,?,?)').run(hashIdentifier(LOGIN_USER),hashPassword(LOGIN_PASSWORD));}
app.disable('x-powered-by');app.set('trust proxy',1);
app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'"],imgSrc:["'self'",'data:'],connectSrc:["'self'"],objectSrc:["'none'"],frameAncestors:["'none'"]}}}));
app.use(express.json({limit:'150kb'}));
app.use('/api', (_req,res,next)=>{res.set('Cache-Control','no-store');next();});
const limiter=rateLimit({windowMs:15*60*1000,limit:20,standardHeaders:'draft-7',legacyHeaders:false});
app.use('/api/login',limiter);
const COOKIE='tb_session';
function parseCookies(req){return Object.fromEntries((req.headers.cookie||'').split(';').filter(Boolean).map(s=>{const i=s.indexOf('=');return [s.slice(0,i).trim(),s.slice(i+1).trim()]}))}
function requireAuth(req,res,next){const tok=parseCookies(req)[COOKIE];if(!tok)return res.status(401).json({error:'Sessão necessária'});const dig=crypto.createHash('sha256').update(tok).digest('hex');const s=db.prepare('SELECT expires_at FROM sessions WHERE token_hash=?').get(dig);if(!s||s.expires_at<Date.now())return res.status(401).json({error:'Sessão expirada'});req.tokenHash=dig;next();}
function csrf(req,res,next){const origin=req.get('origin');const base=`${req.protocol}://${req.get('host')}`;if(origin&&origin!==base)return res.status(403).json({error:'Origem não autorizada'});next()}
app.post('/api/login',csrf,(req,res)=>{const {username,password}=req.body||{};const u=db.prepare('SELECT * FROM users WHERE id=1').get();if(!u||typeof username!=='string'||!crypto.timingSafeEqual(Buffer.from(hashIdentifier(username),'hex'),Buffer.from(u.user_hash,'hex'))||!checkPassword(String(password||''),u.password_hash))return res.status(401).json({error:'Usuário ou senha inválidos'});const token=crypto.randomBytes(32).toString('hex');db.prepare('INSERT INTO sessions(token_hash,expires_at) VALUES(?,?)').run(hashIdentifier(token),Date.now()+8*3600000);res.cookie(COOKIE,token,{httpOnly:true,sameSite:'strict',secure:NODE_ENV==='production',maxAge:8*3600000,path:'/'});res.json({ok:true});});
app.post('/api/logout',requireAuth,csrf,(req,res)=>{db.prepare('DELETE FROM sessions WHERE token_hash=?').run(req.tokenHash);res.clearCookie(COOKIE,{sameSite:'strict',secure:NODE_ENV==='production',path:'/'});res.json({ok:true})});
app.get('/api/me',requireAuth,(req,res)=>res.json({ok:true}));
app.get('/api/patients',requireAuth,(req,res)=>{res.set('Cache-Control','no-store');res.json(db.prepare('SELECT id,data FROM patients ORDER BY created_at').all().map(r=>({id:r.id,...JSON.parse(r.data)})))});
app.post('/api/patients',requireAuth,csrf,(req,res)=>{const x=req.body||{};if(typeof x.name!=='string'||!x.name.trim()||x.name.length>200)return res.status(400).json({error:'Nome inválido'});const id=crypto.randomUUID();const obj={name:x.name.trim(),start:x.start||'',sinan:x.sinan||'',pront:x.pront||'',phase:'Não informada',scheme:'Não informado',mode:'Não informado',weightHistory:[],bks:[],rx:[],visits:[],pickups:[],contacts:[],events:[],dayRecords:{},phaseHistory:[],notes:''};db.prepare('INSERT INTO patients(id,data) VALUES(?,?)').run(id,JSON.stringify(obj));db.prepare('INSERT INTO audit(patient_id,action) VALUES(?,?)').run(id,'create');res.status(201).json({id,...obj})});
app.put('/api/patients/:id',requireAuth,csrf,(req,res)=>{const r=db.prepare('SELECT data FROM patients WHERE id=?').get(req.params.id);if(!r)return res.status(404).json({error:'Não encontrado'});const old=JSON.parse(r.data),x=req.body||{};const allowed=['name','start','sinan','pront','phase','scheme','mode','weightHistory','bks','rx','visits','pickups','contacts','events','dayRecords','phaseHistory','notes'];const patch={};for(const k of allowed)if(Object.prototype.hasOwnProperty.call(x,k))patch[k]=x[k];if(patch.name!==undefined&&(!String(patch.name).trim()||String(patch.name).length>200))return res.status(400).json({error:'Nome inválido'});if(JSON.stringify(patch).length>120000)return res.status(413).json({error:'Registro excede limite'});const next={...old,...patch};db.prepare('UPDATE patients SET data=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(JSON.stringify(next),req.params.id);db.prepare('INSERT INTO audit(patient_id,action,detail) VALUES(?,?,?)').run(req.params.id,'update',Object.keys(patch).join(','));res.json({id:req.params.id,...next})});
app.get('/api/audit',requireAuth,(req,res)=>res.json(db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 150').all()));
app.use(express.static(path.join(__dirname,'public'),{index:'index.html',setHeaders(res){res.set('Cache-Control','no-store')}}));
app.listen(PORT,()=>console.log(`TB em Dia em http://localhost:${PORT}`));
