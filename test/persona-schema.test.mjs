import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parsePersonaInput,validatePersona} from '../public/persona-schema.js';
import {validatePersona as serverValidate,compilePersona} from '../src/persona.js';
const raw=readFileSync(new URL('../public/persona-example.json',import.meta.url),'utf8');
const example=JSON.parse(raw);
test('complete downloadable example passes the shared Studio and server validator',()=>{
 assert.equal(serverValidate,validatePersona);
 assert.equal(validatePersona(example),example);
 assert.deepEqual(parsePersonaInput(raw),{persona:example,repairs:[],warnings:[]});
 assert.match(compilePersona(example),/Mara Voss/);
});
test('repair numeric string schema version without mutating input',()=>{
 const original={...example,schema_version:'1',provenance:{package_id:'example'}};
 const result=parsePersonaInput(JSON.stringify(original));
 assert.equal(original.schema_version,'1');assert.equal(result.persona.schema_version,1);
 assert.deepEqual(result.persona.provenance,original.provenance);
 assert.match(result.repairs[0],/Converted/);assert.match(result.warnings[0],/provenance/);
 assert.equal(serverValidate(original).schema_version,1);
});
test('accept single JSON fence, reject extra text and wrapper',()=>{
 assert.deepEqual(parsePersonaInput('```json\n'+raw.trim()+'\n```').persona,example);
 assert.throws(()=>parsePersonaInput('Here is my persona:\n'+raw),/Invalid JSON/);
 assert.throws(()=>parsePersonaInput(JSON.stringify({persona:example})),/inner persona/);
});
test('show indexed errors and do not invent or coerce malformed fields',()=>{
 const malformed={...example,identity:'',traits:[{trait:'bold'}],relationships:[{name:'Other'}],precedents:[{rule:'rule',tags:[3]}]};
 assert.throws(()=>parsePersonaInput(JSON.stringify(malformed)),e=>['identity','traits[0]','relationships[0]','precedents[0]'].every(x=>e.message.includes(x)));
 for(const version of [2,'v1','2',true,null])assert.throws(()=>validatePersona({...example,schema_version:version}),/number 1/);
 assert.throws(()=>validatePersona({...example,tags:Array(201).fill('x')}),/200 entries/);
 assert.throws(()=>validatePersona({...example,nuance:'x'.repeat(100000)}),/100,000/);
});
