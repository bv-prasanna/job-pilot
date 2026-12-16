import {useEffect,useMemo,useState} from 'react';
import {matchResume} from './lib/core.mjs';
import {titleRelevance} from './lib/titleRelevance.mjs';
import {extractResumeText} from './lib/resume';
import {indiaEligibility} from './lib/indiaEligibility.mjs';

type Job={id:string;title:string;company:string;location:string;description:string;url:string;salary:string;posted:string;source:string};
const plain=(s:string)=>s.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const searchUrl='/api/job-search';
const postedDate=(value:string)=>{if(!value)return 'Date not provided';const raw=String(value).trim();let timestamp=NaN;if(raw.length>=10&&raw.length<=13&&Number.isFinite(Number(raw))){const n=Number(raw);timestamp=n<100000000000?n*1000:n;}else timestamp=Date.parse(raw);if(!Number.isFinite(timestamp))return 'Date not provided';return new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date(timestamp));};
type SavedResume={id:string;name:string;text:string;updatedAt:string};
type Feedback='saved'|'applied'|'not-interested'|'hidden';
const FEEDBACK_KEY='jobpilot.job-feedback.v1';
function readFeedback():Record<string,Feedback>{try{const v=JSON.parse(localStorage.getItem(FEEDBACK_KEY)||'{}');return v&&typeof v==='object'?v:{}}catch{return {}}}
export default function FindJobs({resumeText,savedResumes,defaultResumeId,onSave,onUploadResume,onManageResumes}:{resumeText:string;savedResumes:SavedResume[];defaultResumeId?:string;onSave:(job:Job,status?:'Saved'|'Applied')=>void;onUploadResume:(version:SavedResume,file:File)=>Promise<void>;onManageResumes:()=>void}){
 const [selectedResume,setSelectedResume]=useState(()=>defaultResumeId||savedResumes.find(v=>v.text===resumeText)?.id||savedResumes[0]?.id||'profile');
 useEffect(()=>{
  const selectedExists=selectedResume==='profile'?Boolean(resumeText.trim()):savedResumes.some(v=>v.id===selectedResume);
  if(!selectedExists){
   const preferred=(defaultResumeId&&savedResumes.some(v=>v.id===defaultResumeId)?defaultResumeId:savedResumes.find(v=>v.text===resumeText)?.id||savedResumes[0]?.id)||'profile';
   setSelectedResume(preferred);
  }
 },[defaultResumeId,savedResumes,resumeText,selectedResume]);
 const [uploading,setUploading]=useState(false),[uploadMessage,setUploadMessage]=useState(''),[showResumeUpload,setShowResumeUpload]=useState(!resumeText.trim()&&!savedResumes.length);
 const selectedVersion=savedResumes.find(v=>v.id===selectedResume);
 const resume=selectedVersion?.text||resumeText||'';
 const selectedName=selectedVersion?.name||(resumeText.trim()?'Current profile resume':'No resume saved');
 const [query,setQuery]=useState('Engineering Manager'),[jobs,setJobs]=useState<Job[]>([]);
 const [feedback,setFeedback]=useState<Record<string,Feedback>>(readFeedback);
 const [showHandled,setShowHandled]=useState(false),[resultView,setResultView]=useState<'all'|'saved'|'applied'>('all');
 useEffect(()=>{try{localStorage.setItem(FEEDBACK_KEY,JSON.stringify(feedback))}catch{}},[feedback]);
 function mark(job:Job,status:Feedback){setFeedback(prev=>({...prev,[job.url]:status}));if(status==='saved')onSave(job,'Saved');if(status==='applied')onSave(job,'Applied');}
 async function uploadResume(file:File|undefined){
  if(!file)return;
  setUploading(true);setUploadMessage('');
  try{
   if(/\.(pdf|docx)$/i.test(file.name)&&file.size>7*1024*1024)throw Error('For saved Gmail attachments, please use a PDF/DOCX smaller than 7 MB.');
   const text=await extractResumeText(file);
   if(!text.trim())throw Error('No readable text in this resume. Please upload a text-based PDF/DOCX or save the resume text in Resume Management.');
   const version:SavedResume={id:crypto.randomUUID(),name:file.name,text,updatedAt:new Date().toISOString()};
   await onUploadResume(version,file);
   setSelectedResume(version.id);
   setSearched(false);
   setUploadMessage('Saved '+file.name+'. It will be reused until you change it.');setShowResumeUpload(false);
  }catch(e){setUploadMessage(e instanceof Error?e.message:'Unable to upload resume');}
  finally{setUploading(false);}
 }
 const[busy,setBusy]=useState(false),[error,setError]=useState(''),[searched,setSearched]=useState(false);
 const [sourceCounts,setSourceCounts]=useState<Record<string,number>>({}),[sourceErrors,setSourceErrors]=useState<string[]>([]),[serverExcludedCount,setServerExcludedCount]=useState(0);
 const[onlyRelevant,setOnlyRelevant]=useState(false);const[sourceFilter,setSourceFilter]=useState('all');const[showUnconfirmed,setShowUnconfirmed]=useState(false);const[location,setLocation]=useState('');const[boards,setBoards]=useState('');
 const ranked=useMemo(()=>jobs.map(job=>{
  const match=matchResume(resume,job.description,job.title);
  const occupation=titleRelevance(query,job.title);
  const eligibility=indiaEligibility(job.location,job.description,job.title);
  const employer=/^(greenhouse|lever|ashby):/i.test(job.source);
  const indiaOffice=/\b(india|bengaluru|bangalore|pune|hyderabad|chennai|mumbai|delhi)\b/i.test(job.location);
  return {...job,match,occupation,eligibility,employer,relevance:occupation*100+(match.score??0),priority:(employer?10000:0)+(indiaOffice?3000:0)};
 }).filter(j=>j.occupation>0).sort((a,b)=>{
  const aMatch=a.match.score,bMatch=b.match.score;
  if(aMatch===null&&bMatch!==null)return 1;
  if(bMatch===null&&aMatch!==null)return -1;
  return (bMatch??-1)-(aMatch??-1)||b.occupation-a.occupation||b.priority-a.priority;
 }),[jobs,resume,query]);
 const locationTerms=location.toLowerCase().split(/[,/]+/).map(v=>v.trim()).filter(Boolean);
 const eligible=ranked.filter(j=>j.eligibility.status==='eligible');
 const unconfirmed=ranked.filter(j=>j.eligibility.status==='unknown');
 const restrictedCount=serverExcludedCount+ranked.filter(j=>j.eligibility.status==='excluded').length;
 const possible=(showUnconfirmed?[...eligible,...unconfirmed]:eligible).filter(j=>sourceFilter==='all'||(sourceFilter==='employer'?j.employer:!j.employer));
 const filtered=possible.filter(j=>!locationTerms.length||locationTerms.some(v=>v==='anywhere'||(v==='remote'&&/remote|worldwide/i.test(j.location))||(j.location+' '+j.description.slice(0,250)).toLowerCase().includes(v)));
 const unhandled=filtered.filter(j=>showHandled||(resultView==='applied'&&feedback[j.url]==='applied')||!feedback[j.url]||feedback[j.url]==='saved');
 const statusFiltered=unhandled.filter(j=>resultView==='all'||feedback[j.url]===resultView);
 const visible=onlyRelevant?statusFiltered.filter(j=>j.match.score===null||j.match.score>=15):statusFiltered;
 const handledCount=filtered.filter(j=>['applied','not-interested','hidden'].includes(feedback[j.url])).length;
 async function search(){
  if(busy)return;
  setBusy(true);setError('');setSearched(false);
  try{
   const q=query.trim().slice(0,80);if(!q)throw Error('Enter a position or search keyword.');
   const response=await fetch(searchUrl+'?search='+encodeURIComponent(q)+(boards.trim()?'&boards='+encodeURIComponent(boards.trim()):'')+'&_='+Date.now(),{cache:'no-store',headers:{Accept:'application/json'}});
   if(!response.ok)throw Error('Job source is temporarily unavailable (HTTP '+response.status+').');
   const payload=await response.json();
   if(!Array.isArray(payload.jobs))throw Error('Job source returned an unexpected response.');
   const items:Job[]=payload.jobs.slice(0,250).flatMap((v:Record<string,unknown>)=>{
    const url=String(v.url||'');
    if(!/^https:\/\//.test(url))return[];
    return[{id:String(v.id||url),title:String(v.title||'').slice(0,180),company:String(v.company||'').slice(0,140),location:String(v.location||'Remote').slice(0,160),description:plain(String(v.description||'')).slice(0,16000),url,salary:String(v.salary||'').slice(0,150),posted:String(v.posted||'').slice(0,40),source:String(v.source||'Public feed')}];
   });
   setJobs(items);setSourceCounts(payload.counts&&typeof payload.counts==='object'?payload.counts:{});setSourceErrors(Array.isArray(payload.errors)?payload.errors:[]);setServerExcludedCount(Number(payload.excludedCount)||0);setSearched(true);
  }catch(e){setError(e instanceof Error?e.message:'Search failed.');}
  finally{setBusy(false);}
 }

 return <><div className="sectionhead"><div><h1>Find jobs for me</h1><p>Personal job search from public listings. Compare openings with your resume, save interesting jobs, and apply on the employer site.</p></div></div>
 <section className="panel" style={{padding:24}}>
  <div className="field"><label className="field-label" htmlFor="jf-role">Search role or keywords</label><input id="jf-role" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Engineering Manager, Java Lead, Backend Manager" /></div>
  <div className="field"><label className="field-label" htmlFor="jf-resume">Resume used for matching</label>
  {resumeText.trim()||savedResumes.length?<select id="jf-resume" value={selectedVersion?selectedResume:'profile'} onChange={e=>{setSelectedResume(e.target.value);setSearched(false)}}>
   <option value="profile">{resumeText.trim()?'Current profile resume':'No profile resume saved'}</option>
   {savedResumes.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
  </select>:<p role="status">No resume uploaded yet. Upload a resume below to calculate job matches.</p>}
  <p className="hint">Selected: <strong>{selectedName}</strong>{resume.trim()?' ('+resume.length.toLocaleString()+' characters)':' — no readable resume text selected'}. Your uploaded resume stays in this browser.</p>
  <div style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap'}}>
   {resume.trim()&&!showResumeUpload?<strong>Resume saved — upload not required</strong>:null}
   <button type="button" className="btn outline" onClick={()=>setShowResumeUpload(v=>!v)}>{showResumeUpload?'Cancel upload':'Upload / replace resume'}</button>
   <button type="button" className="btn outline" onClick={onManageResumes}>Manage all resumes</button>
  </div>
  {showResumeUpload&&<div className="field" style={{marginTop:12}}>
   <label className="field-label" htmlFor="jf-upload">Choose PDF/DOCX (under 7 MB), TXT or MD (only when adding/changing a resume)</label>
   <input id="jf-upload" type="file" accept=".pdf,.docx,.txt,.md" disabled={uploading} onChange={e=>{void uploadResume(e.target.files?.[0]);e.target.value='';}}/>
  </div>}
  {uploadMessage&&<p role="status" className="hint">{uploadMessage}</p>}
 </div>
  <div className="field"><label className="field-label" htmlFor="jf-location">Additional location keywords (optional)</label><input id="jf-location" value={location} onChange={e=>setLocation(e.target.value)} placeholder="Bengaluru, Hyderabad"/></div>
  <p className="hint">India eligibility is applied automatically. Jobs restricted to the US, Brazil or other foreign regions are excluded. Leaving this additional field empty includes Bengaluru, elsewhere in India and explicitly worldwide-eligible positions.</p>
  <div className="field"><label className="field-label" htmlFor="jf-boards">Optional company ATS boards</label><input id="jf-boards" value={boards} onChange={e=>setBoards(e.target.value)} placeholder="greenhouse:company-board, ashby:company-board"/></div>
  <p className="hint">The board field accepts public Greenhouse, Lever or Ashby board identifiers from companies you want to follow. No accounts or paid keys are needed to read their published postings.</p>
  <p className="hint">JobPilot uses your saved resume automatically. Upload again only if you want to add or change it.</p>
  <p className="hint">Only matching job titles are shown; unrelated occupations are excluded before resume scoring.</p>
  <div style={{display:"flex",gap:10,flexWrap:"wrap",marginBottom:14,alignItems:"center"}}><a className="btn outline" href={"https://www.google.com/search?q="+encodeURIComponent(query+" jobs "+(location||"Bengaluru India"))} target="_blank" rel="noopener noreferrer">Search Google Jobs ↗</a><a className="btn outline" href={"https://www.linkedin.com/jobs/search/?keywords="+encodeURIComponent(query)+"&location="+encodeURIComponent(location||"Bengaluru, Karnataka, India")} target="_blank" rel="noopener noreferrer">Search LinkedIn Jobs ↗</a><a className="btn outline" href={"https://www.google.com/search?q="+encodeURIComponent("site:workatastartup.com "+query+" "+(location||"remote OR India"))} target="_blank" rel="noopener noreferrer">Work at a Startup (YC) ↗</a><a className="btn outline" href={"https://www.google.com/search?q="+encodeURIComponent("site:instahyre.com "+query+" "+(location||"Bengaluru India"))} target="_blank" rel="noopener noreferrer">Instahyre jobs ↗</a><a className="btn outline" href={"https://www.google.com/search?q="+encodeURIComponent("site:jobs.lever.co "+query+" "+(location||"India OR remote"))} target="_blank" rel="noopener noreferrer">Search Lever-hosted jobs ↗</a><a className="btn outline" href={"https://www.ziprecruiter.in/jobs/search?q="+encodeURIComponent(query)+"&l="+encodeURIComponent(location||"Bengaluru, India")} target="_blank" rel="noopener noreferrer" style={{background:"#173b65",borderColor:"#173b65",color:"#fff",gap:8}}><img src="https://www.ziprecruiter.in/uploads/tenant/logo/11270/ziprecruiter-whitetext.png?v=20260319" alt="" style={{height:18,width:"auto",maxWidth:112,objectFit:"contain"}}/>India jobs ↗</a><a className="btn outline" href={"https://www.google.com/search?q="+encodeURIComponent("site:techreferrals.in "+query+" "+(location||"Bangalore India"))} target="_blank" rel="noopener noreferrer">TechReferrals search ↗</a><a className="btn outline" href="https://techreferrals.in/" target="_blank" rel="noopener noreferrer">Browse referral posts ↗</a></div>
  <p className="hint">Google, LinkedIn, Work at a Startup (YC), Instahyre, Lever-hosted job search, ZipRecruiter India and TechReferrals open targeted searches in a new tab; external listings are not imported or counted in JobPilot results unless they appear independently through a supported public feed. TechReferrals is a referral-lead source, so verify the original post and employer application link before applying. Lever is an applicant-tracking platform, not a central job board, so this searches publicly indexed employer postings hosted on jobs.lever.co. Apply directly on each employer's application page and check for any paid-service requirement.</p>
  <p className="hint">Only the search keywords are sent to the jobs source through a Cloudflare Pages Function. Your resume stays in this browser; the displayed score is keyword overlap, not an ATS score. Listings may have geographic restrictions.</p>
  <div style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'center'}}><button className="btn primary" disabled={busy} onClick={()=>void search()}>{busy?'Searching...':searched?'Refresh jobs':'Search India-eligible jobs'}</button><label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={onlyRelevant} onChange={e=>setOnlyRelevant(e.target.checked)}/> Hide low resume overlaps</label><label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={showUnconfirmed} onChange={e=>setShowUnconfirmed(e.target.checked)}/> Also show location-unverified jobs</label></div>
  {error&&<p role="alert" style={{marginTop:12}}>{error}</p>}
 </section>
 {searched&&<section className="panel" style={{padding:24,marginTop:18}}><h2>{visible.length} India-relevant jobs shown</h2>
  <p className="hint">Sorted by profile/resume match (highest first). Ties are ranked by role relevance, then direct employer and India-based listings. Profile match is keyword overlap, not an ATS prediction.</p>
  <p className="hint">{handledCount} previously actioned listing(s) are hidden by default. Your choices are saved in this browser and applied when the same listing appears again.</p>
  <div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'12px 0'}}><button className={'btn '+(resultView==='all'?'primary':'outline')} onClick={()=>setResultView('all')}>All</button><button className={'btn '+(resultView==='saved'?'primary':'outline')} onClick={()=>setResultView('saved')}>Saved</button><button className={'btn '+(resultView==='applied'?'primary':'outline')} onClick={()=>setResultView('applied')}>Applied</button><label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={showHandled} onChange={e=>setShowHandled(e.target.checked)}/> Include not interested / hidden / applied</label></div>
  <div style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap',marginBottom:12}}><label htmlFor="jf-source">Show sources</label><select id="jf-source" value={sourceFilter} onChange={e=>setSourceFilter(e.target.value)}><option value="all">All eligible sources (employer postings first)</option><option value="employer">Direct employer career boards</option><option value="feeds">Remote job feeds</option></select></div>
  <p className="hint">Direct employer postings from public Greenhouse, Lever and Ashby boards are ranked ahead of aggregator listings. This does not guarantee an employer will accept every application.</p>
  <div className="panel" style={{padding:14,margin:"12px 0",border:"1px solid var(--border, #dce6eb)"}}><strong>Additional job boards — Work at a Startup and Instahyre</strong><p className="hint" style={{margin:"6px 0 10px"}}>Open targeted searches for this role. These are external discovery sources and are not included in JobPilot’s verified vacancy count or profile-match ranking. Confirm the original listing is active, the location accepts India-based applicants, and the employer application route is genuine.</p><a className="btn outline" href={"https://www.google.com/search?q="+encodeURIComponent("site:workatastartup.com "+query+" "+(location||"remote OR India"))} target="_blank" rel="noopener noreferrer">Search YC startup jobs ↗</a> <a className="btn outline" href={"https://www.google.com/search?q="+encodeURIComponent("site:instahyre.com "+query+" "+(location||"Bengaluru India"))} target="_blank" rel="noopener noreferrer">Search Instahyre ↗</a></div><div className="panel" style={{padding:14,margin:"12px 0",border:"1px solid var(--border, #dce6eb)"}}><strong>TechReferrals — referral and hiring leads</strong><p className="hint" style={{margin:"6px 0 10px"}}>Search curated referral posts for this role and location. These leads are opened separately and are not included in the verified vacancy count or match ranking. Check the original post date, author instructions and employer application link.</p><a className="btn outline" href={"https://www.google.com/search?q="+encodeURIComponent("site:techreferrals.in "+query+" "+(location||"Bangalore India"))} target="_blank" rel="noopener noreferrer">Search TechReferrals for this role ↗</a> <a className="btn outline" href="https://techreferrals.in/" target="_blank" rel="noopener noreferrer">Browse all referral posts ↗</a></div>
  <p className="hint">Eligibility: {eligible.length} explicitly India/worldwide · {unconfirmed.length} not verified (hidden by default) · {restrictedCount} excluded for foreign-location restrictions. JobPilot cannot independently guarantee employer eligibility; verify each live application page.</p>
  <p className="hint">Sources checked: {Object.entries(sourceCounts).map(([source,count])=>source+" ("+count+")").join(" · ")||"No source statistics available"}. Counts reflect candidate job titles after foreign-only roles are removed, before your additional location and resume filters.</p>
  {sourceErrors.length>0&&<p className="hint">Some sources could not be reached: {sourceErrors.join(", ")}. The other sources remain available.</p>}
  <p className="hint">Listings come from public company career boards and free remote-job sources including <a href="https://remotive.com/" target="_blank" rel="noreferrer">Remotive</a>, <a href="https://himalayas.app/" target="_blank" rel="noreferrer">Himalayas</a>, <a href="https://jobicy.com/" target="_blank" rel="noreferrer">Jobicy</a>, <a href="https://www.arbeitnow.com/" target="_blank" rel="noreferrer">Arbeitnow</a> and <a href="https://remoteok.com/" target="_blank" rel="noreferrer">Remote OK</a>. Check each employer application page and location eligibility before applying; these public feeds do not guarantee that a role is still open or that every employer accepts India-based applicants.</p>
  {!resume.trim()&&<p className="hint">Add your resume text above to calculate matches.</p>}
  {visible.map(j=><article key={j.id} style={{padding:'16px 0',borderBottom:'1px solid #dce6eb'}}>
   <h3 style={{marginBottom:6}}>{j.title}</h3><p>{j.company} · {j.location} · {j.source}{j.salary?' · '+j.salary:''}</p>
   <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'stretch',margin:'10px 0'}}>
    <div style={{padding:'10px 14px',borderRadius:10,border:'1px solid var(--border, #dce6eb)',background:'var(--surface, #f7fafc)',minWidth:132}}>
     <div className="hint" style={{margin:0,fontSize:12}}>PROFILE MATCH</div>
     <strong style={{fontSize:26,lineHeight:1.4}}>{j.match.score===null?'—':j.match.score+'%'}</strong>
     <div className="hint" style={{margin:0,fontSize:11}}>{j.match.score===null?'Select or upload a readable resume':`${j.match.matched.length} of ${j.match.analyzed} detected skills matched`}</div>
     {j.match.score!==null&&<div role="progressbar" aria-label="Resume skill match" aria-valuemin={0} aria-valuemax={100} aria-valuenow={j.match.score} style={{height:6,background:'var(--border, #dce6eb)',borderRadius:8,overflow:'hidden',marginTop:8}}><div style={{height:'100%',width:j.match.score+'%',background:'var(--accent, #247a67)',borderRadius:8}}/></div>}
    </div>
    <div style={{padding:'10px 14px',borderRadius:10,border:'1px solid var(--border, #dce6eb)',background:'var(--surface, #f7fafc)',minWidth:132}}>
     <div className="hint" style={{margin:0,fontSize:12}}>ROLE MATCH</div>
     <strong style={{fontSize:22,lineHeight:1.4}}>{Math.round(j.occupation*100)}%</strong>
     <div className="hint" style={{margin:0,fontSize:11}}>Search title relevance</div>
    </div>
   </div>
   <p className="hint">{j.eligibility.status==='eligible'?'India/worldwide eligibility indicated':'Location eligibility unverified'} · Posted {postedDate(j.posted)}</p>
   {j.match.score!==null&&<div className="hint" style={{margin:'8px 0 12px'}}>
    <p style={{margin:'0 0 5px'}}><strong>Top matching skill:</strong> {j.match.bestMatch||'No clear skill overlap detected'}</p>
    <p style={{margin:'0 0 5px'}}><strong>Matched skills:</strong> {j.match.matched.length?j.match.matched.slice(0,10).join(' · '):'No detected overlap'}{j.match.matched.length>10?' · +'+(j.match.matched.length-10)+' more':''}</p>
    {j.match.score<100&&<p style={{margin:0}}><strong>Missing skills / keywords:</strong> {j.match.missing.length?j.match.missing.slice(0,10).join(' · '):'No additional gaps detected'}{j.match.missing.length>10?' · +'+(j.match.missing.length-10)+' more':''}. These are terms in the posting that were not detected in the selected resume.</p>}
   </div>}
   <p>{j.description.slice(0,350)}{j.description.length>350?'…':''}</p>
   <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
    <a className="btn primary" href={j.url} target="_blank" rel="noopener noreferrer">Open job &amp; apply ↗</a>
    {feedback[j.url]==='saved'?<button className="btn outline" onClick={()=>mark(j,'saved')}>✓ Saved</button>:<button className="btn outline" onClick={()=>mark(j,'saved')}>Save</button>}
    <button className="btn outline" onClick={()=>mark(j,'applied')}>Applied</button>
    <button className="btn outline" onClick={()=>mark(j,'not-interested')}>Not interested</button>
    <button className="btn outline" onClick={()=>mark(j,'hidden')}>Don’t show again</button>
   </div>
  </article>)}
  {!visible.length&&<p>No jobs with confirmed India/worldwide eligibility match these filters. You can optionally show location-unverified jobs, or try the Google Jobs and LinkedIn links above.</p>}
 </section>}
 </>;
}
