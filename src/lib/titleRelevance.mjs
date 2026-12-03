// Title relevance is a normalized 0–1 score so the UI can display a real percentage.
// Occupation mismatch is a hard exclusion; related leadership titles receive partial credit.
const noise=new Set(['job','jobs','role','position','senior','junior','the','and','or','for','with','in','at','remote','bengaluru','bangalore','india']);
const groups=[
 ['civil','structural','construction','site engineer','highway','geotechnical'],
 ['software','backend','frontend','fullstack','full-stack','java','spring','developer','programmer','devops','platform','sre','cloud','data engineer'],
 ['mechanical','automotive','manufacturing','hvac'],
 ['electrical','electronics','embedded','power systems'],
 ['chemical','process engineer','petrochemical']
];
const normalize=s=>String(s||'').toLowerCase().replace(/[^a-z0-9+]+/g,' ').trim();
function domain(text){const t=' '+normalize(text)+' ';return groups.findIndex(words=>words.some(w=>t.includes(' '+w+' ')));}
export function titleRelevance(query,title){
 const q=normalize(query),t=normalize(title);
 if(!q||!t)return 0;
 const qdomain=domain(q),tdomain=domain(t);
 if(qdomain>=0&&tdomain>=0&&qdomain!==tdomain)return -1;
 const softwareManagement=/(?:engineering manager|software development manager|software engineering manager|ai platform lead)/.test(q)&&qdomain!==0&&qdomain!==2&&qdomain!==3&&qdomain!==4;
 if(softwareManagement&&[0,2,3,4].includes(tdomain))return -1;
 const terms=q.split(' ').filter(v=>v.length>2&&!noise.has(v));
 const hits=terms.filter(term=>t.split(' ').includes(term)).length;
 if(t.includes(q))return 1;
 if(terms.length&&hits===terms.length)return 0.9;
 if(terms.length>1&&hits>=Math.ceil(terms.length*0.6))return 0.75;
 if(terms.length===1&&hits===1)return 0.7;
 if(softwareManagement&&/(?:head|director|manager|lead).{0,25}(?:engineering|software|backend|platform)|(?:engineering|software|backend|platform).{0,25}(?:head|director|manager|lead)/.test(t))return 0.65;
 return 0;
}
