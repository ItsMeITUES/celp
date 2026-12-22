import { createServer } from 'node:http'
import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const { Pool } = pg
const here = dirname(fileURLToPath(import.meta.url))
const staticRoot = resolve(here,'../dist')
const port = Number(process.env.PORT || process.env.API_PORT || 3001)
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required. Copy .env.example to .env and set your PostgreSQL connection string.')
  process.exit(1)
}
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000 })
const hashToken = value => createHash('sha256').update(value).digest('hex')
const scrypt = promisify(scryptCallback)
const slugify = value => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 34)

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}
async function readBody(req) {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > 20_000) throw Object.assign(new Error('Request body too large'), { status: 413 })
  }
  try { return JSON.parse(body || '{}') }
  catch { throw Object.assign(new Error('Request body must be valid JSON'), { status: 400 }) }
}
function requireToken(req) {
  const token = req.headers.authorization?.match(/^Bearer ([\w-]+)$/)?.[1]
  if (!token) throw Object.assign(new Error('Join the contest first'), { status: 401 })
  return token
}
async function getParticipant(req, contestId) {
  const user = await getUser(req)
  const result = await pool.query('SELECT id, display_name, joined_at FROM participants WHERE user_id = $1 AND contest_id = $2', [user.id, contestId])
  if (!result.rowCount) throw Object.assign(new Error('Join this contest first.'), { status: 404 })
  return result.rows[0]
}
async function getUser(req) {
  const token = requireToken(req)
  const result = await pool.query(`SELECT u.id,u.email,u.display_name,u.is_host FROM auth_sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.expires_at>now()`,[hashToken(token)])
  if (!result.rowCount) throw Object.assign(new Error('Please sign in again.'), { status: 401 })
  return result.rows[0]
}
async function issueSession(user) {
  const token=randomBytes(32).toString('base64url')
  const expiresAt=new Date(Date.now()+30*24*60*60*1000)
  await pool.query('INSERT INTO auth_sessions (id,user_id,token_hash,expires_at) VALUES ($1,$2,$3,$4)',[randomUUID(),user.id,hashToken(token),expiresAt])
  return {token,user:{id:user.id,email:user.email,displayName:user.display_name,isHost:Boolean(user.is_host)}}
}
async function getContest(contestId) {
  const result = await pool.query('SELECT id,title,duration_seconds,timing_mode,starts_at,join_password_hash FROM contests WHERE id = $1', [contestId])
  if (!result.rowCount) throw Object.assign(new Error('Contest not found'), { status: 404 })
  return result.rows[0]
}
function contestStatus(contest, now = Date.now()) {
  if (contest.timing_mode === 'per_user') return 'registration'
  const start = new Date(contest.starts_at).getTime()
  if (now < start) return 'upcoming'
  return now < start + contest.duration_seconds * 1000 ? 'live' : 'ended'
}
function publicContest(contest, participantCount, questionCount, now = Date.now()) {
  const status = contestStatus(contest, now)
  const startsAt = contest.starts_at ? new Date(contest.starts_at).toISOString() : null
  return { id: contest.id, title: contest.title, durationSeconds: contest.duration_seconds, timingMode: contest.timing_mode, startsAt, status, participantCount, questionCount, requiresPassword:Boolean(contest.join_password_hash), secondsUntilStart: status === 'upcoming' ? Math.max(0, Math.ceil((new Date(startsAt).getTime() - now) / 1000)) : 0 }
}

