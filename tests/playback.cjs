// Run with node tests/playback.cjs. The widget and clock are deterministic.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')
const html=read('Volna.html')
assert.equal(html,read('desktop/Volna.html'))
assert.doesNotMatch(html,/widgetPanel|cloudNotice|showProvider|id=(notice|dock|provider)\b/)
assert.match(html,/<div id=embed aria-hidden="true" inert>/)
function part(start,end){
 const i=html.indexOf(start),j=html.indexOf(end,i+1)
 assert(i>=0&&j>i,start)
 return html.slice(i,j)
}
const frames=[],timers=new Map()
let now=0,serial=0
function advance(ms){
 const end=now+ms
 while(true){
  const next=Array.from(timers).sort((a,b)=>a[1].when-b[1].when)[0]
  if(!next||next[1].when>end)break
  timers.delete(next[0]);now=next[1].when;next[1].run()
 }
 now=end
}
const song={title:'Берег',artist:'Море',like:true,sc:{url:'https://soundcloud.com/test/shore',id:'123',duration:136000}}
function slot(t,url=t.sc.url){
 const calls={}
 const player={
  bind(k,cb){calls[k]=cb},setVolume(){},getDuration(){},getCurrentSound(){},
  play(){calls.attempts=(calls.attempts||0)+1}
 }
 const host={remove(){calls.removed=true}}
 frames.push({calls,url})
 return {t,host,ready:true,promise:Promise.resolve({player,events:new Proxy({},{get:(_,key)=>key})})}
}
const prefs=new Map()
const context={
 URL,AbortSignal,sourceMode:'sc',supportedSearch:true,playSession:1,active:song,tracks:[],
 requestedPause:false,heard:0,loadingSong:true,wave:false,failures:0,
 vol:{value:40},audio:{pause(){}},liveSlot:slot(song),widget:null,
 makeSlot:slot,progress(){},prepareNext(){},storePrefs(){},
 ended(){assert.fail('stale end event')},
 setPlaying(on){context.playing=on},
 logFor(t){if(!prefs.has(t))prefs.set(t,{});return prefs.get(t)},
 record(t){return prefs.get(t)||{}},
 setTimeout(run,delay){timers.set(++serial,{run,when:now+delay});return serial},
 clearTimeout(id){timers.delete(id)}
}
vm.runInNewContext(part('function sameSC(','function add(')+
 part('const normalizeName=','const isImported=')+part('function similarity(','let searchDelay')+
 part('let retryingSession=','function resetPlayer(')+
 part('function dropWidget(','// The SQ endpoint'),context)
const progress={currentPosition:950,relativePosition:.007}
async function test(){
 const t={...song,yaDuration:136000}
 const copy={...song,sc:{...song.sc,id:'456',url:'https://soundcloud.com/test/second'}}
 assert.equal(context.backupMatch(t,[song,copy]),copy)
 for(const change of [{duration:149000},{title:'Берег (Remix)'},{preview:true},{blocked:true},{artist:'Тайга'}]){
  assert.equal(context.backupMatch(t,[{...copy,sc:{...copy.sc,...change}}]),null)
 }
 context.logFor(song).failure=Date.now()
 await context.startCloud(song,1)
 const first=frames[0].calls
 first.PAUSE();advance(5700)
 assert.equal(frames.length,1)
 first.PLAY_PROGRESS(progress);advance(20000)
 assert(context.playing&&!context.loadingSong&&!context.record(song).failure)
 context.dropWidget()
 context.liveSlot=slot(song)
 await context.startCloud(song,1)
 const stalled=frames[1].calls
 advance(9200);await new Promise(setImmediate)
 assert.equal(frames[2].url,'https://api.soundcloud.com/tracks/123')
 assert(stalled.removed)
 const retry=frames[2].calls
 retry.PLAY_PROGRESS(progress)
 stalled.ERROR();stalled.PAUSE();stalled.FINISH()
 assert(context.playing&&!context.loadingSong)
 retry.ERROR();await new Promise(setImmediate)
 assert(!context.playing&&!context.loadingSong&&!context.liveSlot)
 // One matching upload is allowed, even if it fails too.
 context.playSession++
 context.tracks=[song,copy]
 context.liveSlot=slot(song)
 await context.startCloud(song,2)
 frames[3].calls.ERROR();await new Promise(setImmediate)
 frames[4].calls.ERROR();await new Promise(setImmediate)
 assert.equal(frames[5].url,copy.sc.url)
 frames[5].calls.ERROR();await new Promise(setImmediate)
 advance(60000)
 assert.equal(frames.length,6)
 assert.equal(timers.size,0)
 assert.equal(context.active,song)
 assert(!context.playing&&!context.loadingSong&&song.like)
 console.log('Playback, startup pause, retries, source matching and stale events passed.')
}
test().catch(error=>{console.error(error);process.exitCode=1})
