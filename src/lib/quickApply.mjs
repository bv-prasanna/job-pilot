import {matchResume,validEmail,clean} from './core.mjs';

export function parseRecipients(value){
 const parts=String(value||'').split(/[;,\s]+/).map(x=>x.trim()).filter(Boolean);
 if(!parts.length||parts.length>10||parts.some(x=>!validEmail(x)))throw Error('Enter 1 to 10 valid email addresses, separated by commas or semicolons');
 return [...new Set(parts.map(x=>x.toLowerCase()))];
}
const EVIDENCE=[
 ['java','Java'],['spring boot','Spring Boot'],['microservices','microservices'],['kafka','Kafka'],['aws','AWS'],['azure','Azure'],['gcp','Google Cloud'],['cloud','cloud architecture'],['kubernetes','Kubernetes'],['docker','Docker'],['system design','system design'],['architecture','architecture'],['leadership','engineering leadership'],['mentoring','mentoring'],['stakeholder','stakeholder collaboration'],['delivery','delivery ownership'],['agile','Agile delivery'],['react','React'],['python','Python'],['sql','SQL'],['testing','quality engineering'],['security','application security'],['scalability','scalable systems'],['distributed systems','distributed systems']
];
function has(text,term){return new RegExp('(^|[^a-z0-9])'+term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+')+'($|[^a-z0-9])','i').test(text);}
function evidence(jd,resume){
 return EVIDENCE.filter(([term])=>has(jd,term)&&has(resume,term)).map(([,display])=>display).slice(0,5);
}
export function quickApplyDraft({email,role,company='',jd='',resumeText='',sender='',recipientName=''}={}){
 const recipients=parseRecipients(email);
 const title=clean(role,160);if(!title)throw Error('Enter the role or position');
 const organization=clean(company,160),target=organization?' at '+organization:'';
 const description=clean(jd,18000),resume=clean(resumeText,60000);
 const fit=description&&resume?matchResume(resume,description,title):null;
 const skills=evidence(description||title,resume);
 const recruiter=clean(recipientName,80).replace(/[\r\n<>]/g,'').trim();
 const greeting=recruiter?'Hi '+recruiter+',':'Hello,';
 const senior=/manager|lead|director|head|architect|vp|vice president/i.test(title);
 const opening=senior
  ?'I’m reaching out to apply for the '+title+' position'+target+'. I bring 20+ years of software engineering and technology leadership experience, combining hands-on architectural depth with the ability to build, mentor and lead high-performing engineering teams.'
  :'I’m reaching out to apply for the '+title+' position'+target+'. I bring 20+ years of software engineering experience across platform engineering, cloud-native systems and cross-functional delivery.';
 const highlights=[
  'Led a 32-member, cross-functional engineering organisation across a $2M+ programme portfolio, achieving 100% on-time delivery.',
  'Scaled Jio’s IoT platform from 1M to 100M+ connected devices while sustaining 99.99% availability, and led data platforms processing 50TB+ per day.',
  'Led delivery of 25+ microservices for a short-video platform serving 10M+ users, while reducing AWS infrastructure costs by 30%.',
  'Led AI/ML and e-commerce engineering teams, delivering models with sub-300ms latency and improving model accuracy by 25%.'
 ];
 const technical=skills.length
  ?'The role’s focus on '+skills.slice(0,4).join(', ')+' aligns with areas I have led and delivered in production. I would be glad to walk you through the relevant architecture, engineering decisions and business outcomes.'
  :description&&resume
  ?'I have reviewed the role requirements and see a strong opportunity to bring my experience in engineering strategy, architecture, people leadership and execution to your team. I would welcome a conversation about the outcomes you need this role to deliver.'
  :'My experience spans engineering strategy and roadmaps, distributed systems and microservices, cloud and DevOps, AI/ML integration, stakeholder management, and people development. I focus on translating business priorities into clear technical direction, predictable delivery and sustainable engineering practices.';
 const body=greeting+'\\n\\n'
  +opening+'\\n\\n'
  +'A few relevant outcomes from my recent leadership roles:\\n'
  +highlights.map(item=>'• '+item).join('\\n')
  +'\\n\\n'+technical
  +'\\n\\nI’ve attached my resume for your review. If my background aligns with what you’re looking for, I would value the opportunity to discuss how I can help strengthen your engineering organisation, accelerate delivery and build scalable, reliable platforms.'
  +'\\n\\nThank you for your time and consideration.'
  +'\\n\\nRegards,\\n'+(clean(sender,100)||'Prasanna Kumar BV')
  +'\\n+91 9844274556 | bv.prasannakumar@gmail.com'
  +'\\nwww.bvprasanna.com | www.linkedin.com/in/prasannakumarbv';
 return {to:recipients.join(', '),recipients,subject:'Application: '+title+target+' | Engineering & Platform Leadership',body,match:fit};
}
const base64=bytes=>{let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(out);};
const wrap=s=>s.match(/.{1,76}/g)?.join('\r\n')||'';
export async function gmailRawWithAttachment({to,subject,body,file}){
 const recipients=parseRecipients(to);
 if(!subject.trim()||!body.trim())throw Error('Subject and message are required');
 if(!file||file.size===0||file.size>7*1024*1024)throw Error('Attach a resume smaller than 7 MB');
 const extension=file.name.toLowerCase().split('.').pop();
 if(!['pdf','doc','docx'].includes(extension))throw Error('Resume must be PDF, DOC or DOCX');
 const bytes=new Uint8Array(await file.arrayBuffer());
 const boundary='jobpilot_'+crypto.randomUUID().replace(/-/g,'');
 const mime=extension==='pdf'?'application/pdf':extension==='doc'?'application/msword':'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
 const safeName=file.name.replace(/[^a-zA-Z0-9._ -]/g,'_').slice(0,120);
 const safeSubject=base64(new TextEncoder().encode(subject.replace(/[\r\n]/g,' ').slice(0,300)));
 const parts=[
  'To: '+recipients.join(', '),
  'Subject: =?UTF-8?B?'+safeSubject+'?=',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="'+boundary+'"',
  '',
  '--'+boundary,
  'Content-Type: text/plain; charset=UTF-8',
  'Content-Transfer-Encoding: base64',
  '',
  wrap(base64(new TextEncoder().encode(body))),
  '--'+boundary,
  'Content-Type: '+mime+'; name="'+safeName+'"',
  'Content-Disposition: attachment; filename="'+safeName+'"',
  'Content-Transfer-Encoding: base64',
  '',
  wrap(base64(bytes)),
  '--'+boundary+'--',
  ''
 ];
 return base64(new TextEncoder().encode(parts.join('\r\n'))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
