// Run with node tests/desktop.cjs. All upstream services here are fixtures.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')
const assert=require('node:assert/strict')
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')
const html=read('Volna.html'),main=read('desktop/main.js')
function part(source,left,right){
 const i=source.indexOf(left),j=source.indexOf(right,i+1)
 assert(i>=0&&j>i,left)
 return source.slice(i,j)
}
const code=part(html,'const SC_HOSTS=','// Keep each official Widget')+
 part(html,'function sameSC(','function add(')+part(html,'const normalizeName=','const isImported=')+
 part(html,'function similarity(','let searchDelay')
const item={id:293,urn:'soundcloud:tracks:293',title:'Flickermood',duration:213886,sharing:'public',
 user:{username:'Forss'},permalink_url:'https://soundcloud.com/forss/flickermood',
 publisher_metadata:{isrc:'DE-P96-03-00042'}}
const context={URL,AbortSignal,supportedSearch:true,sourceMode:'sd',record:()=>({})}
vm.runInNewContext(code,context)
const track=context.catalogSong(item)
assert.equal(track.sc.id,'293')
assert.equal(track.sc.url,item.permalink_url)
assert.equal(track.sc.isrc,'DEP960300042')
assert.equal(context.allowed(track),true)
assert.equal(context.allowed(track,'au'),false)
assert.equal(context.allowed({au:{id:'xyz'}}),false)
assert.deepEqual([...context.catalogIds('sd')],['sc'])
for(const override of [{sharing:'private'},{streamable:false},{policy:'BLOCK'},{policy:'SNIP'},
 {full_duration:213886,duration:30000},{access:'blocked'},{kind:'playlist'},{urn:'soundcloud:tracks:1'},
 {urn:'soundcloud:users:293'},{id:0},{title:''},{user:{}},{embeddable_by:'none'}])
 assert.equal(context.catalogSong({...item,...override}),null)
async function test(){
 let urls=[],failed=false
 const link='https://stream.scnative.dev/test-track'
 const get=async (url,args)=>{
  urls.push(url)
  assert.equal(args.credentials,'omit')
  if(failed)return new Response('unavailable',{status:503})
  if(url.endsWith('/stream?quality=sq')){
   assert.equal(args.redirect,'manual')
   return new Response(null,{status:302,headers:{Location:link}})
  }
  assert.equal(args.redirect,'error')
  return Response.json({collection:url.includes('q=second')&&url.includes('/search/db/')?[]:
   [item,item,{...item,sharing:'private'},null]})
 }
 const bridge={URL,AbortSignal,Buffer,Response,net:{fetch:get},fetch:get}
 vm.runInNewContext(part(main,'async function desktopCatalog(','async function local(req)'),bridge)
 const dispatch=async (url,options)=>{
  const req=new Request(new URL(url,'https://app.test'),options)
  try{return await bridge.desktopCatalog(req,new URL(req.url))}
  catch{return new Response(null,{status:502})}
 }
 const opts={headers:{'X-Volna':'1'}}
 for(const url of ['?kind=stream&id=../3','?kind=stream&id=0','?kind=related&id=-42',
   '?kind=catalog&q=','?kind=tracks&q='+'a'.repeat(201),'?kind=unknown&id=1']){
  assert.equal((await dispatch('/sc/desktop'+url,opts)).status,400)
 }
 assert.equal((await dispatch('/sc/desktop?kind=tracks&q=x')).status,403)
 assert.equal(urls.length,0)
 let fallback=0
 context.findSC=async()=>{fallback++;return [track]}
 context.fetch=dispatch
 const [a,b]=await Promise.all([context.searchDesktop('Forss'),context.searchDesktop('Forss')])
 assert.equal(urls.length,1)
 assert.equal(urls[0],'https://api.scnative.dev/search/db/tracks?limit=20&page=0&q=Forss')
 assert.equal(a.length,1)
 assert.equal(b[0].sc.id,'293')
 const ya={title:'Flickermood',artist:'Forss',yaIsrc:'DEP960300042',yaDuration:213000}
 const matched=await context.versionsFor(ya,'Forss',()=>true,true,'sd')
 assert.equal(context.bestVersion(ya,matched).sc.id,'293')
 assert.equal(urls.length,1)
 assert.equal((await context.searchDesktop('second'))[0].title,item.title)
 assert.equal(urls.at(-1),'https://api.scnative.dev/tracks?limit=20&page=0&q=second')
 assert.equal(fallback,0)
 await context.desktopRows('related',293)
 assert.equal(urls.at(-1),'https://api.scnative.dev/tracks/soundcloud%3Atracks%3A293/related?limit=20&page=0')
 for(let i=0;i<2;i++)assert.equal(await context.desktopRequest('stream',293),link)
 assert.deepEqual(urls.slice(-2),Array(2).fill('https://api.scnative.dev/tracks/soundcloud%3Atracks%3A293/stream?quality=sq'))
 failed=true
 await context.searchDesktop('offline')
 assert.equal(fallback,1)
 const count=urls.length
 await context.searchDesktop('retry')
 assert.equal(urls.length,count)
 assert.equal(fallback,2)
 await context.searchDesktop('cancel',()=>false)
 assert.equal(fallback,2)
 failed=false
 context.fetch=async()=>Response.json({location:'https://scnative.dev.example.com/track'})
 await assert.rejects(context.desktopRequest('stream',293))
 console.log('SC Desktop search, matching, related tracks, ticket handling and fallback passed.')
}
test().catch(error=>{console.error(error);process.exitCode=1})
