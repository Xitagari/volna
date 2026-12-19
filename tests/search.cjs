// Run with node tests/search.cjs. Tests use the shared player code without contacting a music service.
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const assert=require('node:assert/strict')
const html=fs.readFileSync(path.join(__dirname,'../Volna.html'),'utf8')
assert.equal(html,fs.readFileSync(path.join(__dirname,'../desktop/Volna.html'),'utf8'))
const core=html.slice(html.indexOf('const normalizeName='),html.indexOf('const isImported='))
const search=html.slice(html.indexOf('function similarity('),html.indexOf('let searchDelay'))
const context={sourceMode:'sc',supportedSearch:true,record:t=>t.muted?{muted:true}:{},genre:()=>''}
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
const urlHelpers=html.slice(html.indexOf('function asURL('),html.indexOf('function isSC('))
const singleTrack=html.slice(html.indexOf('function yaTrackId('),html.indexOf('const isLikesLink='))
const {yaTrackId}=vm.runInNewContext(urlHelpers+singleTrack+';({yaTrackId})',{URL})
assert.equal(yaTrackId('https://music.yandex.ru/album/893/track/15?utm_source=share'),'15')
assert.equal(yaTrackId('music.yandex.kz/track/54/'),'54')
assert.equal(yaTrackId('https://music.yandex.ru.example.org/track/15'),'')
assert.equal(yaTrackId('https://music.yandex.ru/track/15/other'),'')
assert.equal(yaTrackId('https://music.yandex.ru/playlists/lk.111'),'')
const {recordingCode,rememberArtistSource,matchDetails}=context
assert.equal(recordingCode('de-p96-03-00042'),'DEP960300042')
assert.equal(recordingCode('not an ISRC'),'')
const withCode={...target,yaIsrc:'DEP960300042'}
const single=song('forss','Flickermood',{duration:213886,isrc:'DEP960300042'})
const reissue=song('forss-music','Flickermood',{duration:213353,isrc:'DEP960300042'})
const other=song('forss','Flickermood',{duration:213100,isrc:'DEAAA2200001'})
assert.equal(bestVersion(withCode,[other,single]),single)
assert.equal(bestVersion(withCode,[other]),null)
assert.ok(bestVersion(target,[single,reissue]))
assert.equal(bestVersion(target,[single,other]),null)
assert.equal(bestVersion(withCode,[song('forss','Flickermood (Live)',{isrc:single.sc.isrc})]),null)
assert.equal(bestVersion(target,[song('forss','Flickermood',{preview:true})]),null)
assert.equal(bestVersion(target,[song('forss','Flickermood',{blocked:true})]),null)
assert.equal(bestVersion(target,[song('forss','Flickermood',{credit:'Unrelated Composer'})]),null)
assert.equal(bestVersion(target,[song('label','Flickermood',{credit:'Forss',duration:214000})])?.artist,'label')
assert.equal(bestVersion(target,[song('forss','Flickermood',{duration:180000}),single]),single)
assert.equal(bestVersion(target,[song('forss','Flickermood (Original Mix)')])?.artist,'forss')
test('Кино','Группа крови','label','Kino - Gruppa krovi (Official Video)',true)
test('Артист','Моя песня','label','Артист feat. Гость - Моя песня',true)
test('Артист','Моя песня','label','Артист - Моя песня (ускоренная)',false)
test('Артист','Моя песня','label','Артист - Моя песня (минус)',false)
test('Alan Walker','Faded','Alan Walker','Faded (Radio Edit)',false)
test('Alan Walker','Faded','Alan Walker','Faded (Sped Up)',false)
test('Singer','Song (Live)','Singer','Song (Live)',true)
const duo={title:'New Track',artist:'Singer, Friend',yaArtist:'Singer',yaArtists:['Singer','Friend']}
assert.ok(bestVersion(duo,[song('label','Singer & Friend — New Track')]))
const upload=(id,track,artist='Singer')=>song(artist,track,{url:'https://soundcloud.com/'+id+'/release'})
const order={artist:'Singer',title:'New Track'}
const a=upload('artist-page',order.title),b=upload('another-page',order.title)
const manual={...upload('artist-page','Other Song'),yaManual:true}
assert.equal(bestVersion(order,[a,b]),null)
rememberArtistSource(order,[manual])
assert.equal(bestVersion(order,[b,a]),a)
assert.equal(bestVersion(order,[upload('artist-page','New Track (remix)')]),null)
assert.equal(bestVersion(order,[upload('artist-page','New Track','Wrong Artist')]),null)
rememberArtistSource(order,[manual,{...upload('another-page','Old Track'),yaManual:true}])
assert.equal(bestVersion(order,[a,b]),null)
rememberArtistSource(order,[{...manual,yaManual:false,yaAuto:true}])
assert.equal(bestVersion(order,[a,b]),null)
assert.equal(matchDetails(order,a).accept,true)
async function fallback(){
 const calls=[]
 context.findSC=async term=>{calls.push(term);return term==='Forss'?[correct]:[]}
 const misspelled={artist:'Forss',title:'Flickermod'}
 const hits=await context.versionsFor(misspelled,'Forss Flickermod',()=>true)
 assert.equal(bestVersion(misspelled,hits),correct)
 assert.deepEqual(calls,['Forss Flickermod','Flickermod','Forss'])
 calls.length=0
 await context.versionsFor(misspelled,'Forss Flickermod',()=>false)
 assert.equal(calls.length,0)
 // A request interrupted after search must not lead to more network calls.
 let running=true
 context.findSC=async()=>{running=false;return [a]}
 assert.equal((await context.versionsFor(order,'Singer New Track',()=>running)).length,0)
 const requests=[]
 context.URL=URL
 context.AbortSignal=AbortSignal
 context.fetch=async (url,options)=>{
  assert.equal(options.headers['X-Volna'],'1')
  requests.push(url)
  const short=decodeURIComponent(url).includes('/clip/')
  return {ok:true,json:async()=>({title:'Faded',artist:'Alan Walker',credit:'Alan Walker',
   isrc:'NO-G84-15-49010',duration:short?30000:212670,fullDuration:212670,policy:short?'SNIP':'MONETIZE'})}
 }
 const first=upload('clip','Faded','label'),second=upload('full','Faded','label')
 context.findSC=async()=>[first,second]
 const ya={title:'Faded',artist:'Alan Walker',yaDuration:212100,yaIsrc:'NOG841549010'}
 const checked=await context.versionsFor(ya,'Alan Walker Faded',()=>true)
 assert.equal(bestVersion(ya,checked).sc.url,second.sc.url)
 assert.equal(checked[1].sc.preview,true)
 assert.equal(first.sc.duration,undefined,'metadata lookup must not edit a saved entry')
 await context.versionsFor(ya,'Alan Walker Faded',()=>true)
 assert.equal(requests.length,2,'repeat lookups should reuse metadata')
 assert.equal(await context.soundInfo('https://example.com/a/b'),null)
 const ru={artist:'Кино',title:'Группа крови'}
 context.findSC=async q=>q==='kino gruppa krovi'?[song('kino','Gruppa krovi')]:[]
 context.fetch=async()=>{throw Error('offline')}
 const transliterated=await context.versionsFor(ru,'Кино Группа крови',()=>true)
 assert.equal(bestVersion(ru,transliterated)?.title,'Gruppa krovi')


 // An unavailable service must not prevent a match from the other catalog.
 const sameRelease=vm.runInNewContext(urlHelpers+';sameRelease',context)
 const item={id:'AbC3q',title:'Faded',user:{name:'Alan Walker',handle:'alan'},
  duration:212,permalink:'/alan/faded',is_streamable:true,is_stream_gated:false,
  access:{stream:true},isrc:'NOG841549010'}
 const au=context.fromAudius(item)
 assert.equal(au.au.duration,212000)
 assert.equal(au.au.url,'https://audius.co/alan/faded')
 assert.equal(context.allowed(au,'au'),true)
 assert.equal(context.allowed(au,'sc'),false)
 assert.equal(context.allowed(correct,'au'),false)
 assert.equal(context.allowed({file:true},'local'),true)
 assert.equal(context.catalogIds('local').length,0)
 assert.equal(sameRelease(au,faded),false)
 assert.equal(sameRelease(au,context.fromAudius(item)),true)
 for(const override of [{access:{stream:false}},{is_stream_gated:true},{is_streamable:false},
   {is_unlisted:true},{is_available:false},{permalink:'//example.net/song'},{id:'12/other'}]){
  assert.equal(context.fromAudius({...item,...override}),null)
 }
 assert.equal(context.audiusLink('https://audius.co/alan/faded?x=1'),au.au.url)
 assert.equal(context.audiusLink('https://audius.co.example.org/alan/faded'),'')
 assert.equal(context.audioLink('http://example.org/song.mp3'),'')
 assert.equal(context.audioLink('https://example.org/song.mp3?x=1'),'https://example.org/song.mp3?x=1')
 let auCalls=0,scCalls=0
 context.findSC=async()=>{scCalls++;throw Error('offline')}
 context.fetch=async (url,options)=>{
  assert.ok(url.startsWith('https://api.audius.co/v1/tracks/search?'))
  assert.equal(options.credentials,'omit')
  auCalls++
  return {ok:true,json:async()=>({data:[item,{...item,is_stream_gated:true}]})}
 }
 const find=mode=>context.versionsFor(ya,'Alan Walker Faded',()=>true,false,mode)
 const only=await find('au')
 assert.equal(bestVersion(ya,only).au.id,item.id)
 assert.equal(scCalls,0)
 assert.equal(auCalls,1)
 assert.equal(bestVersion(ya,await find('all')).au.id,item.id)
 assert.equal(scCalls,1)
 assert.equal(auCalls,2)
 context.fetch=async()=>{throw Error('offline')}
 context.findSC=async()=>[second]
 assert.equal(bestVersion(ya,await find('all')).sc.url,second.sc.url)
 await assert.rejects(find('au'),/Сервисы не ответили/)
 console.log('Matching and search tests passed.')
}
fallback().catch(err=>{console.error(err);process.exitCode=1})
