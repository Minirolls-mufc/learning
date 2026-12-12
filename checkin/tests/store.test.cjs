const {test}=require('node:test');
const assert=require('node:assert/strict');
const Store=require('../js/store.js');
const base=()=>({version:1,categorySchema:2,categories:[{id:'math-en',name:'英文数学'}],templates:[{id:'math',name:'数学练习',category:'math-en',active:true}],items:[],tombstones:{categories:{},templates:{},items:{}}});
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)}};
const item=(id,at,actor='A')=>({id,templateId:'math',period:'2026-12-11',title:'数学练习',category:'math-en',categoryName:'英文数学',icon:'',note:'',status:'todo',duration:null,completedDate:null,_updatedAt:at,_actor:actor,_createdAt:at,_order:0});
test('fresh defaults never overwrite previously edited cloud templates',()=>{
 const local=base(),remote=base();remote.templates[0]={...remote.templates[0],name:'云端新名称',_updatedAt:100,_actor:'B'};
 assert.equal(Store.merge(local,remote).templates[0].name,'云端新名称');
});
test('different devices adding different records converge in either merge order',()=>{
 const a=base(),b=base();a.items=[item('a',10)];b.items=[item('b',20,'B')];
 assert.deepEqual(Store.merge(a,b),Store.merge(b,a));assert.equal(Store.merge(a,b).items.length,2);
});
test('newer changes win for the same record, preserving historical snapshot fields',()=>{
 const a=base(),b=base();a.items=[item('a',10)];b.items=[{...item('a',20,'B'),note:'新备注',status:'done',duration:12,completedDate:'2026-12-12'}];
 const result=Store.merge(a,b).items[0];assert.equal(result.note,'新备注');assert.equal(result.duration,12);assert.equal(result.title,'数学练习');
});
test('removal tombstones stop old devices resurrecting tasks',()=>{
 const a=base(),b=base();a.items=[item('a',10)];b.tombstones.items.a={_updatedAt:20,_actor:'B'};
 assert.equal(Store.merge(a,b).items.length,0);assert.equal(Store.merge(Store.merge(a,b),a).items.length,0);
});
test('save stamps only changed records and uses monotonic time across clock rollback',()=>{
 let clock=100;const store=Store.create(base(),{storage:storage(),actor:'A',now:()=>clock});
 let s=store.get();s.templates[0].name='第一次';s=store.save(s);const first=s.templates[0]._updatedAt;assert.equal(s.categories[0]._updatedAt,0);
 clock=50;s.templates[0].name='第二次';s=store.save(s);assert.ok(s.templates[0]._updatedAt>first);assert.equal(s.templates[0]._createdAt,0);
});
test('edits after receiving a remote record use a newer logical timestamp',()=>{
 const store=Store.create(base(),{storage:storage(),actor:'A',now:()=>10}),remote=base();remote.templates[0]._updatedAt=1000;remote.templates[0]._actor='B';
 let s=store.replace(remote);s.templates[0].name='本机更新';s=store.save(s);assert.ok(s.templates[0]._updatedAt>1000);
});
test('a local removal persists a deletion marker',()=>{
 const store=Store.create({...base(),items:[item('a',10)]},{storage:storage(),actor:'A',now:()=>100});const next=store.get();next.items=[];const result=store.save(next);assert.ok(result.tombstones.items.a._updatedAt>10);
});
test('known category order is stable and custom categories are retained',()=>{
 const a=base(),b=base();a.categories=[{id:'sport',name:'运动'},{id:'custom',name:'自定义'}];
 assert.deepEqual(Store.merge(a,b).categories.map(c=>c.id),['math-en','sport','custom']);
});
test('export excludes credentials and local-only fields',()=>{
 const result=Store.pack({...base(),credentials:{key:'not-exported'},demoDate:'2026-12-12'});assert.equal(result.credentials,undefined);assert.equal(result.demoDate,undefined);
});
test('invalid and duplicate records are rejected before merge',()=>{
 assert.throws(()=>Store.normalize({...base(),items:[{...item('a',1),status:'done',duration:0,completedDate:'2026-12-12'}]}));
 assert.throws(()=>Store.normalize({...base(),items:[item('a',1),item('a',2)]}));
});

const Icons=require('../js/task-icons.js');
test('legacy titles receive distinct recommendations and manual choices take priority',()=>{
 assert.equal(Icons.resolve({title:'口算',category:'math-zh'}),'abacus');
 assert.equal(Icons.resolve({name:'写字课',category:'chinese'}),'handwriting');
 assert.equal(Icons.resolve({name:'课文朗读',category:'chinese'}),'microphone');
 assert.equal(Icons.resolve({name:'口算',category:'math-zh',iconId:'trophy'}),'trophy');
 assert.equal(Icons.resolve({name:'口算',iconId:'future-icon'}),'abacus');
});
test('icon selections survive cloud merge and export while old backups still load',()=>{
 const a=base(),b=base();a.templates[0]={...a.templates[0],iconId:'tangram',_updatedAt:20,_actor:'A'};
 b.items=[{...item('a',30,'B'),iconId:'notebook'}];const result=Store.pack(Store.merge(a,b));
 assert.equal(result.templates[0].iconId,'tangram');assert.equal(result.items[0].iconId,'notebook');
 assert.doesNotThrow(()=>Store.normalize(base()));assert.throws(()=>Store.normalize({...base(),templates:[{...base().templates[0],iconId:{}}]}));
});
