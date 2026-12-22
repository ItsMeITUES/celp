import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Check, Clock3, LockKeyhole, ShieldCheck, Trophy, X } from 'lucide-react'
import AuthPanel from './AuthPanel'

type Question = { id:string; skill:string; prompt:string; options:string[]; points:number }
type Submission = { score:number; correct:number; timeTakenSeconds:number; correctAnswers:number[]; answers:number[]; submittedAt?:string }
type Session = { participant:{id:string;displayName:string}; durationSeconds:number; remainingSeconds:number; questions:Question[]; submission:Submission|null }
const storageKey='celp-auth-token'

export default function ContestRunner({contestId,requiresPassword:passwordRequired=false,onClose,onFinish}:{contestId:string;requiresPassword?:boolean;onClose:()=>void;onFinish:()=>void}) {
  const [token,setToken]=useState(()=>localStorage.getItem(storageKey)||'')
  const [name,setName]=useState('')
  const [joinPassword,setJoinPassword]=useState('')
  const [requiresPassword,setRequiresPassword]=useState(passwordRequired)
  const [questions,setQuestions]=useState<Question[]>([])
  const [answers,setAnswers]=useState<Record<number,number>>({})
  const [index,setIndex]=useState(0)
  const [remaining,setRemaining]=useState(1200)
  const [duration,setDuration]=useState(1200)
  const [submission,setSubmission]=useState<Submission|null>(null)
  const [loading,setLoading]=useState(false)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const [started,setStarted]=useState(false)
  const [contestTitle,setContestTitle]=useState('Weekly Arena #24')
  const [timingMode,setTimingMode]=useState<'per_user'|'scheduled'>('per_user')
  const [contestStatus,setContestStatus]=useState('registration')
  const [startsIn,setStartsIn]=useState(0)
  const [accountReady,setAccountReady]=useState(false)

  const loadSession=useCallback(async(sessionToken:string)=>{
    setLoading(true);setAccountReady(false);setError('')
    try {
      const response=await fetch(`/api/contests/${contestId}/session`,{headers:{authorization:`Bearer ${sessionToken}`}})
      const data=await response.json()
      if(!response.ok)throw Object.assign(new Error(data.error||'Could not load contest.'),{status:response.status})
      setQuestions(data.questions);setDuration(data.durationSeconds);setRemaining(data.remainingSeconds);setContestTitle(data.contest.title);setTimingMode(data.contest.timingMode);setContestStatus(data.contest.status);setStartsIn(data.contest.secondsUntilStart||0);setRequiresPassword(Boolean(data.contest.requiresPassword))
      setSubmission(data.submission);if(data.submission)setAnswers(Object.fromEntries(data.submission.answers.flatMap((answer:number,i:number)=>answer<0?[]:[[i,answer]])));setName(data.participant.displayName);setStarted(true)
    } catch(e) {
      const status=(e as Error&{status?:number}).status
      if(status===404){
        try{
          const response=await fetch(`/api/contests/${contestId}`)
          if(response.ok){const data=await response.json();setContestTitle(data.contest.title);setTimingMode(data.contest.timingMode);setContestStatus(data.contest.status);setStartsIn(data.contest.secondsUntilStart||0);setRequiresPassword(Boolean(data.contest.requiresPassword))}
        }catch{}
        setStarted(false);setAccountReady(true);return
      }
      if(status===401){localStorage.removeItem(storageKey);setToken('')}
      setStarted(false);setAccountReady(true);setError(e instanceof Error?e.message:'Contest service unavailable.')
    } finally {setLoading(false)}
  },[contestId])

  useEffect(()=>{if(token)void loadSession(token);else setAccountReady(true)},[token,loadSession])
  useEffect(()=>setRequiresPassword(passwordRequired),[passwordRequired])
  useEffect(()=>{
    if(!started||submission||contestStatus==='ended')return
    const timer=window.setInterval(()=>{
      if(timingMode==='scheduled'&&startsIn>0){setStartsIn(value=>Math.max(0,value-1));return}
      setRemaining(value=>Math.max(0,value-1))
    },1000)
    return()=>window.clearInterval(timer)
  },[started,submission,contestStatus,timingMode,startsIn])
  useEffect(()=>{if(started&&timingMode==='scheduled'&&startsIn===0&&token)void loadSession(token)},[started,timingMode,startsIn,token,loadSession])

  const join=async(event:FormEvent)=>{
    event.preventDefault();setLoading(true);setError('')
    try {
      const response=await fetch(`/api/contests/${contestId}/join`,{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${token}`},body:JSON.stringify({joinPassword})})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||'Could not join contest.')
      setName(data.participant.displayName);await loadSession(token)
    } catch(e) {setError(e instanceof Error?e.message:'Contest service unavailable.');setLoading(false)}
  }

  const finish=async()=>{
    if(saving||submission||!token)return
    setSaving(true);setError('')
    try {
      const response=await fetch(`/api/contests/${contestId}/submissions`,{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${token}`},body:JSON.stringify({answers:questions.map((_,i)=>answers[i]??-1)})})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||'Could not save submission.')
      setSubmission(data.submission)
    } catch(e) {setError(e instanceof Error?e.message:'Could not save submission.')}
    finally {setSaving(false)}
  }

  useEffect(()=>{if(started&&!submission&&remaining===0&&contestStatus!=='ended')void finish()},[started,submission,remaining,contestStatus])
  const clock=`${Math.floor(remaining/60).toString().padStart(2,'0')}:${(remaining%60).toString().padStart(2,'0')}`
  const startClock=`${Math.floor(startsIn/60).toString().padStart(2,'0')}:${(startsIn%60).toString().padStart(2,'0')}`
  const question=questions[index]
  const finishLocal=()=>onFinish()
  const signOut=async()=>{try{await fetch('/api/auth/logout',{method:'POST',headers:{authorization:`Bearer ${token}`}})}catch{}localStorage.removeItem(storageKey);setToken('');setStarted(false);setAccountReady(true)}

  return <div className="arena-modal-wrap"><div className="arena-modal-scrim"/><section className="arena-modal"><header className="arena-modal-top"><div className="arena-modal-brand"><div className="arena-modal-mark">24</div><div><b>{contestTitle}</b><span>Mixed skills <i/> {questions.length||6} problems <i/> {Math.round(duration/60)} minutes</span></div></div>{started&&!submission&&<div className={`arena-clock ${remaining<120?'clock-warning':''}`}><Clock3 size={16}/><span>{timingMode==='scheduled'&&startsIn>0?startClock:clock}</span><small>{timingMode==='scheduled'&&startsIn>0?'STARTS IN':'REMAINING'}</small></div>}<button className="icon-button" onClick={onClose} aria-label="Close contest"><X size={18}/></button></header>
    {!token?<AuthPanel onAuthenticated={(authToken,displayName)=>{localStorage.setItem(storageKey,authToken);setName(displayName);setToken(authToken)}}/>:loading?<div className="arena-join"><div className="result-icon"><Clock3 size={23}/></div><h2>Loading your contest?</h2></div>:!started&&accountReady?<form className="arena-join" onSubmit={join}><div className="result-icon"><ShieldCheck size={23}/></div><div className="eyebrow"><span className="eyebrow-line"/>SIGNED IN</div><h2>Join {contestTitle}.</h2><p>Signed in as <b>{name}</b>. {requiresPassword?"Enter the password from the host to join.":"This contest is open to join."}</p>{requiresPassword&&<label>CONTEST PASSWORD<input required minLength={4} maxLength={64} type="password" value={joinPassword} onChange={e=>setJoinPassword(e.target.value)} placeholder="Ask the contest host"/></label>}{error&&<div className="arena-error">{error}</div>}<button className="primary-button" disabled={loading}>{loading?'Joining?':'Join contest'} <ArrowRight size={14}/></button><button type="button" className="auth-switch" onClick={signOut}>Sign out of this account</button><span className="arena-join-note"><LockKeyhole size={12}/> Your contest history is attached to this account.</span></form>:!started?<div className="arena-join"><div className="result-icon"><Clock3 size={23}/></div><h2>Loading account?</h2></div>:submission?<div className="arena-finish"><div className="result-icon"><Trophy size={24}/></div><div className="eyebrow"><span className="eyebrow-line"/>CONTEST SUBMITTED</div><h2>Great run, {name}.</h2><p>Your result is saved to {contestTitle}.</p><div className="arena-finish-stats"><div><span>PROBLEMS SOLVED</span><b>{submission.correct}<small> / 6</small></b></div><div><span>POINTS EARNED</span><b>{submission.score}</b></div><div><span>TIME USED</span><b>{Math.floor(submission.timeTakenSeconds/60).toString().padStart(2,'0')}:{(submission.timeTakenSeconds%60).toString().padStart(2,'0')}</b></div></div><div className="arena-finish-review"><b>Answer summary</b>{questions.map((item,i)=><span key={item.id} className={answers[i]===submission.correctAnswers[i]?'review-correct':'review-wrong'}>{answers[i]===submission.correctAnswers[i]?<Check size={13}/>:<X size={13}/>} {String(i+1).padStart(2,'0')} Â· {item.skill} <small>{answers[i]===submission.correctAnswers[i]?`+${item.points} pts`:'Not solved'}</small></span>)}</div><button className="primary-button arena-see-board" onClick={finishLocal}>View contest standings <ArrowRight size={14}/></button></div>:started&&contestStatus==='ended'?<div className="arena-waiting"><div className="result-icon"><Clock3 size={23}/></div><div className="eyebrow"><span className="eyebrow-line"/>CONTEST CLOSED</div><h2>{contestTitle} has ended.</h2><p>This contest is no longer accepting submissions.</p><button className="primary-button" onClick={finishLocal}>View standings <ArrowRight size={14}/></button></div>:started&&timingMode==='scheduled'&&startsIn>0?<div className="arena-waiting"><div className="result-icon"><Clock3 size={23}/></div><div className="eyebrow"><span className="eyebrow-line"/>SCHEDULED CONTEST</div><h2>Get ready, {name}.</h2><p>This contest starts at the same time for everyone. Problems unlock when the server clock reaches zero.</p><div className="arena-start-countdown">{startClock}</div><span className="arena-join-note">Keep this page open or return later; your server-timed session is saved.</span></div>:question?<div className="arena-modal-content"><aside className="arena-question-nav"><div className="section-eyebrow">PROBLEMS</div><div className="arena-progress"><i style={{width:`${Object.keys(answers).length/questions.length*100}%`}}/></div><span className="arena-progress-label">{Object.keys(answers).length} of {questions.length} answered</span><div className="arena-question-list">{questions.map((item,i)=><button type="button" key={item.id} className={`arena-question-button ${i===index?'current':''} ${answers[i]!==undefined?'answered':''}`} onClick={()=>setIndex(i)}><span>{String(i+1).padStart(2,'0')}</span><b>{item.skill}</b>{answers[i]!==undefined&&<Check size={14}/>}</button>)}</div><div className="arena-rule-note"><ShieldCheck size={15}/><span>Correct answers are checked by the server when you submit.</span></div></aside><div className="arena-question-main"><div className="arena-question-meta"><span className="question-number">PROBLEM {String(index+1).padStart(2,'0')} / {questions.length}</span><span className="skill-tag">{question.skill}</span><span className="question-points">+{question.points} pts</span></div><div className="arena-prompt"><h2>{question.prompt}</h2>{question.skill==='Reading'&&<div className="arena-reading"><span><BookOpen size={14}/> PASSAGE EXCERPT</span><p>Researchers have found that brief periods of rest allow the mind to continue working quietly in the background. This incubation can reveal patterns and connections that may be overlooked when attention is fixed on a single detail.</p></div>}</div><div className="arena-answer-list">{question.options.map((option,i)=><button type="button" key={option} className={`answer-option ${answers[index]===i?'answer-selected':''}`} onClick={()=>setAnswers(current=>({...current,[index]:i}))}><span className="option-letter">{String.fromCharCode(65+i)}</span><span>{option}</span>{answers[index]===i&&<Check size={15}/>}</button>)}</div><div className="arena-question-footer"><button type="button" className="outline-button" disabled={index===0} onClick={()=>setIndex(i=>Math.max(0,i-1))}><ArrowLeft size={14}/> Previous</button><div className="arena-dots">{questions.map((_,i)=><button type="button" key={i} onClick={()=>setIndex(i)} className={`${i===index?'dot-active':''} ${answers[i]!==undefined?'dot-answered':''}`}>{i+1}</button>)}</div>{index<questions.length-1?<button type="button" className="primary-button" onClick={()=>setIndex(i=>i+1)}>Next problem <ArrowRight size={14}/></button>:<button type="button" className="primary-button" disabled={saving} onClick={finish}>{saving?'Savingâ€¦':'Finish contest'} <Check size={14}/></button>}</div>{error&&<div className="arena-error inline">{error}</div>}<div className="arena-submit-row"><span><LockKeyhole size={12}/> Answers are submitted once and stored securely.</span><button type="button" disabled={saving} onClick={finish}>{saving?'Savingâ€¦':'Submit contest now'} <ArrowRight size={13}/></button></div></div></div>:<div className="arena-join"><h2>No contest questions found.</h2><p>Ask the host to check the contest database setup.</p><button className="outline-button" onClick={onClose}>Close</button></div>}
  </section></div>
}

