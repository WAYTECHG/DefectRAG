import {friendlyError,deliveryLabel,eventLabel,productLabel} from './userLanguage.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {cloudClient,workspaceChanged} from './cloud.js';
import {caseCanEdit,caseCreationGate,caseDraftError,caseMetrics,caseRpc,inspectionCaseStatus,latestDefectReview,nextCaseStates} from './correctiveActions.mjs';
import {REVIEW_PREFIX,reviewBody} from './workflow.mjs';
import {startPolling} from './workspace.mjs';
import {focusInspectionDetails} from './teamNavigation.mjs';
import {DEFAULT_DUE_TIME,describeDue,dueParts,dueShortcuts,joinDue,localDate,shortcutDate,timeLabel,timeOptions} from './dueDate.mjs';

// Shortcuts plus a date-only calendar (closes on pick) and a time list replace the
// browser's combined date-time popup, which has no clear way to confirm.
// Server due dates are UTC; show them as the local value the picker uses.
const when=iso=>new Date(iso).toLocaleString([],{dateStyle:'medium',timeStyle:'short'});
const localValue=iso=>{const d=new Date(iso);return localDate(d)+'T'+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};

function dueField({legend,prefix,value,time,setValue,setTime,disabled,required,keep}){
 const parts=dueParts(value),chosenTime=parts.time||time;
 const pickDate=date=>setValue(joinDue(date,chosenTime));
 const pickTime=next=>{setTime(next);if(parts.date)setValue(joinDue(parts.date,next))};
 return <fieldset className="due-field"><legend>{legend}</legend>
  <div className="due-shortcuts" role="group" aria-label={legend+' shortcuts'}>
   {keep&&<button type="button" className={'chip'+(value?'':' selected')} aria-pressed={!value} disabled={disabled} onClick={()=>setValue('')}>Keep current</button>}
   {dueShortcuts.map(s=>{const date=shortcutDate(s.days);return <button type="button" key={s.days} className={'chip'+(parts.date===date?' selected':'')} aria-pressed={parts.date===date} disabled={disabled} onClick={()=>pickDate(date)}>{s.label}</button>})}
  </div>
  <div className="due-inputs">
   <label className="field">{prefix}date<input type="date" disabled={disabled} required={required} min={localDate(new Date())} max={shortcutDate(365)} value={parts.date} onInput={e=>pickDate(e.target.value)} onChange={e=>pickDate(e.target.value)}/></label>
   <label className="field">{prefix}time<select disabled={disabled} value={chosenTime} onChange={e=>pickTime(e.target.value)}>{timeOptions(chosenTime).map(t=><option key={t} value={t}>{timeLabel(t)}</option>)}</select></label>
  </div>
  <p className="caption due-summary" aria-live="polite">{value?<>Due <strong>{describeDue(value)}</strong></>:keep?keep:'Pick a quick shortcut above or choose a date. Default time is 5:00 PM.'}</p>
 </fieldset>;
}

