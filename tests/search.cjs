// Run with node tests/search.cjs. Tests use the shared player code without contacting a music service.
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const assert=require('node:assert/strict')
const html=fs.readFileSync(path.join(__dirname,'../Volna.html'),'utf8')
assert.equal(html,fs.readFileSync(path.join(__dirname,'../desktop/Volna.html'),'utf8'))
const core=html.slice(html.indexOf('const normalizeName='),html.indexOf('const isImported='))
const search=html.slice(html.indexOf('function similarity('),html.indexOf('let searchDelay'))
const context={record:t=>t.muted?{muted:true}:{},genre:()=>''}
vm.runInNewContext(core+search,context)
const {bestVersion,rankForQuery}=context
const song=(artist,title,extra={})=>({artist,title,sc:{artist,title,url:'https://soundcloud.com/'+artist+'/song',...extra}})
function test(artist,title,author,name,expected){
 const target={artist,title},candidate=song(author,name)
 assert.equal(!!bestVersion(target,[candidate]),expected,title+' → '+author+' / '+name)
}
test('Alan Walker','Faded','alanwalker','Faded',true)
test('Алан Уокер','Потерянный свет','alan-uoker','Потеряный свет (Official Audio)',true)
test('Кино','Группа крови','kino','Gruppa krovi',true)
test('Артём','Звёзды','Артем','Звезды',true)
test('Alan Walker','Fdaed','alanwalker','Faded',true)
test('The Weeknd','Blinding Lights','uploader','The Weeknd - Blinding Lights (Lyrics)',true)
test('The Weeknd','Blinding Lights','another','Blinding Lights',false)
test('Кино','Группа крови','кино','Группа крови (кавер)',false)
test('Кино','Песня 1','кино','Песня 2',false)
test('Queen','Love','Queen','Live',false)
test('Forss','Flickermood','forss','Flickermood (Remix)',false)
test('Forss','Flickermood','forss','Flickermood [sped up]',false)
test('Artist','Road (Live)','Artist','Road',false)
const target={artist:'Forss',title:'Flickermood',yaDuration:213000}
assert.equal(bestVersion(target,[song('forss','Flickermood',{duration:30000})]),null)
assert.equal(bestVersion(target,[song('a','Forss - Flickermood'),song('b','Forss - Flickermood')]),null)
const correct=song('forss','Flickermood')
assert.equal(bestVersion(target,[song('forss-music','Flickermood'),correct]),correct)
const rows=[song('Кино','Группа крови'),correct,song('other','Song')]
assert.equal(rankForQuery(rows,'Gruppa krovi')[0],rows[0])
assert.equal(rankForQuery(rows,'Форсс Flickermod')[0],correct)
assert.equal(rankForQuery(rows,'крови кино')[0],rows[0])
assert.equal(rankForQuery(rows,'Flickermood')[0],correct)
const faded=song('Alan Walker','Faded')
assert.equal(rankForQuery([faded],'alanwalkr')[0],faded)
assert.equal(rankForQuery([faded],'walekr fade')[0],faded)
assert.equal(rankForQuery([faded],'fade walker')[0],faded)
assert.equal(rankForQuery([faded],'unrelated').length,0)
assert.equal(rankForQuery([{...faded,muted:true}],'faded').length,0)
async function fallback(){
 const calls=[]
 context.findSC=async term=>{calls.push(term);return term==='Forss'?[correct]:[]}
 const misspelled={artist:'Forss',title:'Flickermod'}
 const hits=await context.versionsFor(misspelled,'Forss Flickermod',()=>true)
 assert.equal(bestVersion(misspelled,hits),correct)
 assert.deepEqual(calls,['Forss Flickermod','Flickermod','Forss'])
 calls.length=0
 await context.versionsFor(misspelled,'Forss Flickermod',()=>false)
 assert.equal(calls.length,1)
 console.log('Matching and search tests passed.')
}
fallback().catch(err=>{console.error(err);process.exitCode=1})
