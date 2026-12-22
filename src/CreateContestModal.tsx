import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, CalendarClock, Check, Clock3, Plus, X } from 'lucide-react'

export type ContestInfo={id:string;title:string;durationSeconds:number;timingMode:'per_user'|'scheduled';startsAt:string|null;status:string;participantCount:number;questionCount:number;requiresPassword:boolean}
type QuestionDraft={skill:'Vocabulary'|'Grammar'|'Reading';prompt:string;options:[string,string,string,string];answerIndex:number;points:number}
const blankQuestion=():QuestionDraft=>({skill:'Vocabulary',prompt:'',options:['','','',''],answerIndex:0,points:100})

export default function CreateContestModal({onClose,onCreated}:{onClose:()=>void;onCreated:(contest:ContestInfo)=>void}){
  const [title,setTitle]=useState('Weekly Arena #25')
  const [duration,setDuration]=useState(20)
  const [mode,setMode]=useState<'per_user'|'scheduled'>('per_user')
  const defaultStart=new Date(Date.now()+60*60*1000- new Date().getTimezoneOffset()*60*1000).toISOString().slice(0,16)
  const [startsAt,setStartsAt]=useState(defaultStart)
  const [passwordEnabled,setPasswordEnabled]=useState(false)
  const [joinPassword,setJoinPassword]=useState('')
  const [questions,setQuestions]=useState<QuestionDraft[]>(()=>Array.from({length:6},blankQuestion))
  const [questionIndex,setQuestionIndex]=useState(0)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const updateQuestion=(patch:Partial<QuestionDraft>)=>setQuestions(current=>current.map((question,index)=>index===questionIndex?{...question,...patch}:question))
  const updateOption=(optionIndex:number,value:string)=>setQuestions(current=>current.map((question,index)=>index===questionIndex?{...question,options:question.options.map((option,i)=>i===optionIndex?value:option) as QuestionDraft['options']}:question))
  const create=async(event:FormEvent)=>{
    event.preventDefault();setBusy(true);setError('')
    const incomplete=questions.findIndex(question=>question.prompt.trim().length<8||question.options.some(option=>!option.trim()))
    if(incomplete>=0){setQuestionIndex(incomplete);setError(`Complete question ${incomplete+1}: add a prompt and all four options.`);setBusy(false);return}
    try{
      const token=localStorage.getItem('celp-auth-token')||''
      const response=await fetch('/api/contests',{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${token}`},body:JSON.stringify({title,durationMinutes:duration,timingMode:mode,startsAt:mode==='scheduled'?new Date(startsAt).toISOString():null,joinPasswordEnabled:passwordEnabled,joinPassword:passwordEnabled?joinPassword:null,questions})})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||'Could not create contest.')
      onCreated(data.contest)
    }catch(e){setError(e instanceof Error?e.message:'Contest service unavailable.');setBusy(false)}
  }
  const question=questions[questionIndex]
  return <div className="create-modal-wrap"><button className="create-modal-scrim" onClick={onClose} aria-label="Close"/><form className="create-contest-modal create-contest-large" onSubmit={create}>
    <header><div><div className="section-eyebrow">HOST TOOLS · SETUP</div><h2>Create a contest</h2><span className="create-subtitle">Set the schedule and write six questions.</span></div><button type="button" className="icon-button" onClick={onClose}><X size={18}/></button></header>
    <div className="create-meta-grid"><label className="create-field">CONTEST NAME<input required minLength={4} maxLength={60} value={title} onChange={e=>setTitle(e.target.value)}/></label><label className="create-field">DURATION<select value={duration} onChange={e=>setDuration(Number(e.target.value))}><option value={10}>10 minutes</option><option value={15}>15 minutes</option><option value={20}>20 minutes</option><option value={30}>30 minutes</option><option value={45}>45 minutes</option><option value={60}>60 minutes</option></select></label></div>
    <div className="create-field">START MODE</div><div className="timing-options"><button type="button" className={mode==='per_user'?'active':''} onClick={()=>setMode('per_user')}><Clock3 size={17}/><span><b>On join</b><small>Each person gets the full duration after entering.</small></span></button><button type="button" className={mode==='scheduled'?'active':''} onClick={()=>setMode('scheduled')}><CalendarClock size={17}/><span><b>Fixed start time</b><small>Everyone shares the same start and deadline.</small></span></button></div>
    {mode==='scheduled'&&<label className="create-field">STARTS AT (YOUR LOCAL TIME)<input type="datetime-local" value={startsAt} onChange={e=>setStartsAt(e.target.value)} required/></label>}
    <label className="contest-password-toggle"><input type="checkbox" checked={passwordEnabled} onChange={e=>setPasswordEnabled(e.target.checked)}/><span><b>Require a password to join</b><small>Share the password only with invited participants.</small></span></label>{passwordEnabled&&<label className="create-field">CONTEST PASSWORD<input type="password" minLength={4} maxLength={64} value={joinPassword} onChange={e=>setJoinPassword(e.target.value)} required autoComplete="new-password" placeholder="4 to 64 characters"/></label>}
    <section className="question-builder"><div className="question-builder-head"><div><div className="section-eyebrow">CONTEST QUESTIONS</div><b>Question {questionIndex+1} of 6</b></div><span>{questions.filter(item=>item.prompt.trim()&&item.options.every(option=>option.trim())).length} / 6 ready</span></div><div className="question-builder-tabs">{questions.map((item,index)=><button type="button" key={index} className={`${index===questionIndex?'current':''} ${item.prompt.trim()&&item.options.every(option=>option.trim())?'complete':''}`} onClick={()=>setQuestionIndex(index)}>{item.prompt.trim()&&item.options.every(option=>option.trim())?<Check size={13}/>:index+1}</button>)}</div>
      <label className="create-field">SKILL<select value={question.skill} onChange={e=>updateQuestion({skill:e.target.value as QuestionDraft['skill']})}><option>Vocabulary</option><option>Grammar</option><option>Reading</option></select></label>
      <label className="create-field">QUESTION PROMPT<textarea required minLength={8} maxLength={600} rows={3} value={question.prompt} onChange={e=>updateQuestion({prompt:e.target.value})} placeholder="Write the question participants will answer"/></label>
      <div className="question-option-grid">{question.options.map((option,index)=><label className="create-field" key={index}>OPTION {String.fromCharCode(65+index)}<input required maxLength={180} value={option} onChange={e=>updateOption(index,e.target.value)} placeholder={`Answer option ${String.fromCharCode(65+index)}`}/></label>)}</div>
      <div className="question-settings"><label className="create-field">CORRECT ANSWER<select value={question.answerIndex} onChange={e=>updateQuestion({answerIndex:Number(e.target.value)})}>{question.options.map((_,index)=><option value={index} key={index}>Option {String.fromCharCode(65+index)}</option>)}</select></label><label className="create-field">POINTS<select value={question.points} onChange={e=>updateQuestion({points:Number(e.target.value)})}><option value={50}>50 points</option><option value={100}>100 points</option><option value={150}>150 points</option><option value={200}>200 points</option><option value={300}>300 points</option><option value={500}>500 points</option></select></label></div>
      <div className="question-builder-nav"><button type="button" className="outline-button" disabled={questionIndex===0} onClick={()=>setQuestionIndex(index=>Math.max(0,index-1))}><ArrowLeft size={13}/> Previous</button><button type="button" className="outline-button" disabled={questionIndex===5} onClick={()=>setQuestionIndex(index=>Math.min(5,index+1))}>Next question <ArrowRight size={13}/></button></div>
    </section>
    {error&&<div className="arena-error">{error}</div>}
    <footer><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy?'Creating…':<><Plus size={14}/> Create contest</>}</button></footer>
  </form></div>
}
