import React, { useEffect, useState, useRef, lazy, Suspense } from 'react';

import { createRoot } from 'react-dom/client';

import { Moon, Sun, Plus, LayoutDashboard, ScanLine, Layers, History, Bell, BookOpen, ArrowUpRight, ArrowRight, Upload, Check, ShieldCheck, X, LoaderCircle, FileText, MessageSquare, CircleHelp, Download, Search, ClipboardCheck, UserCircle, CheckCheck, Menu } from 'lucide-react';

import '@fontsource-variable/geist';
import './figtree.css';
import './tokens.css';
import './style.css';
import './theme.css';
import './design.css';
import './comfort.css';
import './bento.css';
import LiquidTabSwitcher from './LiquidTabSwitcher.jsx';
import {
 formatGroupedCode,
 normalizeFlexibleInput,
 navigationDirection,
} from './microInteractions.mjs';
import ActivityChart from './ActivityChart.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import {readEnvelope} from './http.mjs';
import {recordIssue,build as appBuild} from './diagnostics.mjs';
import {initialTheme,applyTheme} from './theme.mjs';
import {initialTextSize,applyTextSize,stepTextSize,TEXT_SIZES} from './textSize.mjs';
import {overviewCards,dailyActivity,overviewTabs,overviewRows} from './overview.mjs';
import InspectionViewer from './InspectionViewer.jsx';
import ReferencePhotos from './ReferencePhotos.jsx';
import VisualTriage from './VisualTriage.jsx';
import StaffHelp from './StaffHelp.jsx';
import Tutorial from './Tutorial.jsx';
import TutorialCoach from './TutorialCoach.jsx';
import {practiceActive,practiceApi,practiceRequest,startPracticeMode,stopPracticeMode} from './practice.mjs';
import practiceOriginal from './practiceAssets/candle-original.jpg';
import practiceHeatmap from './practiceAssets/candle-heatmap.jpg';
import {tutorialSeen,rememberTutorial,newPractice,practiceReducer,tutorialSteps} from './tutorial.mjs';
import {resultLabel,answerLabel,friendlyError,productLabels} from './userLanguage.mjs';
import ArchiveDialog from './ArchiveDialog.jsx';
import {workspaceChanged,cloudClient,cloudConfigured} from './cloud.js';
import {accountSummary,loadAccount} from './account.mjs';
import InspectionAction from './InspectionAction.jsx';
import InspectionDraft from './InspectionDraft.jsx';
import {filterInspectionRows} from './inspectionUX.mjs';
import {inspectionReadiness,loadInspectionAccess} from './inspectionReadiness.mjs';
import {workspaceRefreshGate,readRefreshSections} from './workspaceRefresh.mjs';
import RefreshNotice from './RefreshNotice.jsx';
import LocalSyncPanel from './LocalSyncPanel.jsx';
import PublicDemoNotice from './PublicDemoNotice.jsx';
import {publicDemoAvailable} from './publicDemo.mjs';
import {configureLocalSync,localSyncEnabled,localSyncRequest} from './localSync.mjs';
import ReviewForm from './ReviewForm.jsx';
import WorkspaceShare from './WorkspaceShare.jsx';
import {sharedAssistantAvailable} from './teamNavigation.mjs';
import {activeWorkspace,configureWorkspace,personalEnabled,setWorkspace,startPolling} from './workspace.mjs';
import CommunityGallery,{PublishGalleryPanel} from './CommunityGallery.jsx';
import {createRequestScope,newBatch,continueBatch,batchView} from './workflow.mjs';
import {batchOwner,checkpointBatch,restoreBatch} from './batchCheckpoint.js';
const TeamWorkspace=lazy(()=>import('./TeamWorkspace.jsx'));

import { SHOWCASE, assetUrl, showcaseApi } from './showcase.js';




const url=assetUrl;

const labels=productLabels;

const navGroups=[['',['overview','inspect','batch','history']],['Review',['alerts','cases','team']],['Workspace',['gallery','recovery','about']]];
const nav=[['overview','Overview',LayoutDashboard],['inspect','Image inspection',ScanLine],...(!SHOWCASE?[['batch','Batch inspection',Layers]]:[]),['history','Inspection history',History],['alerts','Review alerts',Bell],...(!SHOWCASE?[['cases','Corrective Actions',ClipboardCheck]]:[]),...(!SHOWCASE?[['gallery','Community gallery',ScanLine]]:[]),...(!SHOWCASE?[['team','Staff workspace',Layers]]:[]),...(!SHOWCASE?[['recovery','Archived inspections',History]]:[]),['about','Help',BookOpen]];

const displayBatch=b=>!b?'Individual':SHOWCASE&&b==='Verified VisA examples'?'Sample batch':b;

function safeHttpsUrl(value){
 try{
  const parsed=new URL(String(value||''));
  return parsed.protocol==='https:'?parsed.href:'';
 }catch{
  return '';
 }
}

function pageFromLocation(fallback='overview'){
 const hash=location.hash.slice(1);
 if(/(?:^|&)(access_token|error_description|type)=/.test(hash)||new URLSearchParams(location.search).has('code'))return 'team';
 return nav.some(n=>n[0]===hash)?hash:fallback;
}

const number=(v,d=3)=>typeof v==='number'?v.toFixed(d):'—';

const percent=v=>typeof v==='number'?(v*100).toFixed(1)+'%':'—';

const date=v=>v?new Date(v).toLocaleString():'';

async function request(path,options={}) {
 if(practiceActive())return practiceRequest(path,options);
 if(localSyncEnabled())return localSyncRequest(url(path),options,await cloudClient(),activeWorkspace());
 return fetch(url(path),options)
}

async function api(path,options={}) {

  if(SHOWCASE) return showcaseApi(path,options);
  // Guided practice answers from its in-memory lesson store, never the server.
  if(practiceActive()) return practiceApi(path,options);

  let response;
  try{response=await request(path,options)}
  catch(error){recordIssue('network',error?.message||'Request failed',{path});throw error}
  return readEnvelope(response,path);

}

// Builds the page content as a child of ErrorBoundary. Inline JSX runs in its parent,
// so without this a bad value would crash App itself instead of only the page.
function PageBody({render}){return render()}

 function Badge({value}) {return <span className={'badge '+value?.toLowerCase()}><i/>{resultLabel(value)}</span>}

function BackgroundPlating(){
 const lines=[];
 for(let row=0;row<18;row+=1){
  const y=40+row*54;
  const amp=56+Math.sin(row*0.45)*28;
  lines.push(<path key={row} d={`M -80 ${y} C 340 ${y-amp}, 740 ${y+amp}, 1520 ${y-amp*0.65}`} fill="none" stroke="currentColor" strokeWidth={row%3===0?2.1:1.5} strokeLinecap="round" strokeDasharray="1 15" opacity={0.35+(row%5)*0.12}/>);
 }
 return <div className="shadow-wind" aria-hidden="true"><svg className="plating-svg" viewBox="0 0 1440 960" preserveAspectRatio="xMidYMid slice">{lines}</svg></div>;
}

function AnimatedTitle({text}){
 return <h1 className="ts-title" aria-label={text}>{Array.from(String(text||'')).map((ch,index)=><span key={index} aria-hidden="true" className={'kinetic-char'+(ch===' '?' is-space':'')} style={{'--ci':index}}>{ch===' '?'\u00A0':ch}</span>)}</h1>;
}

