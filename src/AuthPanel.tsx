import { useState, type FormEvent } from 'react'
import { ArrowRight, LockKeyhole, LogIn, UserPlus } from 'lucide-react'

export default function AuthPanel({onAuthenticated}:{onAuthenticated:(token:string,displayName:string,isHost:boolean)=>void}){
  const [mode,setMode]=useState<'login'|'register'>('login')
  const [email,setEmail]=useState('')
  const [displayName,setDisplayName]=useState('')
  const [password,setPassword]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const submit=async(event:FormEvent)=>{
    event.preventDefault();setBusy(true);setError('')
    try{
      const response=await fetch(`/api/auth/${mode==='register'?'register':'login'}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,displayName,password})})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||'Could not sign in.')
      onAuthenticated(data.token,data.user.displayName,Boolean(data.user.isHost))
    }catch(e){setError(e instanceof Error?e.message:'Account service unavailable.');setBusy(false)}
  }
  return <form className="arena-join auth-panel" onSubmit={submit}><div className="result-icon">{mode==='login'?<LogIn size={22}/>:<UserPlus size={22}/>}</div><div className="eyebrow"><span className="eyebrow-line"/>CELP ACCOUNT</div><h2>{mode==='login'?'Welcome back.':'Create your account.'}</h2><p>Sign in to save your results and keep your contest history.</p>{mode==='register'&&<label>DISPLAY NAME<input required minLength={2} maxLength={24} value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="e.g. Alex Morgan" autoComplete="name"/></label>}<label>EMAIL<input required type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email"/></label><label>PASSWORD<input required type="password" minLength={8} maxLength={72} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters" autoComplete={mode==='login'?'current-password':'new-password'}/></label>{error&&<div className="arena-error">{error}</div>}<button className="primary-button" disabled={busy}>{busy?'Please wait…':mode==='login'?'Sign in':'Create account'} <ArrowRight size={14}/></button><button type="button" className="auth-switch" onClick={()=>{setMode(mode==='login'?'register':'login');setError('')}}>{mode==='login'?"New to CELP? Create an account":"Already registered? Sign in"}</button><span className="arena-join-note"><LockKeyhole size={12}/> Passwords are stored as salted hashes on the server.</span></form>
}
