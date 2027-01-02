import React,{useEffect,useRef} from 'react';
import {BookOpen,X} from 'lucide-react';

export default function Tutorial({open,onDismiss,onStart}){
 const dialog=useRef(null),title=useRef(null);
 useEffect(()=>{
  if(open){if(!dialog.current.open)dialog.current.showModal();title.current?.focus({preventScroll:true})}
  else if(dialog.current.open)dialog.current.close();
 },[open]);
 return <dialog ref={dialog} className="tutorial-dialog" aria-labelledby="tutorial-title" aria-describedby="tutorial-description"
  onCancel={event=>{event.preventDefault();onDismiss()}} onClose={()=>{if(open)onDismiss()}}>
  <div className="tutorial-top"><div className="auth-brand-header" style={{marginBottom:0,flexDirection:'row'}}><img src="./logo.svg" alt="" style={{width:36,height:36}}/><strong>DefectRAG</strong></div><button type="button" className="icon-button" aria-label="Close tutorial" onClick={onDismiss}><X size={20}/></button></div>
  <h2 ref={title} tabIndex={-1} id="tutorial-title">Learn by doing</h2>
  <p id="tutorial-description">Practise the inspection workflow in about 3 minutes. A guide points to each control.</p>
  <ul className="tutorial-points"><li>Check a photo, share it, review it, and track the fix.</li><li>Practice only: nothing is saved, shared or emailed.</li><li>Skip any time, or replay it from Overview.</li></ul>
  <div className="tutorial-footer"><button type="button" className="text-button" onClick={onDismiss}>Skip tutorial</button><button type="button" className="primary ts-button" onClick={onStart}>Start guided practice</button></div>
 </dialog>;
}