function Empty({children}) {return <div className="empty"><ScanLine size={30}/><p>{children}</p></div>}

 // Small bundled thumbnails load at once; the full sample is fetched only when chosen.
 // Under assets/: the Space serves only /assets/* besides the entry files.
 const sampleThumb=s=>'./assets/sample-thumbs/'+s.name+'.jpg';
 function ProgressiveImage({src,fallbackSrc,alt,className=''}){
  const [loaded,setLoaded]=useState(false);
  const imgRef=useRef(null);
  useEffect(()=>{if(imgRef.current?.complete&&imgRef.current.naturalWidth>0)setLoaded(true)},[src]);
  return <div className="prog-img-wrap"><img ref={imgRef} className={'prog-img'+(loaded?' is-loaded':'')+(className?' '+className:'')} src={src} loading="lazy" decoding="async" alt={alt} onLoad={()=>setLoaded(true)} onError={e=>{if(fallbackSrc&&!e.currentTarget.dataset.fallback){e.currentTarget.dataset.fallback='1';e.currentTarget.src=fallbackSrc}else setLoaded(true)}}/></div>;
 }
 function Gallery({samples,busy,onChoose,className='gallery'}){return <div className={className}>{samples.map(s=><button className="sample" key={s.name} disabled={busy} onClick={()=>onChoose(s)}><ProgressiveImage src={sampleThumb(s)} fallbackSrc={url(s.url)} alt={labels[s.category]+' sample photo'}/><div><strong>{labels[s.category]}</strong><span>{s.name.endsWith('_good')?'Normal sample':'Unusual sample'}</span></div></button>)}</div>}

 function Filters({filter,setFilter,stats,filteredCount,onClear}){return <div className="filters"><Search size={17}/><select aria-label="Filter category" value={filter.category} onChange={e=>setFilter({...filter,category:e.target.value})}><option value="">All products</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><select aria-label="Filter result" value={filter.verdict} onChange={e=>setFilter({...filter,verdict:e.target.value})}><option value="">All results</option>{['Good','Anomalous','Uncertain'].map(v=><option key={v} value={v}>{resultLabel(v)}</option>)}</select><select aria-label="Filter batch" value={filter.batch} onChange={e=>setFilter({...filter,batch:e.target.value})}><option value="">All batches</option>{stats.batches.filter(b=>b.batch).map(b=><option key={b.batch} value={b.batch}>{displayBatch(b.batch)}</option>)}</select><button className="text-button" onClick={()=>{if(onClear)onClear();else setFilter({category:'',verdict:'',batch:''})}}>Clear filters</button><span>{filteredCount} {filteredCount===1?'record':'records'} shown</span></div>}

 function Table({rows=[],emptyMessage,hasRecords,onOpen,reviewMode=false}){return rows.length?<div className="table-wrap edge-fade-x"><table className="stackable"><thead><tr><th>Inspection / time</th><th>Product</th><th>Batch</th><th>Result</th><th>Score / review limit</th><th/></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td data-label="Inspection"><strong className="grouped-code">{formatGroupedCode(r.id,8)}</strong><small>{date(r.created_at)}</small></td><td data-label="Product">{labels[r.category]}</td><td data-label="Batch">{displayBatch(r.batch)}</td><td data-label="Result"><Badge value={r.verdict}/></td><td data-label="Score / limit">{number(r.score)} <span className="muted">/ {number(r.threshold)}</span></td><td className="row-action"><button className={reviewMode?"text-button":"secondary row-open-btn"} aria-label={(reviewMode?'Review shared inspection ':'Open inspection ')+r.id.slice(0,8)} onClick={()=>onOpen(r)}>{reviewMode?'Review':'Open'}</button></td></tr>)}</tbody></table></div>:<Empty>{emptyMessage||(hasRecords?'No inspections match these filters. Clear the filters to see saved records.':'No inspections yet. Add an image to start your inspection log.')}</Empty>}