const server = createServer(async (req, res) => {
  try {
    const origin = req.headers.origin
    const allowedOrigins = new Set([process.env.WEB_ORIGIN, 'http://localhost:5173', 'http://127.0.0.1:5173'].filter(Boolean))
    if (origin && allowedOrigins.has(origin)) res.setHeader('access-control-allow-origin', origin)
    res.setHeader('vary', 'Origin')
    res.setHeader('access-control-allow-headers', 'authorization, content-type')
    res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS')
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    const route = url.pathname.match(/^\/api\/contests(?:\/([a-z0-9-]+))?(?:\/(join|session|submissions|standings))?$/)
    if(req.method==='POST'&&url.pathname==='/api/auth/register'){
      const body=await readBody(req),email=typeof body.email==='string'?body.email.trim().toLowerCase():''
      const displayName=typeof body.displayName==='string'?body.displayName.trim().replace(/\s+/g,' '):''
      const password=typeof body.password==='string'?body.password:''
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return json(res,400,{error:'Enter a valid email address.'})
      if(displayName.length<2||displayName.length>24)return json(res,400,{error:'Display name must be 2 to 24 characters.'})
      if(password.length<8||password.length>72)return json(res,400,{error:'Password must be 8 to 72 characters.'})
      const salt=randomBytes(16).toString('hex'),derived=await scrypt(password,salt,64)
      try{
        const result=await pool.query('INSERT INTO users (id,email,display_name,password_hash) VALUES ($1,$2,$3,$4) RETURNING id,email,display_name,is_host',[randomUUID(),email,displayName,`${salt}:${Buffer.from(derived).toString('hex')}`])
        return json(res,201,await issueSession(result.rows[0]))
      }catch(error){if(error.code==='23505')return json(res,409,{error:'An account already exists for that email.'});throw error}
    }
    if(req.method==='POST'&&url.pathname==='/api/auth/login'){
      const body=await readBody(req),email=typeof body.email==='string'?body.email.trim().toLowerCase():''
      const result=await pool.query('SELECT id,email,display_name,password_hash,is_host FROM users WHERE lower(email)=lower($1)',[email])
      const user=result.rows[0]
      if(!user)return json(res,401,{error:'Email or password is incorrect.'})
      const [salt,stored]=user.password_hash.split(':')
      const derived=Buffer.from(await scrypt(typeof body.password==='string'?body.password:'',salt,64))
      const expected=Buffer.from(stored,'hex')
      if(derived.length!==expected.length||!timingSafeEqual(derived,expected))return json(res,401,{error:'Email or password is incorrect.'})
      return json(res,200,await issueSession(user))
    }
    if(req.method==='GET'&&url.pathname==='/api/auth/me'){
      const user=await getUser(req)
      return json(res,200,{user:{id:user.id,email:user.email,displayName:user.display_name,isHost:Boolean(user.is_host)}})
    }
    if(req.method==='POST'&&url.pathname==='/api/auth/claim-host'){
      const user=await getUser(req),body=await readBody(req)
      if(!process.env.CONTEST_HOST_CODE||body.hostCode!==process.env.CONTEST_HOST_CODE)return json(res,403,{error:'Host activation code is not valid.'})
      await pool.query('UPDATE users SET is_host=true WHERE id=$1',[user.id])
      return json(res,200,{user:{id:user.id,email:user.email,displayName:user.display_name,isHost:true}})
    }
    if(req.method==='POST'&&url.pathname==='/api/auth/logout'){
      await pool.query('DELETE FROM auth_sessions WHERE token_hash=$1',[hashToken(requireToken(req))])
      return json(res,200,{ok:true})
    }
    if (req.method === 'GET' && url.pathname === '/api/health') {
      await pool.query('SELECT 1')
      return json(res, 200, { ok: true, database: 'connected' })
    }
    if (req.method === 'GET' && url.pathname === '/api/contests') {
      const result = await pool.query(`SELECT c.*, count(DISTINCT p.id)::int AS participant_count,
          count(DISTINCT q.id)::int AS question_count FROM contests c
        LEFT JOIN participants p ON p.contest_id=c.id LEFT JOIN contest_questions q ON q.contest_id=c.id
        GROUP BY c.id ORDER BY c.starts_at NULLS LAST, c.created_at DESC`)
      return json(res, 200, { contests: result.rows.map(row => publicContest(row, row.participant_count, row.question_count)) })
    }
    if (req.method === 'POST' && url.pathname === '/api/contests') {
      const user = await getUser(req)
      if (!user.is_host) return json(res, 403, { error: 'Host permission is required to create contests.' })
      const body = await readBody(req)
      const title = typeof body.title === 'string' ? body.title.trim() : ''
      const timingMode = body.timingMode
      const durationSeconds = Number(body.durationMinutes) * 60
      if (title.length < 4 || title.length > 60) return json(res, 400, { error: 'Contest title must be 4 to 60 characters.' })
      if (!['per_user','scheduled'].includes(timingMode)) return json(res, 400, { error: 'Choose a supported timing mode.' })
      if (!Number.isInteger(durationSeconds) || durationSeconds < 300 || durationSeconds > 21_600) return json(res, 400, { error: 'Duration must be from 5 minutes to 6 hours.' })
      const startsAt = timingMode === 'scheduled' ? new Date(body.startsAt) : null
      if (timingMode === 'scheduled' && (!body.startsAt || Number.isNaN(startsAt.getTime()) || startsAt.getTime() < Date.now() + 60_000)) return json(res, 400, { error: 'Scheduled contests must start at least one minute in the future.' })
      let joinPasswordHash = null
      if (body.joinPasswordEnabled) {
        const joinPassword = typeof body.joinPassword === 'string' ? body.joinPassword : ''
        if (joinPassword.length < 4 || joinPassword.length > 64) return json(res, 400, { error: 'Contest password must be 4 to 64 characters.' })
        const salt = randomBytes(16).toString('hex')
        const derived = await scrypt(joinPassword, salt, 64)
        joinPasswordHash = `${salt}:${Buffer.from(derived).toString('hex')}`
      }
      const questions = body.questions
      if (!Array.isArray(questions) || questions.length !== 6) return json(res, 400, { error: 'Create exactly 6 questions for this contest.' })
      for (const [index, question] of questions.entries()) {
        if (!question || !['Vocabulary','Grammar','Reading'].includes(question.skill) || typeof question.prompt !== 'string' || question.prompt.trim().length < 8 || question.prompt.trim().length > 600 || !Array.isArray(question.options) || question.options.length !== 4 || question.options.some(option => typeof option !== 'string' || !option.trim() || option.length > 180) || !Number.isInteger(question.answerIndex) || question.answerIndex < 0 || question.answerIndex > 3 || !Number.isInteger(question.points) || question.points < 50 || question.points > 500) return json(res, 400, { error: `Question ${index + 1} is incomplete or invalid.` })
      }
      const contestId = `${slugify(title) || 'contest'}-${randomUUID().slice(0,8)}`
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const created = await client.query('INSERT INTO contests (id,title,duration_seconds,timing_mode,starts_at,join_password_hash) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [contestId,title,durationSeconds,timingMode,startsAt,joinPasswordHash])
        for (const [index, question] of questions.entries()) {
          await client.query(`INSERT INTO contest_questions (id,contest_id,skill,prompt,options,answer_index,points,display_order)
            VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8)`, [`${contestId}-q${index + 1}`,contestId,question.skill,question.prompt.trim(),JSON.stringify(question.options.map(option=>option.trim())),question.answerIndex,question.points,index + 1])
        }
        await client.query('COMMIT')
        return json(res, 201, { contest: publicContest(created.rows[0],0,questions.length) })
      } catch (error) { await client.query('ROLLBACK'); throw error }
      finally { client.release() }
    }
    if (url.pathname.startsWith('/api/') && (!route || !route[1])) return json(res, 404, { error: 'Route not found' })
    const contestId = route?.[1]
    const action = route?.[2]
    if (req.method === 'GET' && route?.[1] && !action) {
      const contest = await getContest(contestId)
      const counts = await pool.query('SELECT (SELECT count(*)::int FROM participants WHERE contest_id=$1) participants, (SELECT count(*)::int FROM contest_questions WHERE contest_id=$1) questions', [contestId])
      return json(res, 200, { contest: publicContest(contest,counts.rows[0].participants,counts.rows[0].questions) })
    }
    if (req.method === 'POST' && action === 'join') {
      const user=await getUser(req)
      const contest = await getContest(contestId)
      if (contestStatus(contest) === 'ended') return json(res, 409, { error: 'This contest has ended.' })
      const body = await readBody(req)
      if (contest.join_password_hash) {
        const password = typeof body.joinPassword === 'string' ? body.joinPassword : ''
        const [salt,stored] = contest.join_password_hash.split(':')
        const derived = Buffer.from(await scrypt(password,salt,64))
        const expected = Buffer.from(stored,'hex')
        if (derived.length !== expected.length || !timingSafeEqual(derived,expected)) return json(res,403,{error:'That contest password is not valid.'})
      }
      try {
        await pool.query(`INSERT INTO participants (id,contest_id,display_name,user_id) VALUES ($1,$2,$3,$4)
          ON CONFLICT (contest_id,user_id) WHERE user_id IS NOT NULL DO NOTHING`,[randomUUID(),contestId,user.display_name,user.id])
        const participant=await pool.query('SELECT id,display_name,joined_at FROM participants WHERE contest_id=$1 AND user_id=$2',[contestId,user.id])
        return json(res, 200, { participant: participant.rows[0] })
      } catch (error) {
        if (error.code === '23505') return json(res, 409, { error: 'That display name is already taken in this contest.' })
        throw error
      }
    }
    if (req.method === 'GET' && action === 'session') {
      const participant = await getParticipant(req,contestId)
      const [contest,questionsResult,submissionResult] = await Promise.all([
        getContest(contestId),
        pool.query('SELECT id,skill,prompt,options,points FROM contest_questions WHERE contest_id=$1 ORDER BY display_order',[contestId]),
        pool.query('SELECT score,correct_count,time_taken_seconds,correct_answers,answers,submitted_at FROM submissions WHERE participant_id=$1',[participant.id]),
      ])
      const now=Date.now(), status=contestStatus(contest,now), start=contest.timing_mode==='scheduled'?new Date(contest.starts_at).getTime():new Date(participant.joined_at).getTime()
      const remaining=status==='upcoming'?contest.duration_seconds:Math.max(0,Math.ceil((start+contest.duration_seconds*1000-now)/1000))
      const previous=submissionResult.rows[0]
      return json(res,200,{participant:{id:participant.id,displayName:participant.display_name},contest:publicContest(contest,0,questionsResult.rowCount,now),durationSeconds:contest.duration_seconds,remainingSeconds:remaining,questions:status==='upcoming'?[]:questionsResult.rows,submission:previous?{score:previous.score,correct:previous.correct_count,timeTakenSeconds:previous.time_taken_seconds,correctAnswers:previous.correct_answers,answers:previous.answers,submittedAt:previous.submitted_at}:null})
    }
    if (req.method === 'POST' && action === 'submissions') {
      const participant=await getParticipant(req,contestId), contest=await getContest(contestId), body=await readBody(req)
      const questions=await pool.query('SELECT answer_index,points FROM contest_questions WHERE contest_id=$1 ORDER BY display_order',[contestId])
      if (!Array.isArray(body.answers)||body.answers.length!==questions.rowCount||body.answers.some(a=>!Number.isInteger(a)||a < -1||a > 3)) return json(res,400,{error:`Submit ${questions.rowCount} answer indexes; use -1 for unanswered.`})
      const correctAnswers=questions.rows.map(q=>q.answer_index)
      const correctCount=body.answers.reduce((n,a,i)=>n+(a===correctAnswers[i]?1:0),0)
      const score=body.answers.reduce((n,a,i)=>n+(a===correctAnswers[i]?questions.rows[i].points:0),0)
      const now=Date.now(),start=contest.timing_mode==='scheduled'?new Date(contest.starts_at).getTime():new Date(participant.joined_at).getTime()
      if(contest.timing_mode==='scheduled'&&now<start)return json(res,409,{error:'This contest has not started yet.'})
      const elapsed=Math.max(0,Math.floor((now-start)/1000))
      if(elapsed>contest.duration_seconds+5)return json(res,409,{error:'Contest time is over.'})
      const timeTakenSeconds=Math.min(contest.duration_seconds,elapsed)
      const saved=await pool.query(`INSERT INTO submissions (id,contest_id,participant_id,answers,score,correct_count,time_taken_seconds,correct_answers)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (participant_id) DO NOTHING
        RETURNING score,correct_count,time_taken_seconds,correct_answers,answers,submitted_at`,[randomUUID(),contestId,participant.id,body.answers,score,correctCount,timeTakenSeconds,correctAnswers])
      const row=saved.rows[0]||(await pool.query('SELECT score,correct_count,time_taken_seconds,correct_answers,answers,submitted_at FROM submissions WHERE participant_id=$1',[participant.id])).rows[0]
      return json(res,saved.rowCount?201:200,{submission:{score:row.score,correct:row.correct_count,timeTakenSeconds:row.time_taken_seconds,correctAnswers:row.correct_answers,answers:row.answers,submittedAt:row.submitted_at}})
    }
    if(req.method==='GET'&&action==='submissions'){
      const participant=await getParticipant(req,contestId)
      const result=await pool.query('SELECT score,correct_count,time_taken_seconds,submitted_at FROM submissions WHERE participant_id=$1',[participant.id])
      return json(res,200,{submissions:result.rows})
    }
    if(req.method==='GET'&&action==='standings'){
      const result=await pool.query(`SELECT p.id AS user_id,p.display_name AS name,s.score,s.time_taken_seconds,s.correct_count,
          ROW_NUMBER() OVER(ORDER BY s.score DESC,s.time_taken_seconds ASC,s.submitted_at ASC) AS rank
        FROM submissions s JOIN participants p ON p.id=s.participant_id WHERE s.contest_id=$1
        ORDER BY s.score DESC,s.time_taken_seconds ASC,s.submitted_at ASC`,[contestId])
      return json(res,200,{standings:result.rows.map(row=>({...row,penalty:`${String(Math.floor(row.time_taken_seconds/60)).padStart(2,'0')}:${String(row.time_taken_seconds%60).padStart(2,'0')}`}))})
    }
    if (req.method === 'GET') {
      let pathname
      try { pathname=decodeURIComponent(url.pathname) } catch { return json(res,400,{error:'Invalid path'}) }
      const candidate=pathname==='/'?join(staticRoot,'index.html'):resolve(staticRoot,`.${pathname}`)
      if(candidate!==staticRoot&&!candidate.startsWith(staticRoot+sep))return json(res,403,{error:'Forbidden'})
      let filePath=candidate
      let contents
      try { contents=await readFile(filePath) }
      catch(error) {
        if(error.code!=='ENOENT')throw error
        if(extname(pathname))return json(res,404,{error:'File not found'})
        filePath=join(staticRoot,'index.html')
        try { contents=await readFile(filePath) } catch { return json(res,404,{error:'Frontend build is missing. Run npm run build.'}) }
      }
      const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.json':'application/json; charset=utf-8','.woff2':'font/woff2'}
      res.writeHead(200,{'content-type':types[extname(filePath)]||'application/octet-stream','cache-control':filePath.endsWith('index.html')?'no-cache':'public, max-age=31536000, immutable'})
      return res.end(contents)
    }
    return json(res,404,{error:'Route not found'})
  } catch(error) {
    console.error(error)
    return json(res,error.status||500,{error:error.status?error.message:'Server error'})
  }
})

async function start(){
  await pool.query(await readFile(join(here,'schema.sql'),'utf8'))
  server.listen(port,process.env.HOST||'0.0.0.0',()=>console.log(`CELP API listening on port ${port}`))
}
start().catch(error=>{console.error('Could not initialize PostgreSQL schema:',error.message);process.exit(1)})
