import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePreferences} from '../src/dailyCatch/preferences.js';
import {fetchDiscoveries, filterDiscoveries,mapCrossref,isVisualModelPaper} from '../src/dailyCatch/discovery.js';
import {chooseCatch,paperKey,makeProfile,relevance,asLibraryPaper} from '../src/dailyCatch/engine.js';

test('settings are opt-in and deduplicated', ()=>{
  assert.deepEqual(normalizePreferences({interests:[' bird migration ','Bird Migration','marine ecology'],excluded:[' imaging ']}),{
    interests:['Bird Migration','marine ecology'],excluded:['imaging'],excludeVisualModels:false,includeAI:false
  });
});
test('visual filter is opt-in and only applies to discovery',()=>{
  const visual={id:'v',title:'Image segmentation for medical images',summary:''};
  const lang={id:'l',title:'Multilingual phonological representations',summary:'Compare against vision-language models.'};
  assert.equal(isVisualModelPaper(visual),true);
  assert.equal(isVisualModelPaper(lang),false);
  assert.equal(filterDiscoveries([visual,lang],{}).length,2);
  assert.deepEqual(filterDiscoveries([visual,lang],{excludeVisualModels:true}),[lang]);
  assert.deepEqual(filterDiscoveries([visual,lang],{excluded:['phonological']}),[visual]);
});
test('cross-discipline discovery queries configured keywords and handles incomplete results',async()=>{
  const calls=[];
  const fetcher=async url=>{
    calls.push(url);
    return {ok:true,json:async()=>({message:{items:[
      {DOI:'10.1234/fish',title:['Ocean fish ecology'],type:'journal-article',author:[{given:'A',family:'B'}],published:{'date-parts':[[2026,12,1]]},'container-title':['Marine Research']},
      {DOI:'10.1234/nonpaper',title:['Book'],type:'book'}
    ]}})};
  };
  const result=await fetchDiscoveries({preferences:{interests:['fish ecology','ocean chemistry']},today:'2026-12-27',fetcher});
  assert.equal(calls.length,2);
  assert.ok(calls.every(url=>url.includes('api.crossref.org')&&url.includes('from-pub-date')));
  assert.equal(result.papers.length,1);
  assert.equal(result.papers[0].venue,'Marine Research');
  assert.equal(result.papers[0].authors,'A B');
  assert.equal(asLibraryPaper(result.papers[0]).venue,'Marine Research');
});
test('no interest avoids sending requests; optional AI source fails gracefully',async()=>{
  let calls=0;
  const fetcher=async ()=>{calls++;throw Error('offline')};
  assert.deepEqual(await fetchDiscoveries({preferences:{},fetcher}),{papers:[],errors:[]});
  assert.equal(calls,0);
  const result=await fetchDiscoveries({preferences:{includeAI:true},fetcher});
  assert.equal(result.papers.length,0);assert.equal(result.errors.length,1);
});
test('explicit interests rank relevant papers',()=>{
  const profile=makeProfile([],['multilingual representation']);
  assert.ok(relevance({title:'Multilingual representation geometry'},profile)>relevance({title:'Fish ecology'},profile));
});
test('saved and previously caught titles are not discovered again; DOI and arXiv normalized',()=>{
  const saved={id:'s',title:'Already in Reef',url:'https://doi.org/10.1234/abc',isRead:true};
  const dup={title:'Already in Reef!',url:'https://arxiv.org/abs/2612.12345'};
  const old={title:'Seen',url:'https://doi.org/10.1234/old'};
  const next={title:'New concept',url:'https://doi.org/10.1234/new'};
  assert.equal(paperKey({url:'https://doi.org/10.48550/arXiv.2612.12345'}),paperKey(dup));
  const catchOfDay=chooseCatch({saved:[saved],discoveries:[dup,old,next],history:[{date:'2026-12-26',key:paperKey(old)}],today:'2026-12-27',interests:['concept'],random:()=>0});
  assert.equal(catchOfDay.key,paperKey(next));
});
test('backlog survives when discovery feed unavailable',()=>{
  const saved={id:'a',title:'A paper',isRead:false};
  assert.equal(chooseCatch({saved:[saved],random:()=>0}).category,'backlog');
  assert.equal(chooseCatch({saved:[{...saved,isRead:true}]}),null);
});
