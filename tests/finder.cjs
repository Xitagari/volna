// Run with node tests/finder.cjs. No music service is contacted.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')
const html=read('Volna.html'),main=read('desktop/main.js')
function part(text,start,end){
 const i=text.indexOf(start),j=text.indexOf(end,i+1)
 assert(i>=0&&j>i,start)
 return text.slice(i,j)
}
const context={prefs:{},storePrefs(){},URL,sourceMode:'all',record:t=>({muted:t.muted}),
 can:()=>true,scoreEvent:()=>0,genre:()=>'',supportedSearch:true}
const code=part(html,'const SC_HOSTS=','// Keep each official Widget')+
 part(html,'const normalizeName=','const isImported=')+
 part(html,'function yaTrackId(','const isLikesLink=')+
 part(html,'function similarity(','let searchDelay')+
 part(html,'const queryIsLink=','function startFinding(')+
 part(html,'const feels=','function selectKind(')+
 part(html,'function matchEntities(','const avatarTasks=')
context.isLikesLink=()=>false
vm.runInNewContext(code,context)
assert.ok(context.vibeInfo('Музыка для ночной поездки').query.includes('night drive'))
assert.ok(context.vibeInfo('Хочу заниматься спортом').query.includes('workout'))
assert.ok(context.vibeInfo('Спокойная музыка').query.includes('chill'))
assert.equal(context.vibeInfo('Phonk').query,'Phonk')
const song=(artist,title,genre)=>({artist,title,sc:{genre}})
const synth=song('Luna','Clouds','Synthwave')
const rock=song('Example','Rock','Metal')
const hidden={...synth,muted:true}
context.tracks=[synth,rock,hidden]
context.onlineTerm='Clouds'
context.online=[rock,synth]
context.searchMode='cloud'
assert.equal(context.searchTracks('Clouds')[0],rock,'Keep SoundCloud order')
assert.equal(context.searchTracks('changed').length,0,'Discard results for a previous query')
context.searchMode='catalog'
assert.equal(context.searchTracks('Clouds')[0],synth,'Rank by relevance in Catalog')
context.searchMode='vibe'
assert.equal(context.searchTracks('ночная поездка')[0],synth)
assert.equal(context.searchTracks('ночная поездка').length,1)
context.rememberTerm('Alan Walker')
context.rememberTerm(' alan walker ')
context.rememberTerm('https://example.com/song.mp3?private=test')
context.rememberTerm('https://music.yandex.ru/track/32')
assert.deepEqual([...context.recentTerms()],['alan walker'])
for(let i=0;i<20;i++)context.rememberTerm('Запрос '+i)
assert.equal(context.recentTerms().length,12)
assert.equal(context.recentTerms()[0],'Запрос 19')
const get=async(url,args)=>{
 assert.equal(args.credentials,'omit')
 assert.equal(args.redirect,'error')
 if(url.includes('search/vibe'))return Response.json({items:[]})
 return new Response('<h2><a href="/abc">Artist</a></h2><h2><a href="/abc/love">Song</a></h2>'+
  '<h2><a href="/abc/sets/love">Album</a></h2><h2><a href="https://example.com">Skip</a></h2>')
}
const app={URL,Response,Buffer,AbortSignal,net:{fetch:get},playerPage:'',toolbar:''}
vm.runInNewContext(part(main,'function valid(','function from('),app)
async function test(){
 for(const [kind,match] of [['people','/abc'],['sounds','/abc/love'],['sets','/abc/sets/love']]){
  const req=new Request('https://app/sc/find?q=abc&kind='+kind)
  assert.deepEqual((await (await app.local(req)).json()).map(p=>p[0]),[match])
 }
 assert.equal((await app.local(new Request('https://app/sc/find?q=x&kind=invalid'))).status,400)
 const req=new Request('https://app/sc/desktop?kind=vibe&q=chill',{headers:{'X-Volna':'1'}})
 assert.equal((await app.local(req)).status,200)
 console.log('Search modes, recent queries and collection routes passed.')
}
test().catch(error=>{console.error(error);process.exitCode=1})
