import {friendlyError,resultLabel} from './userLanguage.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {Check} from 'lucide-react';
import {decisionLabel,reviewBody,reviewStatuses,reviewDecisions} from './workflow.mjs';

export default function ReviewForm({current,onSave,disabled=false,demo=false}){
 const [status,setStatus]=useState(current?.status||'Needs review');
 const [decision,setDecision]=useState(current?.decision||'Pending');
 const [note,setNote]=useState(''),[busy,setBusy]=useState(false),[savedFlash,setSavedFlash]=useState(false),[error,setError]=useState('');
 const savedTimer=useRef(null);
 useEffect(()=>()=>{if(savedTimer.current)clearTimeout(savedTimer.current)},[]);
 return <section className="review-form" data-tour="review"><h3>{demo?'Demo review · this browser only':'Staff review'}</h3>
  {!demo&&<p className="caption">Check the photo yourself, then save your decision below.</p>}
  {demo&&<p className="note">Try recording a review here. It stays with this demo result and is not an official Staff review, Team decision or corrective action.</p>}
  {current&&<p className="caption"><strong>{current.status} · {decisionLabel(current.decision)}</strong> · {current.reviewer} · {new Date(current.created_at).toLocaleString()}{current.note&&<><br/>{current.note}</>}</p>}
  <ul className="decision-key" aria-label="What each decision means"><li><b className="ok">Accept</b> looks fine</li><li><b className="warn">Hold</b> check again later</li><li><b className="bad">Reject</b> defect confirmed (can open a case)</li></ul>
  <form onSubmit={async e=>{e.preventDefault();setBusy(true);setSavedFlash(false);setError('');try{reviewBody(status,decision,note);await onSave({status,decision,note});setNote('');setSavedFlash(true);if(savedTimer.current)clearTimeout(savedTimer.current);savedTimer.current=setTimeout(()=>setSavedFlash(false),2400)}catch(err){setError(err.message)}finally{setBusy(false)}}}>
   <div className="review-fields"><label className="field">Review status<select value={status} disabled={disabled||busy} onChange={e=>{setStatus(e.target.value);setDecision(e.target.value==='Reviewed'?'Hold':'Pending')}}>{reviewStatuses.map(value=><option key={value}>{value}</option>)}</select></label>
   <label className="field">Review decision<select value={decision} disabled={disabled||busy||status!=='Reviewed'} onChange={e=>setDecision(e.target.value)}>{(status==='Reviewed'?reviewDecisions.slice(1):['Pending']).map(value=><option key={value} value={value}>{decisionLabel(value)}</option>)}</select></label></div>
   <div className="question-form"><input aria-label="Review decision note" value={note} maxLength={1000} disabled={disabled||busy} placeholder="Add a reason or what was checked…" onChange={e=>setNote(e.target.value)}/><button className={'primary'+(savedFlash?' btn-status-saved':'')} disabled={disabled||busy}>{busy?'Saving…':savedFlash?<><Check size={16}/> Saved</>:'Save review'}</button></div>
   {error&&<p role="alert" className="error">{friendlyError(error)}</p>}
  </form>
 </section>;
}