export function ContestSubmissions({contestId}:{contestId:string}){
  const [submission,setSubmission]=useState<{score:number;correct_count:number;time_taken_seconds:number;submitted_at:string}|null>(null)
  const [loading,setLoading]=useState(true)
  useEffect(()=>{
    const token=localStorage.getItem(storageKey)
    if(!token){setLoading(false);return}
    fetch(`/api/contests/${contestId}/submissions`,{headers:{authorization:`Bearer ${token}`}}).then(async response=>{
      if(!response.ok)throw new Error('Could not load history')
      const data=await response.json();setSubmission(data.submissions[0]||null)
    }).catch(()=>setSubmission(null)).finally(()=>setLoading(false))
  },[contestId])
  if(loading)return <div className="submission-empty"><div className="empty-icon"><Clock3 size={19}/></div><h3>Loading submissionsâ€¦</h3></div>
  if(!submission)return <div className="submission-empty"><div className="empty-icon"><Trophy size={19}/></div><h3>No submissions yet</h3><p>Join the arena and submit your answers to see your result here.</p></div>
  return <div className="saved-submission"><div className="saved-submission-icon"><Check size={17}/></div><div className="saved-submission-copy"><b>Weekly Arena #24</b><span>Submitted {new Date(submission.submitted_at).toLocaleString()}</span></div><div><small>RESULT</small><b>{submission.correct_count} / 6 correct</b></div><div><small>POINTS</small><b>{submission.score}</b></div><div><small>TIME</small><b>{Math.floor(submission.time_taken_seconds/60).toString().padStart(2,'0')}:{(submission.time_taken_seconds%60).toString().padStart(2,'0')}</b></div></div>
}

