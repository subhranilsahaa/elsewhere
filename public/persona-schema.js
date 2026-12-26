// Shared by Admin Studio and the Worker. Only repair unambiguous formatting.
const strings=['identity','universe','greeting','speech_style','knowledge_boundaries'];
const arrays=['aliases','motivations','values','traits','behavioral_rules','relationships','experiences','precedents','tags'];
const optional=['timeline','nuance','world_knowledge'];
const keys=new Set(['schema_version',...strings,...arrays,...optional]);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export function validatePersona(input){
 if(!object(input))throw new Error('Persona must be a single JSON object.');
 if(!('schema_version' in input)&&object(input.persona))throw new Error('Paste the inner persona object, not the outer "persona" wrapper.');
 let p=input;
 if(typeof p.schema_version==='string'&&p.schema_version.trim()==='1')p={...p,schema_version:1};
 if(p.schema_version!==1)throw new Error('schema_version must be the number 1 (example: "schema_version": 1).');
 if(JSON.stringify(p).length>100000)throw new Error('Persona exceeds the 100,000-character JSON limit.');
 const errors=[];
 for(const f of strings)if(typeof p[f]!=='string'||!p[f].trim())errors.push(f+' must be a non-empty string.');
 for(const f of arrays){
  if(!Array.isArray(p[f])||p[f].length>200){errors.push(f+' must be an array of at most 200 entries.');continue;}
  p[f].forEach((x,i)=>{
   const path=f+'['+i+']';
   if(f==='relationships'){
    if(!object(x)||typeof x.name!=='string'||typeof x.fact!=='string')errors.push(path+' must be an object with string "name" and "fact" fields.');
   }else if(f==='precedents'){
    if(!object(x)||typeof x.rule!=='string'||!Array.isArray(x.tags)||x.tags.some(t=>typeof t!=='string'))errors.push(path+' must have a string "rule" and an array of string "tags".');
   }else if(typeof x!=='string')errors.push(path+' must be a string.');
  });
 }
 if(errors.length)throw new Error(errors.slice(0,12).join('\n')+(errors.length>12?'\n… '+(errors.length-12)+' more errors.':''));
 return p;
}
export function parsePersonaInput(text){
 if(typeof text!=='string')throw new Error('Paste a JSON object or choose a JSON file.');
 const repairs=[];
 let source=text.trim();
 // Only accept one enclosing fence, never extract an arbitrary object from prose.
 const fenced=source.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```$/i);
 if(fenced){source=fenced[1];repairs.push('Removed the enclosing Markdown code fence.');}
 let raw;try{raw=JSON.parse(source)}catch(e){throw new Error('Invalid JSON. Paste only the complete object; check double quotes, commas and brackets. '+e.message);}
 const persona=validatePersona(raw);
 if(persona!==raw)repairs.push('Converted schema_version from the string "1" to the number 1.');
 const warnings=[];
 const extra=Object.keys(persona).filter(k=>!keys.has(k));
 if(extra.length)warnings.push('Extra fields are preserved but not used in roleplay: '+extra.join(', ')+'. Keep research notes outside the persona.');
 for(const f of optional)if(f in persona&&typeof persona[f]!=='string')warnings.push(f+' should be a string; replace this field with concise text.');
 return {persona,repairs,warnings};
}