function App(){

 const [page,setPage]=useState(()=>pageFromLocation());
 const [navDir,setNavDir]=useState('forward');
 const navOrder=nav.map(item=>item[0]);
 const [undoAction,setUndoAction]=useState(null);
 const [batchTouched,setBatchTouched]=useState(false);
 const [questionTouched,setQuestionTouched]=useState(false);
 function showUndoNotice(message,restore){
  setNotice(message);
  setUndoAction({label:'Undo',run:()=>{restore();setUndoAction(null);setNotice('')}});
 }
 function clearFiltersWithUndo(){
  const previous={...filter};
  if(!previous.category&&!previous.verdict&&!previous.batch)return;
  setFilter({category:'',verdict:'',batch:''});
  showUndoNotice('Filters cleared.',()=>setFilter(previous));
 }
 function clearFilesWithUndo(){
  const previousFiles=[...files];
  if(!previousFiles.length)return;
  resetInspection();setBatchResult(null);setBatchJob(null);batchSelection.current=null;setFiles([]);
  showUndoNotice(previousFiles.length>1?'Selected photos cleared.':'Selected photo cleared.',()=>setFiles(previousFiles));
 }
 const [theme,setTheme]=useState(initialTheme);
 useEffect(()=>applyTheme(theme),[theme]);
 const [textSize,setTextSize]=useState(initialTextSize);
 useEffect(()=>{applyTextSize(textSize)},[textSize]);
 const [chartDays,setChartDays]=useState(30),[overviewTab,setOverviewTab]=useState('recent');
 const [tutorialOpen,setTutorialOpen]=useState(false);
 const tutorialPrompted=useRef(false),tutorialReturn=useRef('overview');
 const [practice,setPractice]=useState(newPractice);
 const practiceRunning=tutorialOpen&&practice.started;
 function closeTutorial(){
  try{rememberTutorial(window.localStorage)}catch{rememberTutorial(null)}
  const wasRunning=practice.started;
  setTutorialOpen(false);setPractice(newPractice());
  if(wasRunning){stopPracticeMode();clearLessonState();go(tutorialReturn.current)}
 }
 // Practice and real work never share on-screen state: clear it on entry and exit.
 function clearLessonState(){
  refreshContext.current.invalidate();clearWorkspace();resetInspection();setFiles([]);setCategory('');setBatch('');
  setBatchJob(null);setBatchResult(null);batchSelection.current=null;setSharedSelectionId(null);setNotice('');
  metadataLoaded.current=false;setInspectionAccess({state:'checking'});setWorkspaceBlock(null);
 }
 function startPractice(){
  if(busy||ragBusy||recordLoading)return;
  tutorialReturn.current=page;
  startPracticeMode({assets:{original:practiceOriginal,heatmap:practiceHeatmap},metadata:{samples,evaluation},onEvent:practiceAction});
  clearLessonState();setWorkspace('personal');setWorkspaceState('personal');
  setPractice(practiceReducer(newPractice(),{type:'start'}));go('inspect');
 }
 function practiceAction(action){setPractice(previous=>practiceReducer(previous,action))}
 const [archived,setArchived]=useState([]),[archiveOpen,setArchiveOpen]=useState(false),[archiveBusy,setArchiveBusy]=useState(false),[sharing,setSharing]=useState(false),[notice,setNotice]=useState('');

 const [health,setHealth]=useState(null),[stats,setStats]=useState({total:0,counts:{},batches:[]}),[samples,setSamples]=useState([]),[records,setRecords]=useState([]),[alerts,setAlerts]=useState([]),[evaluation,setEvaluation]=useState(null);

 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[ragBusy,setRagBusy]=useState(false),[result,setResult]=useState(null),[messages,setMessages]=useState([]);

 const [category,setCategory]=useState(''),[batch,setBatch]=useState(''),[files,setFiles]=useState([]),[preview,setPreview]=useState(''),[filter,setFilter]=useState({category:'',verdict:'',batch:''}),[question,setQuestion]=useState(''),[heatmap,setHeatmap]=useState(true),[batchResult,setBatchResult]=useState(null);

 const context=useRef(createRequestScope()),refreshContext=useRef(createRequestScope()),refreshPoll=useRef(null);
 const singleSubmission=useRef(null),artifactRefresh=useRef(0);
 const batchIdentity=useRef(null),batchLoad=useRef(0),metadataLoaded=useRef(false),batchSelection=useRef(null);
 const [signedIn,setSignedIn]=useState(false);
 const [sharedSelectionId,setSharedSelectionId]=useState(null);
 const [workspace,setWorkspaceState]=useState('personal'),[workspaceStatus,setWorkspaceStatus]=useState(null),[sync,setSync]=useState({state:'refreshing'});
 function clearWorkspace(){refreshContext.current.invalidate();setRecords([]);setAlerts([]);setArchived([]);setStats({total:0,counts:{},batches:[]});setWorkspaceStatus(null);setSectionErrors(previous=>previous.filter(name=>['Connection','Samples','Product checks'].includes(name)))}
 function changeWorkspace(value){
  const keepDraft=workspace==='team'&&value==='personal'&&!busy&&!ragBusy&&!recordLoading;
  setWorkspace(value);setWorkspaceState(value);clearWorkspace();resetInspection();
  if(!keepDraft)setFiles([]);
  setFilter({category:'',verdict:'',batch:''});
 }
 function switchToPersonalWorkspace(){if(busy||ragBusy||recordLoading)return;changeWorkspace('personal')}
 function openSharedReview(row){setSharedSelectionId(row.id);go('team')}
 function openCorrectiveActions(row){setSharedSelectionId(row?.id||null);go('cases')}
 function chooseTeamInspection(){setSharedSelectionId(null);go('team')}
 function openTeamRecord(row){if(health?.personal_workspace_enabled)changeWorkspace('team');openRecord({...row.payload,id:row.id,storage:'supabase',workspace:'team'})}
 const [batchJob,setBatchJob]=useState(null),[batchWarning,setBatchWarning]=useState('');
 const [sectionErrors,setSectionErrors]=useState([]),[review,setReview]=useState(null),[recordLoading,setRecordLoading]=useState(false);
 const resultHeading=useRef(null);
 useEffect(()=>{
  const ready=page==='inspect'&&result||page==='batch'&&batchResult;
  if(typeof document!=='undefined'&&document.activeElement?.closest?.('.lt-dock'))return;
  if(ready&&!busy&&!recordLoading){resultHeading.current?.focus({preventScroll:true});const rect=resultHeading.current?.getBoundingClientRect?.();if(!rect||rect.top<0||rect.top>window.innerHeight*0.75)resultHeading.current?.scrollIntoView({block:'start',behavior:'instant'})}
 },[page,result?.id,batchResult?.records?.length,busy,recordLoading,practiceRunning]);
 const [inspectionAccess,setInspectionAccess]=useState({state:'checking'}),[workspaceBlock,setWorkspaceBlock]=useState(null);
 const [localSyncStatus,setLocalSyncStatus]=useState(null);
 const [account,setAccount]=useState(null);
 useEffect(()=>{
  if(SHOWCASE||practiceRunning||!cloudConfigured()){setAccount(null);return}
  let alive=true;
  const load=()=>cloudClient().then(loadAccount).then(value=>{if(alive)setAccount(value)}).catch(()=>{if(alive)setAccount(null)});
  load();window.addEventListener('defectrag-auth-change',load);
  return()=>{alive=false;window.removeEventListener('defectrag-auth-change',load)};
 },[practiceRunning]);
 const who=accountSummary(account);
 const [seenAll,setSeenAll]=useState({phase:'idle',done:0,total:0});
 const [menuOpen,setMenuOpen]=useState(false);
 useEffect(()=>{if(!menuOpen)return;const close=e=>{if(e.key==='Escape')setMenuOpen(false)};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[menuOpen]);
 // Row buttons (mark as seen, restore) run once per press: a second press while
 // the first is still saving is ignored, and the button says it is working.
 const [pending,setPending]=useState({}),pendingKeys=useRef(new Set());
 async function once(key,action){
  if(pendingKeys.current.has(key))return;
  pendingKeys.current.add(key);setPending(v=>({...v,[key]:true}));setError('');
  try{await action()}catch(e){setError(e.message)}
  finally{pendingKeys.current.delete(key);setPending(v=>{const next={...v};delete next[key];return next})}
 }
 function acknowledgeOne(id){return once('ack:'+id,async()=>{await api('/api/alerts/'+id+'/acknowledge',{method:'POST'});setAlerts(list=>list.map(a=>a.id===id?{...a,acknowledged:a.acknowledged||1}:a));workspaceChanged()})}
 function restoreOne(id){return once('restore:'+id,async()=>{await api('/api/history/restore',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:[id]})});setArchived(list=>list.filter(r=>r.id!==id));setNotice('Inspection restored to active history.');workspaceChanged()})}
 const unseenCount=alerts.filter(a=>!a.acknowledged).length;
 // A confirm prompt must not outlive the alerts it was about.
 useEffect(()=>{if(seenAll.phase==='confirm'&&unseenCount<2)setSeenAll({phase:'idle',done:0,total:0})},[unseenCount,seenAll.phase]);
 // Practice tour is opt-in from Overview so the workspace is immediately usable on first load.
 const showcaseAutoOpened=useRef(false);
 useEffect(()=>{
  if(!SHOWCASE||page!=='inspect'||result||recordLoading||!records.length||showcaseAutoOpened.current)return;
  showcaseAutoOpened.current=true;
  const first=records.find(r=>r.verdict==='Anomalous')||records[0];
  if(first)openRecord(first);
 },[page,result,recordLoading,records.length]);
 function currentReadiness(multiple=false,retry=false){
  const continuing=multiple&&batchJob&&batchSelection.current===files&&batchJob.category===category&&batchJob.batch===batch.trim();
  return inspectionReadiness({health,workspace,access:inspectionAccess,files,categoryValid:Boolean(labels[category]),batch:multiple?batch:'',knownBatches:[...stats.batches,...archived],multiple,retry:retry||Boolean(continuing),busy,ragBusy,recordLoading,offline:sync.state==='offline',connectionFailed:sectionErrors.includes('Connection')});
 }
 const go=p=>{setNavDir(navigationDirection(navOrder,page,p));setPage(p);location.hash=p;setError('');setNotice('');setUndoAction(null);setMenuOpen(false);setSeenAll(v=>v.phase==='working'?v:{phase:'idle',done:0,total:0})};
 function openPublicDemo(){
  if(!publicDemoAvailable(health,inspectionAccess))return;
  switchToPersonalWorkspace();go('inspect');
 }
 function resetInspection(){
  context.current.invalidate();setBusy(false);setRagBusy(false);setRecordLoading(false);
  setResult(null);setMessages([]);setReview(null);setQuestion('');
  return context.current.capture();
 }
 async function refresh(full=false){
  refreshContext.current.invalidate();const current=refreshContext.current.capture();
  let settings=health;
  // Resolve the public routing configuration before any private request.
  // On first load activeWorkspace otherwise defaults to the legacy Team route.
  if(full||!settings){
   const metadata=[['Connection','/api/health',value=>{settings=value;setHealth(value)}],['Samples','/api/samples',setSamples],['Product checks','/api/evaluation',setEvaluation]];
   const read=await readRefreshSections(metadata,api,current);if(!read)return false;
   read.apply();
   const failed=read.failures.map(row=>row.name);
   setSectionErrors(previous=>[...previous.filter(name=>!metadata.some(row=>row[0]===name)),...failed]);
   metadataLoaded.current=!failed.length;
   if(failed.includes('Connection'))throw new Error('The inspection service could not be reached.');
   const changed=Boolean(settings.personal_workspace_enabled)!==personalEnabled();
   configureLocalSync(settings.local_sync_enabled);
   configureWorkspace(settings.personal_workspace_enabled);setWorkspaceState(activeWorkspace());
   if(changed){clearWorkspace();setSectionErrors(failed);return false}
  }
  let access={state:'not_required'};
  if(!SHOWCASE&&(settings?.mode==='cloud_session_workspace'||settings?.local_sync_enabled)&&settings.auth_workflow_enabled){
   try{access=await loadInspectionAccess(await cloudClient())}catch{access={state:'unavailable'}}
   if(!current())return false;
  }
  setInspectionAccess(access);
  const block=SHOWCASE?null:workspaceRefreshGate(settings,access,activeWorkspace());
  setWorkspaceBlock(block);
  if(block){
   clearWorkspace();resetInspection();setLocalSyncStatus(null);
   return {state:'blocked',reason:block.reason};
  }
  if(settings?.local_sync_enabled&&access.state==='authorized'&&activeWorkspace()==='personal'){
   try{const value=await api('/api/local-sync/run',{method:'POST'});if(!current())return false;setLocalSyncStatus(value)}
   catch{if(!current())return false;setLocalSyncStatus({state:'unavailable',message:'Cloud synchronization could not be confirmed. Local records remain saved.'})}
  }
  const requests=[['Overview','/api/stats',setStats],['History','/api/inspections?limit=500',setRecords],['Alerts','/api/alerts',setAlerts],['Recovery','/api/archives',setArchived]];
  if(!SHOWCASE&&(settings?.mode==='cloud_session_workspace'||settings?.local_sync_enabled))requests.push(['Workspace','/api/workspace',setWorkspaceStatus]);
  if(page==='inspect'&&result&&!SHOWCASE&&!busy&&!ragBusy){
   requests.push(['Selected conversation','/api/inspections/'+result.id+'/messages',setMessages],['Selected review','/api/inspections/'+result.id+'/reviews',value=>setReview(value.at(-1)||null)]);
   if(Date.now()-artifactRefresh.current>8*60*1000)requests.push(['Selected images','/api/inspections/'+result.id,value=>{artifactRefresh.current=Date.now();setResult(value)}]);
  }
  const read=await readRefreshSections(requests,api,current);if(!read)return false;
  if(read.failures.some(row=>[401,403].includes(row.status))){
   // Permission may have changed since the posture check. Never retain private
   // records or silently retry under an anonymous identity after a denial.
   clearWorkspace();resetInspection();setInspectionAccess({state:'denied'});setLocalSyncStatus(null);
   const denied={reason:'Workspace access was denied or the session expired. Open Staff workspace to check sign-in and authenticator verification.',action:'account'};
   setWorkspaceBlock(denied);return {state:'blocked',reason:denied.reason};
  }
  read.apply();
  setSectionErrors(previous=>[...previous.filter(name=>!requests.some(row=>row[0]===name)),...read.failures.map(row=>row.name)]);
  if(read.failures.length||!metadataLoaded.current)throw new Error('Some workspace data could not synchronize.');
 }
 function retryRefresh(){metadataLoaded.current=false;refreshPoll.current?.refresh()}
 async function resolveLocalConflict(inspection_id,choice){
  const current=refreshContext.current.capture();
  const value=await api('/api/local-sync/resolve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({inspection_id,choice})});
  if(current()){setLocalSyncStatus(value);retryRefresh()}
 }
 // One button for every unseen alert. Sends the same request the per-row button uses,
 // a few at a time, and reports exactly how many could not be saved.
 async function markAllSeen(){
  if(seenAll.phase==='working')return;
  const ids=alerts.filter(a=>!a.acknowledged).map(a=>a.id);
  if(!ids.length){setSeenAll({phase:'idle',done:0,total:0});return}
  setSeenAll({phase:'working',done:0,total:ids.length});setError('');
  let failed=0,done=0;
  try{
   for(let i=0;i<ids.length;i+=5){
    const part=ids.slice(i,i+5);
    const results=await Promise.allSettled(part.map(id=>api('/api/alerts/'+id+'/acknowledge',{method:'POST'})));
    failed+=results.filter(r=>r.status==='rejected').length;done+=part.length;
    setSeenAll({phase:'working',done,total:ids.length});
   }
  }finally{
   setSeenAll({phase:'idle',done:0,total:0});
   workspaceChanged();await refresh().catch(()=>{});
  }
  if(failed)setError(failed+' of '+ids.length+' alerts could not be marked. Press the button again to retry.');
  else setNotice(ids.length+(ids.length===1?' alert':' alerts')+' marked as seen.');
 }
 async function importLocalHistory(ids){
  const current=refreshContext.current.capture();
  const result=await api('/api/local-sync/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids,confirmation:'IMPORT_PRIVATE'})});
  if(current()){setLocalSyncStatus(result.status);retryRefresh()}
 }
 async function downloadLocalBackup(id){
  const current=refreshContext.current.capture();
  try{const backup=await api('/api/local-sync/backups/'+id);if(!current())return;
   const href=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));
   const link=document.createElement('a');link.href=href;link.download='defectrag-private-recovery-'+id+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(href),1000);
  }catch{if(current())setError('Recovery backup could not be downloaded. Verify account access and retry.')}
 }
 async function loadBatch(){
  if(SHOWCASE)return;
  const generation=++batchLoad.current,current=context.current.capture();
  try{
   const owner=await batchOwner();const job=await restoreBatch(owner);
   if(generation!==batchLoad.current)return;
   batchIdentity.current=owner;setSignedIn(owner.startsWith('staff:'));setBatchJob(job);setBatchResult(job?batchView(job):null);
   if(job&&current()&&location.hash==='#batch'){setCategory(job.category);setBatch(job.batch)}
  }catch{if(generation===batchLoad.current)setBatchWarning('Browser batch recovery is unavailable. Keep this page open to retain pending files.')}
 }
 useEffect(()=>{const poll=startPolling(()=>refresh(!metadataLoaded.current),{onState:setSync});refreshPoll.current=poll;return()=>{poll.stop();refreshContext.current.invalidate();if(refreshPoll.current===poll)refreshPoll.current=null}},[page,workspace,health?.mode,health?.personal_workspace_enabled,health?.auth_workflow_enabled,health?.local_sync_enabled,result?.id,busy,ragBusy,practiceRunning]);
 useEffect(()=>{if(health?.personal_workspace_enabled)loadBatch()},[health?.personal_workspace_enabled]);
 useEffect(()=>{
  loadBatch();
  const navigate=()=>{setPage(current=>pageFromLocation(current));setError('');setNotice('');setMenuOpen(false)};
  const update=async event=>{
   if(event.type==='defectrag-auth-change'&&event.detail.event!=='TOKEN_REFRESHED'){
    refreshContext.current.invalidate();setInspectionAccess({state:'checking'});setWorkspaceBlock(null);setLocalSyncStatus(null);
    const previous=batchIdentity.current,next=event.detail.userId?'staff:'+event.detail.userId:'browser';
    if(previous?.replace(/:personal$/,'')!==next){
     clearWorkspace();setSharedSelectionId(null);setWorkspace('personal');setWorkspaceState('personal');
     context.current.invalidate();setBusy(false);setRagBusy(false);setRecordLoading(false);
     if(next==='browser'||previous?.startsWith('staff:'))resetInspection();
     setSignedIn(next.startsWith('staff:'));setFiles([]);setBatchJob(null);setBatchResult(null);batchIdentity.current=next;loadBatch();
    }
   }
   refreshPoll.current?.refresh();
  };

  window.addEventListener('hashchange',navigate);window.addEventListener('defectrag-auth-change',update);
  return()=>{context.current.invalidate();refreshContext.current.invalidate();batchLoad.current++;window.removeEventListener('hashchange',navigate);window.removeEventListener('defectrag-auth-change',update)};
 },[]);
 useEffect(()=>{if(!files[0]){setPreview('');return}const local=URL.createObjectURL(files[0]);setPreview(local);return()=>URL.revokeObjectURL(local)},[files]);
 useEffect(()=>{if(!practiceRunning)return;const event=tutorialSteps()[practice.step]?.event;
  if(event==='product'&&category)practiceAction({type:'complete',event:'product',value:category});
  if(event==='photo'&&files.length===1&&category==='candle')practiceAction({type:'complete',event:'photo'});
 },[practiceRunning,practice.step,category,files]);
 const filtered=filterInspectionRows(records,filter,page);
 async function openRecord(r){
  if(practiceRunning&&page==='history')practiceAction({type:'complete',event:'open'});
  const current=resetInspection();setCategory(r.category);setBatch(r.batch||'');setFiles([]);setRecordLoading(true);go('inspect');
  try{
   const [record,history,reviews]=await Promise.all([api('/api/inspections/'+r.id),api('/api/inspections/'+r.id+'/messages'),SHOWCASE?[]:api('/api/inspections/'+r.id+'/reviews')]);
   if(!current())return;
   setResult(record);setMessages(history);setReview(reviews.at(-1)||null);setCategory(record.category);setBatch(record.batch||'');
  }catch(e){if(current())setError(e.message)}finally{if(current())setRecordLoading(false)}
 }
 // Batch needs no local dataset: the chosen product's sample photos can be added in one step.
 async function useSamplePhotos(){
  const chosen=samples.filter(s=>s.category===category);if(!chosen.length)return;
  const current=resetInspection();setBatchResult(null);setBatchJob(null);batchSelection.current=null;
  try{
   const photos=await Promise.all(chosen.map(async s=>{const response=await fetch(practiceRunning?practiceOriginal:url(s.url));if(!response.ok)throw new Error('Sample unavailable');return new File([await response.blob()],s.name+'.jpg',{type:'image/jpeg'})}));
   if(current())setFiles(photos);
  }catch{if(current())setError('Sample photos could not load. Try again, or choose your own photos.')}
 }
 async function sampleFile(sample){
  if(busy||ragBusy||recordLoading)return;
  if(SHOWCASE){const saved=records.find(r=>r.id===sample.record_id);if(saved)await openRecord(saved);else setError('Saved example not found.');return}
  const current=resetInspection();
  try{const response=await fetch(practiceRunning?practiceOriginal:url(sample.url));if(!response.ok)throw new Error('Sample unavailable');const blob=await response.blob();if(!current())return;setFiles([new File([blob],sample.name+'.jpg',{type:'image/jpeg'})]);setCategory(sample.category);go('inspect');setNotice('Sample photo loaded. Click Run inspection to check it.');window.scrollTo?.({top:0,behavior:'smooth'})}catch(e){if(current())setError(e.message)}
 }
 async function inspect(multiple=false,retry=false){
  if(busy)return;
  const readiness=currentReadiness(multiple,retry);
  if(readiness.disabled){setError(readiness.reason);return}
  if(multiple&&batchJob&&batchSelection.current===files&&batchJob.category===category&&batchJob.batch===batch.trim()){
   if(batchJob.items.every(item=>item.status==='completed')){setNotice('This batch is already complete. Choose a new batch name and select images to start another batch.');return}
   retry=true;
  }
  if(!retry){
   if(!files.length){setError('Choose an image first.');return}
   if(multiple&&!batch.trim()){setError('Add a batch label so these inspections can be filtered together.');return}
   if(files.some(f=>f.size>10*1024*1024)){setError('Each image must be no larger than 10 MB.');return}
   if(files.reduce((total,f)=>total+f.size,0)>20*1024*1024){setError('Keep each batch upload under 20 MB.');return}
   if(files.length>20){setError('Inspect up to 20 files per batch.');return}
  }
  const current=resetInspection();setBusy(true);setError('');
  const send=async(file,product,label,requestId='')=>{const body=new FormData();body.append('category',product);body.append('batch',label);body.append('file',file);if(requestId)body.append('request_id',requestId);return api('/api/inspect',{method:'POST',body})};
  try{
   if(multiple){
    batchLoad.current++;
    const owner=await batchOwner();batchIdentity.current=owner;
    if(!retry){const check=await api('/api/batch-name?name='+encodeURIComponent(batch.trim()));if(!current())return;if(!check.available)throw new Error('This batch name is already used in this workspace. Choose a different name. No images were submitted.')}
    const job=retry?batchJob:newBatch(files,category,batch.trim());if(!retry)batchSelection.current=files;
    if(!job)throw new Error('No unfinished batch is available.');
    if(!current())return;
    setCategory(job.category);setBatch(job.batch);
    const save=async updated=>{
     try{await checkpointBatch(owner,updated)}catch{if(current())setBatchWarning('Progress is retained in this tab, but browser recovery could not be saved.')}
     if(current()){setBatchJob(updated);setBatchResult(batchView(updated))}
    };
    await save(job);await continueBatch(job,send,save,()=>current()&&batchIdentity.current===owner);
   }else{
    // Single photos are individual inspections; batch labels belong to Batch inspection.
    const previous=singleSubmission.current;
    if(!previous||previous.file!==files[0]||previous.category!==category)singleSubmission.current={file:files[0],category,batch:'',id:newBatch([files[0]],category,'').items[0].id};
    const data=await send(files[0],category,'',singleSubmission.current.id);if(current())setResult(data)
   }
   await refresh().catch(()=>{});
  }catch(e){if(current())setError(e.message)}finally{if(current())setBusy(false)}
 }
 async function ask(text=question){
  if(!result||ragBusy||text.trim().length<3)return;
  const current=context.current.capture(),identifier=result.id;
  setRagBusy(true);setError('');setQuestion('');
  try{const answer=await api('/api/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({inspection_id:identifier,question:text})});if(current())setMessages(old=>[...old,{role:'user',question:text},{role:'assistant',...answer}])}catch(e){if(current()){setError(e.message);setQuestion(text)}}finally{if(current())setRagBusy(false)}
 }
 async function exportHistory(all=false){
  try{
   const query=new URLSearchParams(all?{}:Object.fromEntries(Object.entries(filter).filter(([,value])=>value)));
   const response=await request('/api/export.csv'+(query.size?'?'+query:''));
   if(!response.ok)throw new Error('Export could not be downloaded. Refresh the workspace and try again.');
   const blob=await response.blob(),link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=all?'defectrag-all.csv':'defectrag-filtered.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }catch(e){setError(e.message)}
 }
 const demoBanner=!SHOWCASE&&publicDemoAvailable(health,inspectionAccess)&&['overview','inspect','batch','team'].includes(page);
 const syncLine=sync.state==='synced'?'Updated '+new Date(sync.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):sync.state==='offline'?'Offline · shown results may be out of date':sync.state==='stale'?'Update failed · shown results may be out of date':sync.state==='blocked'?'Open Staff workspace to finish the account check':'Updating saved work…';
 const heading={cases:['Corrective actions','Confirmed defects, owners and due dates.'],gallery:['Community gallery','Publicly shared inspections.'],team:['Staff workspace',signedIn?'Shared team inspections and reviews.':'Sign in to access shared inspections.'],recovery:publicDemoAvailable(health,inspectionAccess)?['Recover demo inspections','Restore demo results from this browser.']:health?.personal_workspace_enabled&&workspace==='personal'?['Archived inspections','Restore archived inspections and alerts.']:['Archived inspections','Restore archived inspections to active history.'],overview:['DefectRAG',SHOWCASE?'24 saved product inspections · Visual screening':'Visual product inspection · Live overview'],inspect:['Image inspection','Pick a photo to inspect differences.'],batch:['Batch inspection','Check up to 20 photos in one group.'],history:['Inspection history','Filter, open or export saved inspections.'],alerts:['Review alerts','Unusual findings awaiting review.'],about:['Help','Inspection guide and support.']}[page]||['',''];


 return <><BackgroundPlating/><div className="app top-nav-shell"><a className="skip-link" href="#main-content">Skip to main content</a>

 <main id="main-content"><div className="topbar"><div className="topbar-spacer" aria-hidden="true"/><div className="topbar-actions">{!SHOWCASE&&!practiceRunning&&(who.signedIn?<span className="who" role="status" title={who.email}><UserCircle size={18}/><span>Signed in as <strong>{who.name}</strong></span></span>:<button type="button" className="who who-out" onClick={()=>go('team')}><UserCircle size={18}/><u>Sign in</u></button>)}<button type="button" className="theme-toggle" aria-label={theme==='dark'?'Switch to light mode':'Switch to dark mode'} title={theme==='dark'?'Light mode':'Dark mode'} onClick={()=>setTheme(value=>value==='dark'?'light':'dark')}>{theme==='dark'?<Sun size={16}/>:<Moon size={16}/>}</button><div className="more-menu-wrap"><button type="button" className="icon-button" aria-label="More workspace pages" aria-expanded={menuOpen} aria-controls="app-nav" onClick={()=>setMenuOpen(v=>!v)}>{menuOpen?<X size={17}/>:<Menu size={17}/>}</button>{menuOpen&&<div id="app-nav" className="more-menu-popover" role="menu">{nav.filter(([id])=>!['overview','inspect','batch','history','alerts','cases','team'].includes(id)).map(([id,label,Icon])=><button key={id} type="button" role="menuitem" className={page===id?'active':''} onClick={()=>go(id)}><Icon size={16}/>{label}</button>)}</div>}</div></div></div><div className="content" id={page} data-nav-dir={navDir} key={page+(practiceRunning?':practice':'')}>{!practiceRunning&&<RefreshNotice errors={sectionErrors} block={workspaceBlock} refreshing={sync.state==='refreshing'} onRetry={retryRefresh} onAccount={()=>go('team')} onPersonal={switchToPersonalWorkspace} showAccess={['overview','inspect','batch','history','alerts','recovery'].includes(page)}/>}<header className="page-heading"><div><AnimatedTitle text={heading[0]}/><p>{heading[1]}</p></div><div className="button-row"/></header>

 <ErrorBoundary resetKey={page} onHome={()=>go('overview')} context={()=>({page,mode:SHOWCASE?'showcase':practiceRunning?'practice':health?.mode,sync:sync.state,signedIn,workspace,theme,textSize})}><PageBody render={()=><>
 {!SHOWCASE&&!demoBanner&&(health?.mode==='cloud_session_workspace'||health?.local_sync_enabled)&&<section className="note" role="status"><div><strong>{practiceRunning?'Practice workspace · lesson data only. Nothing is saved, shared or emailed.':['team','cases'].includes(page)?'Team workspace · shared with approved Staff':signedIn&&!workspaceStatus?'Account access needs checking · online saving is not confirmed':signedIn?(health.personal_workspace_enabled?(workspace==='personal'?'Personal workspace · only you can see it':'Team workspace · shared with approved Staff'):'Team workspace · shared Staff work'):(health.local_sync_enabled?'Demo workspace · work stays on this computer':'Demo workspace · temporary results for this browser')}</strong><p>{syncLine}</p>{signedIn&&health.personal_workspace_enabled&&!['team','cases'].includes(page)&&<label>Show inspections from <select aria-label="Inspection data source" value={workspace} disabled={busy||ragBusy||recordLoading} onChange={e=>changeWorkspace(e.target.value)}><option value="personal">Personal Workspace</option><option value="team">Team Workspace</option></select></label>}{health.personal_workspace_enabled&&workspace==='team'&&<p>Start new inspections in Personal workspace. Then share them with the team.</p>}</div></section>}

 {health?.local_sync_enabled&&workspace==='personal'&&<LocalSyncPanel key={batchIdentity.current||'browser'} status={localSyncStatus} onRetry={retryRefresh} onResolve={resolveLocalConflict} onBackup={downloadLocalBackup} onListImports={()=>api('/api/local-sync/importable')} onImport={importLocalHistory} canImport={inspectionAccess.state==='authorized'} refreshing={sync.state==='refreshing'}/>}
 {demoBanner&&<PublicDemoNotice cloud={health?.mode==='cloud_session_workspace'} status={syncLine+'.'} onStart={page==='inspect'?undefined:openPublicDemo}/>}

 {SHOWCASE&&page==='overview'&&<div className="showcase-banner" role="note"><BookOpen size={20}/><div><strong>Sample workspace · saved inspections</strong><p>Browse real saved product inspections and highlighted areas below. Use the live app to check your own photos.</p></div><a className="showcase-live ts-button" href="https://wizzas-defectrag.hf.space" target="_blank" rel="noopener noreferrer">Open live inspection app</a></div>}

 {notice&&<div className="success" role="status"><Check size={18}/><span>{notice}</span>{undoAction&&<button type="button" className="undo-btn" onClick={undoAction.run}>{undoAction.label}</button>}<button className="icon-button" aria-label="Dismiss notice" onClick={()=>{setNotice('');setUndoAction(null)}}><X size={16}/></button></div>}
 {error&&<div role="alert" className="error"><CircleHelp size={18}/><span>{friendlyError(error)}</span><button aria-label="Dismiss error" onClick={()=>setError('')}><X size={17}/></button></div>}

 {page==='gallery'&&!SHOWCASE&&<CommunityGallery api={api} staff={Boolean(workspaceStatus?.role)} local={health?.mode==='local_single_user'}/>}

 {page==='overview'&&(()=>{const recentSeries=dailyActivity(records,chartDays);const hasRecent=recentSeries.some(d=>d.total>0);const latestTime=!hasRecent&&records.length?Math.max(...records.map(r=>Date.parse(r.created_at)||0)):0;const chartAnchor=latestTime?new Date(latestTime):new Date();const chartSeries=latestTime?dailyActivity(records,chartDays,chartAnchor):recentSeries;const chartNote=latestTime?'Ending '+chartAnchor.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):(SHOWCASE?'Saved per day':'Per day');const overviewGlassTabs=overviewTabs.map(([id,label,rule])=>({id,label,badge:id!=='recent'?records.filter(rule).length:0}));const cards=overviewCards(stats,{showcase:SHOWCASE});const totalN=Math.max(1,stats.total||0);const okPct=((stats.counts?.Good||0)/totalN)*100;const badPct=((stats.counts?.Anomalous||0)/totalN)*100;const warnPct=((stats.counts?.Uncertain||0)/totalN)*100;const metricTabMap={'Looks normal':'recent','Unusual appearance':'unusual','Needs a closer look':'uncertain'};return <div className="bento-grid"><section className="bento-card bento-span-7 bento-hero" aria-label="Workspace summary"><div className="bento-hero-head"><h2>{SHOWCASE?'Inspection breakdown':'Summary'}</h2><div className="button-row">{!practiceRunning&&!SHOWCASE&&<><button type="button" className="primary ts-button" disabled={busy||ragBusy||recordLoading} title={busy||ragBusy||recordLoading?'Finish the current inspection or answer before starting another.':undefined} onClick={()=>{if(busy||ragBusy||recordLoading)return;if(health?.personal_workspace_enabled)changeWorkspace('personal');resetInspection();setFiles([]);go('inspect')}}><ScanLine size={17}/> Inspect a photo</button><button type="button" className="secondary" onClick={()=>go('batch')}><Layers size={16}/> Batch</button></>}{!practiceRunning&&<button type="button" className="secondary" disabled={busy||ragBusy||recordLoading} onClick={()=>setTutorialOpen(true)}><BookOpen size={16}/> Practice</button>}</div></div><div className="bento-ratio-bar" aria-hidden="true">{okPct>0&&<span className="bento-ratio-seg ok" style={{width:`${okPct}%`}}/>}{badPct>0&&<span className="bento-ratio-seg bad" style={{width:`${badPct}%`}}/>}{warnPct>0&&<span className="bento-ratio-seg warn" style={{width:`${warnPct}%`}}/>}</div><div className="bento-metrics">{cards.map(c=>{const targetTab=metricTabMap[c.title];const inner=<><div className="bento-metric-top"><span className={'bento-metric-dot '+(c.tone||'')} aria-hidden="true"/><span className="bento-metric-label">{c.title}</span></div><div className="bento-metric-value"><strong className="num">{c.value.toLocaleString()}</strong>{c.share&&<span className={'bento-metric-share '+(c.tone||'')}>{c.share}</span>}</div><small>{c.detail}</small></>;return targetTab?<button type="button" className="bento-metric" key={c.title} onClick={()=>setOverviewTab(targetTab)}>{inner}</button>:<div className="bento-metric" key={c.title}>{inner}</div>})}</div></section><section className="bento-card bento-span-5 chart-card"><div className="section-title"><div><h2>Activity</h2><p>{chartNote}</p></div><div className="segmented" role="group" aria-label="Chart period">{[[7,'7d'],[30,'30d'],[90,'3m']].map(([d,l])=><button type="button" key={d} className={chartDays===d?'on':''} aria-pressed={chartDays===d} onClick={()=>setChartDays(d)}>{l}</button>)}</div></div><ActivityChart series={chartSeries}/></section><section className="bento-card bento-span-8"><div className="tabs-row"><LiquidTabSwitcher tabs={overviewGlassTabs} activeId={overviewTab} onTabChange={setOverviewTab} ariaLabel="Recent inspections" floating={false} tone="subtle"/><button className="text-button" onClick={()=>go('history')}>All history</button></div><Table onOpen={openRecord} hasRecords={records.length>0} rows={overviewRows(records,overviewTab)}/></section><section className="bento-card bento-span-4"><div className="section-title"><div><h2>Samples</h2></div></div><div className="edge-fade-y"><Gallery samples={samples} busy={busy||ragBusy||recordLoading} onChoose={sampleFile} className="bento-samples-grid"/></div></section></div>})()}

 {(page==='inspect'||page==='batch')&&<><div className={'inspection-grid'+(SHOWCASE&&page==='inspect'?' showcase-compact':'')}><section className="card upload-card" data-tour={page==='batch'?'batch':undefined}>{SHOWCASE?<><div className="section-title"><h2>Saved samples</h2><span className="muted">{samples.length} photos · scroll sideways</span></div><Gallery samples={samples} busy={busy||ragBusy||recordLoading} onChoose={sampleFile} className="sample-strip-x"/></>:<><div className="section-title"><h2>{page==='batch'?'Check a group of photos':'Check a product photo'}</h2></div><label className="field" data-tour="product">1. Pick the product<select value={category} onChange={e=>{resetInspection();setError('');setCategory(e.target.value)}} disabled={busy||ragBusy||recordLoading}><option value="">Choose a product</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>{page==='batch'&&<label className="field">2. Give this group a name <span>required</span><input placeholder="e.g. Morning batch 1" value={batch} maxLength={80} aria-invalid={batchTouched&&!batch.trim()?'true':undefined} disabled={busy||ragBusy||recordLoading} onChange={e=>{setBatch(e.target.value);if(batchTouched&&e.target.value.trim())setBatchTouched(false)}} onBlur={()=>{setBatch(v=>normalizeFlexibleInput(v));setBatchTouched(true)}}/>{batchTouched&&!batch.trim()&&<span className="field-error-hint">Enter a short batch name before running this group.</span>}</label>}<label className="drop-zone">{preview?<img src={preview} alt="Selected upload preview"/>:<Upload size={29}/>}<strong>{files.length?`${files.length} photo${files.length>1?'s':''} selected`:page==='batch'?'3. Pick up to 20 photos':'2. Add a photo'}</strong><span>{files.length?files[0].name+(files.length>1?` + ${files.length-1} more`:''):'JPEG, PNG or WebP · up to 10 MB each'}</span><input aria-label="Upload inspection images" type="file" accept="image/jpeg,image/png,image/webp" multiple={page==='batch'} disabled={busy||ragBusy||recordLoading} onChange={e=>{resetInspection();setError('');setBatchResult(null);setBatchJob(null);batchSelection.current=null;setFiles(Array.from(e.target.files||[]));e.target.value=''}}/></label>{files.length>0&&!busy&&!ragBusy&&!recordLoading&&<button type="button" className="text-button clear-files-btn" onClick={clearFilesWithUndo}>Clear {files.length>1?'photos':'photo'}</button>}{page==='batch'&&<div className="batch-samples"><div><strong>Want to try sample photos?</strong><span>{category?'Add the '+labels[category]+' sample photos to test a group.':'Pick a product in step 1 first.'}</span></div>{category&&<div className="batch-sample-row">{samples.filter(s=>s.category===category).map(s=><img key={s.name} src={sampleThumb(s)} alt={labels[s.category]+' sample photo'} loading="lazy"/>)}</div>}<button type="button" className="secondary" disabled={busy||!samples.some(s=>s.category===category)} onClick={useSamplePhotos}>Add sample photos</button></div>}<InspectionDraft multiple={page==='batch'} files={!result&&!busy&&!(page==='batch'&&batchResult)?files:[]}/><div data-tour="run"><InspectionAction readiness={currentReadiness(page==='batch')} busy={busy} multiple={page==='batch'} onRun={()=>inspect(page==='batch')} onSwitch={switchToPersonalWorkspace} switchDisabled={busy||ragBusy||recordLoading}/></div><p className="caption">{health?.personal_workspace_enabled?(signedIn?'Saves privately in your Personal Workspace. Sharing with your team is always optional.':(health?.local_sync_enabled?'Without signing in, results stay on this computer.':'Demo results stay in this browser session only.')):'Photos and results stay on this computer.'}</p></>}</section><section className="card result-card"><div className="section-title"><h2 ref={resultHeading} tabIndex={-1}>{page==='batch'?'Batch run':'Inspection result'}</h2></div>{recordLoading?<div className="empty" role="status"><LoaderCircle className="spin" size={32}/><p>Opening the saved photo and result…</p></div>:busy&&page!=='batch'?<div className="empty"><LoaderCircle className="spin" size={32}/><h3>Checking your photo…</h3><p>This usually takes a moment. The first check may take a bit longer while the app warms up.</p></div>:page==='batch'?batchResult?<><div className="batch-summary"><h3>{batchResult.batch}</h3><p>{batchResult.records.length} completed · {batchResult.errors.length} unfinished</p></div>{batchResult.errors.map((e,i)=><div key={i} className={e.status&&e.status!=='failed'?'note':'error'}>{e.filename}: {friendlyError(e.message)}</div>)}<Table onOpen={openRecord} hasRecords={records.length>0} rows={batchResult.records} emptyMessage="No batch images have completed yet."/>{batchJob&&<><p className="caption" role="status">{busy?'Processing one image at a time. Completed images are kept.':'Continue an unfinished batch in the same browser and account. Photos still waiting are kept on this computer; completed photos are not inspected again.'} {batchJob.items.filter(i=>i.status==='running').map(i=>'Inspecting '+i.filename).join('')}</p>{batchJob.items.some(i=>i.status!=='completed')&&<button className="primary" disabled={busy} onClick={()=>inspect(true,true)}>Continue unfinished photos</button>}</>}{batchWarning&&<p className="error" role="alert">{batchWarning}</p>}</>:<Empty>{SHOWCASE?'Browse the saved batch in the table below, or select an example.':'Pick a product, name the group, and add up to 20 photos on the left.'}</Empty>:result?<>{evaluation?.categories?.[result.category]?.metrics?.image_auroc<0.6&&<div className="error">This product can be harder to screen automatically. A Staff member should check the photo before a decision is made.</div>}<div className="result-banner"><div><Badge value={result.verdict}/><h2>{result.verdict==='Good'?'Looks normal':result.verdict==='Anomalous'?'Something looks unusual':'Hard to tell — please check'}</h2><p>{labels[result.category]} · <span className="grouped-code">#{formatGroupedCode(result.id,16)}</span>{result.batch?.trim()?' · '+displayBatch(result.batch):''}</p></div><div className="button-row">{!SHOWCASE&&<div data-tour="share"><WorkspaceShare key={result.id+workspace} record={result} messages={messages} url={url} api={api} enabled={health?.personal_workspace_enabled} local={health?.mode==='local_single_user'} access={inspectionAccess} onNotice={setNotice} onChanged={()=>openRecord(result)}/></div>}<a className="secondary" href={url(result.report_url||`/api/inspections/${result.id}/report`)} target="_blank" rel="noreferrer"><FileText size={16}/> Report</a></div></div><div className="image-toolbar"><span>{heatmap?'Highlighted unusual areas':'Original photo'}</span><button className="text-button" onClick={()=>setHeatmap(!heatmap)}>{heatmap?'Show original photo':'Show highlights'}</button></div><div data-tour="viewer"><InspectionViewer record={result} url={url} heatmap={heatmap} onComparisonUsed={practiceRunning?()=>practiceAction({type:'complete',event:'compare'}):undefined}/></div><div className="score-grid"><div><small>Difference score</small><strong>{number(result.score,4)}</strong></div><div><small>Normal limit</small><strong>{number(result.threshold,4)}</strong></div><div><small>Unsure zone</small><strong>±{number(result.uncertainty_margin,4)}</strong></div></div><div className="note"><CircleHelp size={16}/> <span><strong>{result.score>result.threshold?'Above the normal limit — check the highlighted areas on the photo.':'Within the normal limit.'}</strong> A higher score means the photo looks more different from normal examples (not a defect percentage).</span></div><ReferencePhotos record={result}/><VisualTriage record={result} api={api} enabled={!SHOWCASE&&Boolean(health?.visual_triage_enabled)}/></>:<Empty>Pick a product and photo on the left — or tap a sample photo below — to see the result here.</Empty>}</section></div>

 {page==='inspect'&&result&&!SHOWCASE&&<section className="card"><ReviewForm key={result.id+String(review?.created_at)} demo={publicDemoAvailable(health,inspectionAccess)} current={review} onSave={async value=>{const current=context.current.capture();const saved=await api('/api/inspections/'+result.id+'/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});if(current()){setReview(saved);setNotice(publicDemoAvailable(health,inspectionAccess)?'Demo review saved in this browser session. No Team review or product approval was created.':'Staff review saved. The original inspection result has not changed.')}workspaceChanged();refresh().catch(()=>{})}}/></section>}
 {page==='inspect'&&result&&<section className="card assistant" data-tour="assistant"><div className="assistant-head"><div className="assistant-title-group"><MessageSquare size={18}/><h2>Evidence Assistant</h2></div><div className="assistant-chips"><span className="assistant-chip">{labels[result.category]}</span><Badge value={result.verdict}/><span className="assistant-chip">{number(result.score,3)} / {number(result.threshold,3)}</span></div></div>{!SHOWCASE&&<div className="suggestions">{[result.verdict==='Good'?'Is this image normal?':'Is this image anomalous?','Does the score mean accuracy?','What does the heatmap show?','Explain this result and its limits.'].map(q=><button key={q} onClick={()=>ask(q)} disabled={ragBusy}>{q}</button>)}</div>}<div className="conversation">{messages.map((m,i)=>m.role==='user'?<div key={i} className="user-message"><strong>Inspection question</strong><p>{m.question}</p></div>:<div key={i} className="assistant-message"><div><strong>Evidence Assistant</strong><span className="answer-kind">{answerLabel(m.mode,SHOWCASE)}</span></div><p className="answer-text">{m.answer}</p>{m.error&&<p className="caption">{friendlyError(m.error)}</p>}{m.evidence?.length>0&&<details><summary>{m.evidence.length} supporting references</summary>{m.evidence.map(s=><article className="source" key={s.chunk_id}><strong>{s.title}</strong><p>{s.text}</p><small>{s.scope}</small>{safeHttpsUrl(s.url)&&<a href={safeHttpsUrl(s.url)} target="_blank" rel="noreferrer">Open source <ArrowUpRight size={12}/></a>}</article>)}</details>}</div>)}</div>{ragBusy&&<p role="status" className="generating"><LoaderCircle size={17} className="spin"/> Finding supporting information and preparing an answer…</p>}<form className="assistant-input-pill" onSubmit={e=>{e.preventDefault();setQuestionTouched(false);ask(normalizeFlexibleInput(question))}}><input aria-label="Ask a follow-up question" placeholder={SHOWCASE?'Open the live app to ask questions about this inspection':'Ask about this inspection or reference guidance…'} value={question} maxLength={1200} aria-invalid={questionTouched&&question.trim().length>0&&question.trim().length<3?'true':undefined} onChange={e=>{setQuestion(e.target.value);if(questionTouched&&e.target.value.trim().length>=3)setQuestionTouched(false)}} onBlur={()=>setQuestionTouched(true)} disabled={ragBusy||SHOWCASE}/><button className="primary" disabled={SHOWCASE||ragBusy||question.trim().length<3}>Ask</button></form>{questionTouched&&question.trim().length>0&&question.trim().length<3&&<span className="field-error-hint">Enter at least 3 characters to ask a question.</span>}<p className="assistant-foot">{SHOWCASE?'Saved preview only · open the live app for interactive answers.':'Answers quote reference docs · verify against the original photo.'}</p></section>}

 {page==='inspect'&&result&&!SHOWCASE&&<div data-tour="publish"><PublishGalleryPanel key={result.id+workspace} record={result} api={api}/></div>}

 {page==='inspect'&&!result&&<section className="card" data-tour="samples"><div className="section-title"><div><h2>Try a sample photo</h2></div><span className="muted">{samples.length} photos · scroll sideways</span></div><Gallery samples={samples} busy={busy||ragBusy||recordLoading} onChoose={sampleFile} className="sample-strip-x"/></section>}

 {page==='batch'&&(()=>{const namedBatches=stats.batches.filter(b=>b.batch).length;return <section className="card"><div className="section-title"><h2>Batch history</h2><span className="muted">{namedBatches} {namedBatches===1?'named batch':'named batches'}</span></div><Filters filter={filter} setFilter={setFilter} stats={stats} filteredCount={filtered.length} onClear={clearFiltersWithUndo}/><Table rows={filtered} onOpen={openRecord} hasRecords={records.some(r=>r.batch?.trim())} emptyMessage={records.some(r=>r.batch?.trim())?undefined:"No batch inspections yet. Choose a new batch name and add photos above."}/></section>})()}</>}

 {page==='history'&&<section className="card" data-tour="history"><div className="section-title"><h2>Saved inspections</h2><div className="button-row">{!SHOWCASE&&<button className="secondary danger" onClick={()=>setArchiveOpen(true)}>Archive history</button>}{SHOWCASE?<a className="secondary" href={url('/api/export.csv')}><Download size={15}/> Download spreadsheet</a>:<><button className="secondary" onClick={()=>exportHistory()}><Download size={15}/> Download filtered spreadsheet</button><button className="text-button" onClick={()=>exportHistory(true)}>Download all as spreadsheet</button></>}</div></div><Filters filter={filter} setFilter={setFilter} stats={stats} filteredCount={filtered.length} onClear={clearFiltersWithUndo}/><Table rows={filtered} reviewMode={workspace==='team'&&sharedAssistantAvailable(health,SHOWCASE)} onOpen={workspace==='team'&&sharedAssistantAvailable(health,SHOWCASE)?openSharedReview:openRecord} hasRecords={records.length>0}/><p className="caption table-caption">{SHOWCASE?'Saved verification examples. CSV exports the same saved measurements.':'Showing the latest 500 inspections. Spreadsheet downloads include up to 10,000 matching inspections.'}</p></section>}

 {page==='alerts'&&<section className="card" data-tour="alerts"><div className="section-title alert-head"><div><h2>{SHOWCASE?'Saved review alerts':'Inspections needing review'}</h2>{!SHOWCASE&&<p>Open each one and check the photo. Then mark it as seen.</p>}</div><div className="button-row"><span className={'count-pill'+(alerts.some(a=>!a.acknowledged)?' warn':' ok')}>{alerts.filter(a=>!a.acknowledged).length} not seen</span>{!SHOWCASE&&alerts.filter(a=>!a.acknowledged).length>1&&(seenAll.phase==='confirm'?<><button type="button" className="primary" onClick={markAllSeen}><CheckCheck size={17}/> Yes, mark all {alerts.filter(a=>!a.acknowledged).length}</button><button type="button" className="secondary" onClick={()=>setSeenAll({phase:'idle',done:0,total:0})}>Cancel</button></>:<button type="button" className="primary" disabled={seenAll.phase==='working'} aria-busy={seenAll.phase==='working'} onClick={()=>setSeenAll({phase:'confirm',done:0,total:0})}>{seenAll.phase==='working'?<><LoaderCircle className="spin" size={17}/> Marking {seenAll.done} of {seenAll.total}…</>:<><CheckCheck size={17}/> Mark all as seen</>}</button>)}</div></div>{alerts.length?alerts.map((a,index)=>{const r=records.find(row=>row.id===a.inspection_id);return <div className={'alert-row'+(a.acknowledged?' seen':'')} key={a.id}>{r?.image_url?<img className="alert-thumb" src={url(r.image_url)} width={60} height={60} loading={index<6?'eager':'lazy'} decoding="async" alt={labels[r.category]+' inspection photo'}/>:<Bell size={19}/>}<div><strong>{r?labels[r.category]+' · ':''}{a.kind==='Anomalous'?'Unusual appearance found':'Result needs a closer look'}</strong><p>{r?.batch?.trim()?displayBatch(r.batch)+' · ':''}{a.inspection_id.slice(0,8)} · {date(a.created_at)}</p></div><Badge value={a.kind}/>{!SHOWCASE&&<button className="secondary" disabled={Boolean(a.acknowledged)||pending['ack:'+a.id]||seenAll.phase==='working'} aria-busy={Boolean(pending['ack:'+a.id])} onClick={()=>acknowledgeOne(a.id)}>{a.acknowledged?<><Check size={15}/> Seen</>:pending['ack:'+a.id]?'Saving…':'Mark as seen'}</button>}<button className="secondary" aria-label={'Open alerted inspection '+a.inspection_id.slice(0,8)} onClick={()=>{if(r)openRecord(r);else api('/api/inspections/'+a.inspection_id).then(openRecord).catch(e=>setError(e.message))}}>Open</button></div>}):<Empty>No alerts. Unusual results will appear here.</Empty>}<div className="note"><CircleHelp size={16}/> “Seen” only means someone looked. It does not approve the product.</div></section>}

 {['team','cases'].includes(page)&&<Suspense fallback={<div className="empty"><LoaderCircle className="spin" size={28}/>Loading staff workspace…</div>}><TeamWorkspace casesView={page==='cases'} initialInspectionId={sharedSelectionId} onOpenCorrectiveActions={openCorrectiveActions} onChooseInspection={chooseTeamInspection} onOpenInspection={sharedAssistantAvailable(health,SHOWCASE)?openTeamRecord:undefined}/></Suspense>}
 {page==='recovery'&&<section className="card"><div className="section-title"><div><h2>Saved archive</h2><p>Restore an inspection with its photos, result, conversation and review alerts.</p></div><span className="muted">{archived.length} archived</span></div>{SHOWCASE?<Empty>Saved showcase records cannot be archived. Cloud developers recover staff records in Staff workspace.</Empty>:archived.length?<div className="table-wrap"><table className="stackable"><thead><tr><th>Inspection</th><th>Product</th><th>Result</th><th>Saved</th><th/></tr></thead><tbody>{archived.map(r=><tr key={r.id}><td data-label="Inspection">{r.id.slice(0,8)}</td><td data-label="Product">{labels[r.category]}</td><td data-label="Result"><Badge value={r.verdict}/></td><td data-label="Saved">{date(r.created_at)}</td><td className="row-action"><button className="secondary" disabled={pending['restore:'+r.id]} aria-busy={Boolean(pending['restore:'+r.id])} onClick={()=>restoreOne(r.id)}>{pending['restore:'+r.id]?'Restoring…':'Restore inspection'}</button></td></tr>)}</tbody></table></div>:<Empty>No archived inspections here. Archive history moves inspections out of the active list without deleting their saved files.</Empty>}<p className="caption">{publicDemoAvailable(health,inspectionAccess)?'Only this browser’s demo archive is shown. It may disappear when the online app restarts.':health?.personal_workspace_enabled?(workspace==='personal'?'This account can restore its own Personal inspections.':'Ask a Developer to restore archived Team inspections.'):'This page restores work in the selected workspace. Team work can only be restored by a Developer.'}</p></section>}

 {page==='about'&&<StaffHelp health={health} showcase={SHOWCASE} context={{page,mode:SHOWCASE?'showcase':health?.mode,sync:sync.state,signedIn,workspace,theme,textSize}}/>}

 <ArchiveDialog scope={health?.mode==='cloud_session_workspace'?(signedIn?(health.personal_workspace_enabled?workspace:'team'):'guest'):'local'} open={archiveOpen} onClose={()=>setArchiveOpen(false)} busy={archiveBusy} onConfirm={async()=>{setArchiveBusy(true);try{const archived=await api('/api/history/archive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...filter,confirmation:'ARCHIVE'})});setArchiveOpen(false);setNotice(`${archived.archived} ${archived.archived===1?'inspection':'inspections'} archived. Restore them in Archived inspections.`);workspaceChanged();refresh().catch(()=>{})}catch(e){setError(e.message)}finally{setArchiveBusy(false)}}}/>
 </>}/></ErrorBoundary>
 </div></main>{!practiceRunning&&<LiquidTabSwitcher tabs={[['overview','Overview',LayoutDashboard],['inspect','Inspect',ScanLine],...(!SHOWCASE?[['batch','Batch',Layers]]:[]),['history','History',History],['alerts','Alerts',Bell],...(!SHOWCASE?[['cases','Cases',ClipboardCheck],['team',signedIn?'Team':'Sign in',UserCircle]]:[])].map(([id,label,icon])=>({id,label,icon,badge:id==='alerts'?unseenCount:0}))} activeId={page} onTabChange={go} ariaLabel="Quick workspace switcher" floating={true} placement="top" tone="adaptive"/>}{!practiceRunning&&!SHOWCASE&&<button type="button" className="magic-corner-btn" onClick={()=>{if(page==='inspect'){window.scrollTo?.({top:0,behavior:'smooth'})}else if(!busy&&!ragBusy&&!recordLoading){if(health?.personal_workspace_enabled)changeWorkspace('personal');resetInspection();setFiles([]);go('inspect')}}}>{page==='inspect'?<><ArrowUpRight size={16}/> Top</>:<><Plus size={16}/> Quick inspect</>}</button>}<Tutorial open={tutorialOpen&&!practice.started} onDismiss={closeTutorial} onStart={startPractice}/>{practiceRunning&&<TutorialCoach state={practice} page={page} onGo={go} onSkip={closeTutorial} onFinish={closeTutorial} onBack={()=>practiceAction({type:'back'})}/>}</div></>

}

createRoot(document.getElementById('root')).render(<App/>);