export default function CorrectiveActions({user,inspection,notes=[],inspections=[],inspectionLoading=false,onSelectInspection,onEvidence,onReviewSaved}){
 const generation=useRef(0),saving=useRef(false),previousInspection=useRef(inspection?.id);
 const caseDetails=useRef(null),casePanel=useRef(null),historyCase=useRef(null);
 const [access,setAccess]=useState('checking');
 const [cases,setCases]=useState([]),[people,setPeople]=useState([]),[selected,setSelected]=useState('');
 const [history,setHistory]=useState([]),[events,setEvents]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [description,setDescription]=useState(''),[owner,setOwner]=useState(''),[supervisor,setSupervisor]=useState('');
 const [priority,setPriority]=useState('Normal'),[due,setDue]=useState(''),[dueTime,setDueTime]=useState(DEFAULT_DUE_TIME),[confirmed,setConfirmed]=useState(false);
 const [quickReviewNote,setQuickReviewNote]=useState('');
 const [composerOpen,setComposerOpen]=useState(Boolean(inspection));
 const [state,setState]=useState(''),[note,setNote]=useState(''),[editVersion,setEditVersion]=useState(null);
 const [detailRefresh,setDetailRefresh]=useState(0),[editOwner,setEditOwner]=useState(''),[editSupervisor,setEditSupervisor]=useState(''),[editDue,setEditDue]=useState(''),[editDueTime,setEditDueTime]=useState(DEFAULT_DUE_TIME);
 const current=cases.find(c=>c.id===selected),review=latestDefectReview(notes),metrics=caseMetrics(cases);
 const creation=caseCreationGate(inspection,notes,cases,inspectionLoading);
 const draftError=caseDraftError({description,owner,supervisor,priority,due},people);
 const creationBlocked=!creation.ready?creation.reason:draftError||(!confirmed?'Tick the box to confirm the defect.':'');
 const [pickerNotes,setPickerNotes]=useState([]),[caseFilter,setCaseFilter]=useState('all');
 const finished=c=>['Resolved','Closed','Cancelled'].includes(c.state),late=c=>!finished(c)&&Date.parse(c.due_at)<Date.now();
 const caseGroups=[['all','All',()=>true],['open','Open',c=>!finished(c)],['overdue','Overdue',late],['done','Done',finished]];
 const shownCases=cases.filter(caseGroups.find(g=>g[0]===caseFilter)?.[2]||(()=>true));
 const activeInspections=inspections.filter(row=>!row.archived_at);
 const activeIds=activeInspections.map(row=>row.id).join(',');
 // The selected inspection's notes prop is fresher right after a review is saved.
 const statusFor=row=>inspectionCaseStatus(row.id===inspection?.id?notes:pickerNotes.filter(n=>n.inspection_id===row.id),cases);
 const pickerRows=activeInspections.map(row=>({row,status:statusFor(row)})).sort((a,b)=>(b.status.key==='ready')-(a.status.key==='ready'));
 const readyCount=pickerRows.filter(item=>item.status.key==='ready').length;
 const canEdit=caseCanEdit(current,user.id,people.some(p=>p.user_id===user.id&&p.role==='developer'));
 const editConflict=!!current&&editVersion!==null&&editVersion!==current.version;
 // Show the New Case wizard immediately when starting from an inspection or when no cases exist yet.
 const showComposer=composerOpen||Boolean(inspection)||cases.length===0;

 async function load(){
  const g=++generation.current,client=await cloudClient();
  const permission=await client.rpc('defectrag_ca_staff');
  if(g!==generation.current)return;
  if(permission.error||permission.data!==true){setAccess('denied');setCases([]);setPeople([]);setSelected('');setHistory([]);setEvents([]);throw new Error('Sign in with an approved Staff account and verify the security code before opening corrective actions.')}
  const results=await Promise.all([client.from('corrective_actions').select('*').order('created_at',{ascending:false}).limit(500),
   client.from('staff_members').select('user_id,display_name,role,revoked_at').is('revoked_at',null)]);
  if(g!==generation.current)return;
  if(results.some(r=>r.error)){setAccess('unavailable');setCases([]);setPeople([]);setSelected('');setHistory([]);setEvents([]);throw results.find(r=>r.error).error}
  setAccess('authorized');setCases(results[0].data||[]);setPeople(results[1].data||[]);setError('');setDetailRefresh(value=>value+1);
 }
 useEffect(()=>{const poll=startPolling(load,{onState:s=>{if(s.error){setAccess('unavailable');setError(s.error);setCases([]);setPeople([]);setSelected('');setHistory([]);setEvents([])}}});
  return()=>{poll.stop();generation.current++};
 },[user.id]);
 useEffect(()=>{const changed=()=>{generation.current++;setAccess('checking');setCases([]);setPeople([]);setSelected('');setHistory([]);setEvents([]);load().catch(e=>setError(e.message))};window.addEventListener('defectrag-auth-change',changed);return()=>window.removeEventListener('defectrag-auth-change',changed)},[user.id]);
 useEffect(()=>{
  if(previousInspection.current&&previousInspection.current!==inspection?.id){setDescription('');setOwner('');setSupervisor('');setDue('');setPriority('Normal');setQuickReviewNote('')}
  previousInspection.current=inspection?.id;setConfirmed(false);
  if(inspection)setComposerOpen(true);
 },[inspection?.id]);
 useEffect(()=>{setConfirmed(false)},[review?.id]);
 useEffect(()=>{let active=true;const ids=activeIds?activeIds.split(','):[];
  if(access!=='authorized'||!ids.length){setPickerNotes([]);return}
  cloudClient().then(client=>client.from('staff_notes').select('id,inspection_id,author_id,body,created_at').in('inspection_id',ids).like('body',REVIEW_PREFIX+'%').order('created_at').limit(2000))
   .then(({data,error})=>{if(!active)return;if(error)throw error;setPickerNotes(data||[])})
   .catch(()=>{if(active)setPickerNotes([])});
  return()=>{active=false};
 },[access,activeIds,detailRefresh]);
 useEffect(()=>{if(access==='authorized')focusInspectionDetails(casePanel.current)},[access,inspection?.id,review?.id]);
 function resetCaseDraft(){setNote('');setState(current?.state||'');setEditOwner(current?.owner_id||'');setEditSupervisor(current?.supervisor_id||'');setEditDue('');setEditVersion(current?.version??null)}
 useEffect(resetCaseDraft,[current?.id]);
 useEffect(()=>{if(current)focusInspectionDetails(caseDetails.current)},[current?.id]);
 useEffect(()=>{let active=true;const issued=generation.current;
  if(!current||access!=='authorized'){historyCase.current=null;setHistory([]);setEvents([]);return}
  // Keep the shown history while polling refreshes the same case; clearing it on
  // every poll collapsed the panel and made the photo below jump in and out of view.
  if(historyCase.current!==current.id){historyCase.current=current.id;setHistory([]);setEvents([])}
  cloudClient().then(client=>Promise.all([
   client.from('corrective_action_history').select('*').eq('case_id',current.id).order('version'),
   client.from('corrective_action_events').select('id,case_id,version,kind,status,attempts,last_error,created_at').eq('case_id',current.id).order('created_at',{ascending:false})
  ])).then(values=>{if(!active||issued!==generation.current)return;if(values.some(r=>r.error))throw values.find(r=>r.error).error;setHistory(values[0].data||[]);setEvents(values[1].data||[])}).catch(e=>{if(active&&issued===generation.current)setError(e.message)});
  return()=>{active=false};
 },[current?.id,current?.version,detailRefresh,user.id,access]);

 async function task(action){if(saving.current)return;saving.current=true;setBusy(true);setError('');try{await action();await load();workspaceChanged()}catch(e){setError(e.message||'Corrective action request failed.')}finally{saving.current=false;setBusy(false)}}

 async function confirmDefectInline(){
  if(!inspection||inspection.archived_at||busy)return;
  await task(async()=>{
   const client=await cloudClient();
   const body=reviewBody('Reviewed','Reject',quickReviewNote.trim());
   const {error:insertError}=await client.from('staff_notes').insert({inspection_id:inspection.id,author_id:user.id,body});
   if(insertError)throw insertError;
   setQuickReviewNote('');
   await onReviewSaved?.(inspection.id);
  });
 }

 const name=id=>people.find(p=>p.user_id===id)?.display_name||'Former / unavailable staff';
 const currentStep=!inspection?1:creation.ready||creation.existingCaseId?3:2;
 const descLen=description.trim().length;

 return <section className="card case-workspace" ref={casePanel} tabIndex={-1} aria-label="Corrective Actions workspace">
  <div className="section-title">
   <div>
    <h2>Corrective Actions</h2>
    <p>Fix confirmed defects — assign a team member, set a deadline, and send email updates.</p>
   </div>
   <div className="button-row">
    {access==='authorized'&&cases.length>0&&!inspection&&<button type="button" className={composerOpen?'secondary':'primary'} onClick={()=>setComposerOpen(open=>!open)}>{composerOpen?'Hide new case':'New case'}</button>}
    <button type="button" className="secondary" disabled={busy} onClick={()=>task(load)}>Refresh cases</button>
   </div>
  </div>

  {error&&<div className="error" role="alert">{friendlyError(error)}</div>}
  {access==='checking'&&<p role="status">Checking your access…</p>}
  {access!=='checking'&&access!=='authorized'&&<p className="note">Sign in on the Staff workspace page and enter your security code. Then come back here.</p>}

  {access==='authorized'&&<>
   <div className="summary-strip case-summary-strip" role="group" aria-label="Case summary">
    <div className="summary-cell"><span className="summary-label">Open cases</span><div className="summary-value"><strong className="num">{metrics.open}</strong></div></div>
    <div className={'summary-cell'+(metrics.overdue?' case-cell-late':'')}><span className="summary-label">Overdue</span><div className="summary-value"><strong className="num">{metrics.overdue}</strong></div></div>
    <div className="summary-cell"><span className="summary-label">Done</span><div className="summary-value"><strong className="num">{metrics.resolved}</strong></div></div>
    <div className="summary-cell"><span className="summary-label">Average fix time</span><div className="summary-value"><strong className="num">{metrics.averageResolutionHours===null?'–':metrics.averageResolutionHours.toFixed(1)+' h'}</strong></div></div>
   </div>

   {cases.length>0&&<>
    <div className="section-title section-gap">
     <h3>Saved cases</h3>
     <div className="segmented case-filter" role="group" aria-label="Show cases">{caseGroups.map(([id,label,rule])=><button type="button" key={id} className={caseFilter===id?'on':''} aria-pressed={caseFilter===id} onClick={()=>setCaseFilter(id)}>{label} <span className="count">{cases.filter(rule).length}</span></button>)}</div>
    </div>
    <div className="table-wrap" data-tour={current?undefined:'case-update'}>
     <table className="stackable"><thead><tr><th>Case</th><th>Status</th><th>Owner</th><th>Priority</th><th>Due</th><th/></tr></thead><tbody>
      {shownCases.map(c=><tr key={c.id} className={c.id===selected?'selected-row':undefined}>
       <td data-label="Case"><strong>{c.id.slice(0,8)}</strong></td>
       <td data-label="Status"><span className={'case-state '+c.state.toLowerCase().replace(/\s+/g,'-')}>{c.state}</span>{late(c)&&<span className="case-state overdue">Overdue</span>}</td>
       <td data-label="Owner">{name(c.owner_id)}</td>
       <td data-label="Priority"><span className={'priority '+String(c.priority||'').toLowerCase()}>{c.priority||'Normal'}</span></td>
       <td data-label="Due">{when(c.due_at)}</td>
       <td className="row-action"><button type="button" className="text-button" aria-label={'Details for case '+c.id.slice(0,8)} onClick={()=>setSelected(c.id)}>Details</button></td>
      </tr>)}
     </tbody></table>
     {!shownCases.length&&<p className="caption">No cases in this group. Choose All to see every case.</p>}
    </div>
   </>}

   {current&&<div className="case-detail-panel" data-tour="case-update" ref={caseDetails} tabIndex={-1} aria-label="Corrective action case details">
    <div className="section-title">
     <div>
      <h3>Case #{current.id.slice(0,8)} · {current.state}</h3>
      <p className="caption">Owner: {name(current.owner_id)} · Supervisor: {name(current.supervisor_id)} · Due: {when(current.due_at)}</p>
     </div>
     <div className="button-row">
      <button type="button" className="secondary" onClick={()=>onEvidence?.(current.inspection_id)}>Open photo and review</button>
      <button type="button" className="text-button" onClick={()=>setSelected('')}>Close details</button>
     </div>
    </div>
    <p className="case-description">{current.description}</p>
    <p className="caption">Person responsible: {name(current.owner_id)} · Supervisor: {name(current.supervisor_id)} · Confirmed by: {name(current.confirmed_by)}</p>
    {nextCaseStates(current.state).length>0&&!canEdit&&<p className="note">Only the person responsible, the supervisor or a Developer can update this case.</p>}
    {!nextCaseStates(current.state).length&&<p className="note">This case is {current.state.toLowerCase()}. You can read it but not change it.</p>}
    {editConflict&&canEdit&&<p className="note" role="status">Someone changed this case while you were typing. Your text is kept but not saved. Copy it, then load the latest case. <button type="button" className="secondary" disabled={busy} onClick={()=>{resetCaseDraft();setError('')}}>Load latest case and replace draft</button></p>}
    {nextCaseStates(current.state).length>0&&canEdit&&<form className="case-form" onSubmit={e=>{e.preventDefault();task(async()=>{
     if(editConflict)throw new Error('The case changed. Load the latest case before saving.');
     const client=await cloudClient();const version=await caseRpc(client,'defectrag_update_corrective_action',{p_id:current.id,p_version:editVersion,p_state:state,p_note:note,p_owner:editOwner,p_supervisor:editSupervisor,p_due:editDue?new Date(editDue).toISOString():null});setEditVersion(version);setNote('');setEditDue('');
    })}}>
     <div className="case-form-grid">
      <label className="field">Case status<select disabled={busy||editConflict} value={state} onChange={e=>setState(e.target.value)}>{nextCaseStates(current.state).map(s=><option key={s}>{s}</option>)}</select></label>
      <label className="field">Person responsible<select disabled={busy||editConflict} required value={editOwner} onChange={e=>setEditOwner(e.target.value)}><option value="">Choose a person</option>{people.map(p=><option key={p.user_id} value={p.user_id}>{p.display_name}</option>)}</select></label>
      <label className="field">Supervisor<select disabled={busy||editConflict} required value={editSupervisor} onChange={e=>setEditSupervisor(e.target.value)}><option value="">Choose a person</option>{people.map(p=><option key={p.user_id} value={p.user_id}>{p.display_name}</option>)}</select></label>
     </div>
     {dueField({legend:'New deadline (optional)',prefix:'New due ',value:editDue,time:editDueTime,setValue:setEditDue,setTime:setEditDueTime,disabled:busy||editConflict,keep:'The deadline stays: '+describeDue(localValue(current.due_at))+'.'})}
     <label className="field">What changed or was fixed?<textarea disabled={busy} required minLength={3} maxLength={2000} placeholder="Write a short progress note before saving…" value={note} onInput={e=>setNote(e.target.value)} onChange={e=>setNote(e.target.value)}/></label>
     <button className="primary" disabled={busy||!state||editConflict}>Save case update</button>
    </form>}
    <div className="case-logs-grid">
     <details open className="case-log-box"><summary>Status history ({history.length})</summary>
      {history.map(h=><p key={h.id}><strong>{h.state}</strong> · {name(h.actor_id)} · {when(h.created_at)}<br/>{h.note}{h.snapshot&&<small><br/>Owner: {name(h.snapshot.owner_id)} · Supervisor: {name(h.snapshot.supervisor_id)} · Due: {when(h.snapshot.due_at)}</small>}</p>)}
     </details>
     <details className="case-log-box"><summary>Email delivery ({events.length})</summary>
      <p className="caption">Emails go to the supervisor, with a copy to the person responsible. The case stays saved even if an email needs retrying.</p>
      {!events.length&&<p className="caption">No emails recorded for this case yet.</p>}
      {events.map(e=><p key={e.id}>{eventLabel(e.kind)} · {deliveryLabel(e.status)} · attempts {e.attempts}{e.last_error?' · '+friendlyError(e.last_error):''}</p>)}
     </details>
    </div>
   </div>}

   {showComposer&&<div className="case-composer">
    <div className="section-title">
     <div>
      <h3>Create a new case</h3>
      <p className="caption">Pick a shared inspection, confirm the defect, then assign who fixes it.</p>
     </div>
    </div>

    <ol className="stepper" aria-label="Steps to create a case">{['Pick an inspection','Confirm the defect','Assign & notify'].map((label,i)=><li key={label} className={i+1<currentStep?'done':i+1===currentStep?'now':''} aria-current={i+1===currentStep?'step':undefined}><b>{i+1<currentStep?'✓':i+1}</b>{label}</li>)}</ol>

    {onSelectInspection&&<label className="field">Team inspection
     <select value={inspection?.id||''} disabled={busy||inspectionLoading} onChange={e=>onSelectInspection(e.target.value)}>
      <option value="">Pick an inspection</option>
      {pickerRows.map(({row,status})=><option key={row.id} value={row.id}>{productLabel(row.payload?.category)} · {new Date(row.created_at).toLocaleString()} · {row.id.slice(0,8)} — {status.label}</option>)}
     </select>
    </label>}
    {onSelectInspection&&activeInspections.length>0&&<p className="caption">{readyCount?`${readyCount} inspection${readyCount>1?'s are':' is'} ready, listed first.`:'None are ready yet. Pick one below and confirm the defect in step 2.'}</p>}
    {onSelectInspection&&!activeInspections.length&&<p className="note">No shared Team inspections yet. Inspect a photo first, then click “Share with team” so it appears here.</p>}

    <div className={'case-step '+(creation.ready?'ready':'blocked')}>
     <strong>{creation.ready?'Ready to assign':!inspection?'Step 1: pick an inspection':creation.existingCaseId?'This inspection already has a case':creation.needsReview?'Step 2: save a defect review':'Not available yet'}</strong>
     <p id="case-creation-guidance" role="status">{creation.reason}</p>
     {inspection&&!inspection.archived_at&&!inspectionLoading&&creation.needsReview&&<div className="inline-confirm">
      <input aria-label="Optional defect confirmation note" maxLength={500} disabled={busy} placeholder="Optional note (e.g. crack on top edge)…" value={quickReviewNote} onChange={e=>setQuickReviewNote(e.target.value)}/>
      <div className="button-row">
       <button type="button" className="primary" disabled={busy} onClick={confirmDefectInline}>{busy?'Confirming…':'Confirm defect now'}</button>
       <button type="button" className="secondary" disabled={busy} onClick={()=>onEvidence?.(inspection.id)}>Open the review</button>
      </div>
     </div>}
     {inspection&&!inspection.archived_at&&!inspectionLoading&&!creation.needsReview&&<div className="button-row">
      <button type="button" className="secondary" disabled={busy} onClick={()=>onEvidence?.(inspection.id)}>Open photo and review</button>
      {creation.existingCaseId&&<button type="button" className="secondary" onClick={()=>setSelected(creation.existingCaseId)}>Open existing case</button>}
     </div>}
    </div>

    {!people.length&&<p className="note">No active Staff to assign. Press Refresh cases, or ask the administrator.</p>}

    <form className="case-form" data-tour="case" aria-label="Assign corrective action" aria-describedby="case-creation-guidance case-submit-guidance" onSubmit={e=>{e.preventDefault();if(creationBlocked||busy||saving.current)return;return task(async()=>{
     const client=await cloudClient();const id=await caseRpc(client,'defectrag_create_corrective_action',{p_inspection:inspection.id,p_review:creation.review.id,p_confirmed:confirmed,p_owner:owner,p_supervisor:supervisor,p_priority:priority,p_description:description,p_due:new Date(due).toISOString()});setSelected(id);setDescription('');setConfirmed(false);setComposerOpen(false);
    })}}>
     <label className="field">What needs fixing? <span>{descLen<10?`${10-descLen} more characters needed`:'ready'}</span>
      <textarea disabled={busy} required minLength={10} maxLength={2000} placeholder="Describe the defect and what needs to be fixed…" value={description} onInput={e=>setDescription(e.target.value)} onChange={e=>setDescription(e.target.value)}/>
     </label>
     <div className="case-form-grid">
      <label className="field">Person responsible <span>copied on email</span><select disabled={busy} required value={owner} onChange={e=>setOwner(e.target.value)}><option value="">Choose a person</option>{people.map(p=><option key={p.user_id} value={p.user_id}>{p.display_name}</option>)}</select></label>
      <label className="field">Supervisor <span>receives case email</span><select disabled={busy} required value={supervisor} onChange={e=>setSupervisor(e.target.value)}><option value="">Choose a person</option>{people.map(p=><option key={p.user_id} value={p.user_id}>{p.display_name}</option>)}</select></label>
      <label className="field">Priority<select disabled={busy} value={priority} onChange={e=>setPriority(e.target.value)}>{['Low','Normal','High','Critical'].map(p=><option key={p}>{p}</option>)}</select></label>
     </div>
     {dueField({legend:'Due date and time',prefix:'Due ',value:due,time:dueTime,setValue:setDue,setTime:setDueTime,disabled:busy,required:true})}
     <p className="caption">When email is switched on, saving a case emails the supervisor and copies the person responsible. See “Email delivery” in the case details.</p>
     <label className={'consent-check'+(creation.ready?'':' locked')}><input type="checkbox" disabled={busy||!creation.ready} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>I confirm Staff found a real defect that needs fixing.{!creation.ready&&<small>Finish steps 1 and 2 first.</small>}</span></label>
     <div className="case-submit-row">
      <button className="primary" disabled={busy||!!creationBlocked}>Create corrective action</button>
      <p className="caption" id="case-submit-guidance" role="status">{creationBlocked?creationBlocked:'Ready to save and notify.'}</p>
     </div>
    </form>
   </div>}

   {!cases.length&&<p className="caption section-gap" data-tour={current?undefined:'case-update'}>No saved cases yet. Create your first case above.</p>}
  </>}
 </section>;
}
