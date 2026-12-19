const {app,protocol,session,BrowserWindow,WebContentsView,ipcMain,Menu,shell,net}=require('electron')
const fs=require('node:fs/promises'),path=require('node:path')
protocol.registerSchemesAsPrivileged([{scheme:'volna',privileges:{standard:true,secure:true,supportFetchAPI:true}}])
const origin='volna://app',playerPage=origin+'/index.html',toolbar=origin+'/toolbar.html'
const preferences={sandbox:true,contextIsolation:true,nodeIntegration:false,preload:path.join(__dirname,'preload.js')}
let main,picker,view,full
function valid(s){return /^https:\/\/(?:(?:www|m)\.)?soundcloud\.com\/(?!search\/|discover\/|you\/|charts\/)[\w-]+\/(?:sets\/)?[\w-]+\/?(?:[?#].*)?$/.test(s)}
function sc(s){return /^https:\/\/(?:[a-z0-9-]+\.)?soundcloud\.com\//.test(s)}
// Fixed guest routes only. Never forward cookies, user headers or arbitrary URLs.
async function desktopCatalog(req,url){
 if(req.method!=='GET'||req.headers.get('X-Volna')!=='1')return new Response(null,{status:403})
 const kind=url.searchParams.get('kind'),id=url.searchParams.get('id')||'',q=(url.searchParams.get('q')||'').trim()
 let route
 if(kind==='vibe'&&q&&q.length<=200){
  route='/search/vibe?limit=48&q='+encodeURIComponent(q)
 }else if((kind==='catalog'||kind==='tracks')&&q&&q.length<=200){
  route=(kind==='catalog'?'/search/db/tracks':'/tracks')+'?limit=20&page=0&q='+encodeURIComponent(q)
 }else if((kind==='stream'||kind==='related')&&/^[1-9]\d{0,14}$/.test(id)){
  route='/tracks/'+encodeURIComponent('soundcloud:tracks:'+id)+(kind==='stream'?'/stream?quality=sq':'/related?limit=20&page=0')
 }else return new Response(null,{status:400})
 const endpoint='https://api.scnative.dev'+route
 if(kind==='stream'){
  // Electron net.fetch cancels manual redirects. Node fetch exposes Location.
  const answer=await fetch(endpoint,{credentials:'omit',redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(2800)})
  await answer.body?.cancel()
  const location=answer.headers.get('location')
  if(![301,302,303,307,308].includes(answer.status)||!location)throw Error()
  return Response.json({location:new URL(location,endpoint).href},{headers:{'Cache-Control':'no-store'}})
 }
 const answer=await net.fetch(endpoint,{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(4200)})
 if(!answer.ok)throw Error()
 let size=0
 const chunks=[]
 for await(const chunk of answer.body){
  if((size+=chunk.length)>2000000)throw Error()
  chunks.push(chunk)
 }
 return Response.json(JSON.parse(Buffer.concat(chunks).toString('utf8')),{headers:{'Cache-Control':'no-store'}})
}
async function local(req){
 try{
  const url=new URL(req.url)
  if(url.host!=='app')return new Response(null,{status:403})
  if(req.url===playerPage||req.url===toolbar){
   const file=req.url===playerPage?'Volna.html':'toolbar.html'
   return new Response(await fs.readFile(path.join(__dirname,file)),{headers:{'Content-Type':'text/html;charset=UTF-8'}})
  }
  if(url.pathname==='/sc/desktop')return await desktopCatalog(req,url)
  if(url.pathname==='/sc/meta'){
   const part=url.searchParams.get('path')||''
   if(req.headers.get('X-Volna')!=='1'||!/^\/[\w-]{1,120}\/(?:sets\/)?[\w-]{1,255}$/.test(part))return new Response(null,{status:400})
   const link='https://soundcloud.com'+part
   const response=await net.fetch(link,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(7000)})
   if(!response.ok)return new Response(null,{status:502})
   const buffers=[]
   let size=0
   for await(const chunk of response.body){
    if((size+=chunk.length)>2000000)throw Error()
    buffers.push(chunk)
   }
   const page=Buffer.concat(buffers).toString('utf8')
   const source=/window\.__sc_hydration\s*=\s*(\[[\s\S]*?\])\s*;?\s*<\/script>/.exec(page)
   const obj=source&&JSON.parse(source[1]).find(x=>x.hydratable===(part.split('/').length===4?'playlist':'sound'))?.data
   if(!obj||obj.permalink_url!==link||obj.sharing!=='public')return Response.json({})
   const p=obj.publisher_metadata||{}
   return Response.json({
    album:obj.is_album,count:obj.track_count,id:obj.id,title:obj.title,artist:obj.user?.username,credit:p.artist,isrc:p.isrc,
    duration:obj.duration,fullDuration:obj.full_duration,image:obj.artwork_url,
    policy:obj.policy,embed:obj.embeddable_by,streamable:obj.streamable
   })
  }
  if(url.pathname==='/sc/find'){
   const query=(url.searchParams.get('q')||'').trim()
   if(!query||query.length>200)return new Response(null,{status:400})
   const kind=url.searchParams.get('kind')||'sounds'
   if(!['sounds','sets','people'].includes(kind))return new Response(null,{status:400})
   const response=await net.fetch('https://soundcloud.com/search/'+kind+'?q='+encodeURIComponent(query),
     {credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)})
   if(!response.ok)return new Response(null,{status:502})
   const html=await response.text()
   const results=[]
   const pattern=/<h2>\s*<a href="(\/[\w-]+(?:\/(?:sets\/)?[\w-]+)?)"[^>]*>([^<]+)<\/a>/gi
   for(const [,path,title] of html.matchAll(pattern)){
    if(kind==='people'?!/^\/[\w-]+$/.test(path):!valid('https://soundcloud.com'+path)||(kind==='sets')!==path.includes('/sets/'))continue
    results.push([path,title.slice(0,320)])
    if(results.length>=20)break
   }
   return Response.json(results)
  }
  if(url.pathname==='/ya/tracks'){
   const ids=url.searchParams.get('ids')||''
   if(!/^\d{1,15}(,\d{1,15}){0,49}$/.test(ids)||req.headers.get('X-Volna')!=='1')return new Response(null,{status:400})
   return await net.fetch('https://api.music.yandex.net/tracks',{
    method:'POST',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'track-ids='+ids
   })
  }
  const link=new URL(url.searchParams.get('url'))
  if(url.pathname==='/import'&&/^music\.yandex\.(ru|com|kz|by)$/.test(link.host)){
   let p=link.pathname.replace(/\/$/,'')
   if(/^\/playlists\/[\w.-]+$/.test(p))p=p.replace('/playlists/','/playlist/')
   else if(!/^\/users\/[\w.@-]+\/playlists\/\d+$/.test(p))throw Error()
   return await net.fetch('https://api.music.yandex.net'+p,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(15000)})
  }
  if(url.pathname==='/sc/expand'){
   let s=link.href
   for(let i=0;i<4;i++){
    if(valid(s))return Response.json({link:s})
    if(!/^https:\/\/(on\.soundcloud\.com|soundcloud\.app\.goo\.gl)\/[\w-]+\/?$/.test(s))break
    const response=await fetch(s,{redirect:'manual',signal:AbortSignal.timeout(6000)})
    s=response.headers.get('location')
   }
  }
 }catch{}
 return new Response(null,{status:502})
}
function from(e,w){return w&&!w.isDestroyed()&&e.sender===w.webContents&&e.senderFrame===w.webContents.mainFrame}
function lock(w){
 w.webContents.on('will-navigate',e=>e.preventDefault())
 w.webContents.setWindowOpenHandler(({url})=>{
  if(sc(url)||/^https:\/\/audius\.co\/[\w.-]+\/[^/?#\s]+$/.test(url)||/^https:\/\/music\.yandex\.ru\/track\/\d+$/.test(url))shell.openExternal(url)
  return {action:'deny'}
 })
}
function choose(url){
 if(!valid(url)){picker.webContents.send('song','Сначала открой трек или плейлист по названию.');return}
 main.webContents.send('song',url)
 picker.close()
}
function search(query){
 if(picker)picker.close()
 const win=picker=new BrowserWindow({parent:main,width:1040,height:755,minWidth:770,minHeight:420,backgroundColor:'#17171b',title:'Поиск • SoundCloud',webPreferences:preferences})
 lock(win);win.loadURL(toolbar)
 const page=view=new WebContentsView({webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,partition:'persist:soundcloud'}})
 const site=page.webContents
 site.session.setPermissionRequestHandler((wc,p,cb)=>cb(false))
 site.session.setPermissionCheckHandler(()=>false)
 site.session.on('will-download',e=>e.preventDefault())
 win.contentView.addChildView(page)
 function resize(){const [width,height]=win.getContentSize();page.setBounds({x:0,y:62,width,height:height-62})}
 resize();win.on('resize',resize)
 win.on('closed',()=>{
  if(!site.isDestroyed())site.close()
  if(picker===win){picker=null;view=null}
 })
 site.on('will-navigate',(e,url)=>{if(!sc(url))e.preventDefault()})
 site.setWindowOpenHandler(({url})=>{if(sc(url))site.loadURL(url).catch(()=>{});return {action:'deny'}})
 site.on('context-menu',(e,p)=>{
  if(valid(p.linkURL))Menu.buildFromTemplate([{label:'Добавить в Волну',click:()=>choose(p.linkURL)}]).popup({window:win})
 })
 site.loadURL('https://soundcloud.com/search/sounds?q='+encodeURIComponent(query)).catch(()=>{
  if(!win.isDestroyed())win.webContents.send('song','Поиск недоступен. Проверь подключение.')
 })
}
ipcMain.on('search',(e,query)=>{if(from(e,main)&&typeof query==='string')search(query)})
ipcMain.on('action',(e,name)=>{
 if(!from(e,picker)||!view)return
 const site=view.webContents
 if(name==='close')picker.close()
 if(name==='back'&&site.navigationHistory.canGoBack())site.navigationHistory.goBack()
 if(name==='add')choose(site.getURL())
})
ipcMain.handle('focus-mode',(e,value)=>{
 if(from(e,main))main.setFullScreen(!!value)
})
ipcMain.handle('mini',e=>{
 if(!from(e,main))return
 if(full){
  main.setAlwaysOnTop(false);main.setMinimumSize(820,570);main.setBounds(full.bounds)
  if(full.max)main.maximize()
  full=null
 }else{
  full={bounds:main.getNormalBounds(),max:main.isMaximized()}
  if(full.max)main.unmaximize()
  main.setMinimumSize(400,310);main.setSize(490,320);main.setAlwaysOnTop(true)
 }
 return !!full
})
app.whenReady().then(()=>{
 protocol.handle('volna',local)
 session.defaultSession.setPermissionRequestHandler((wc,p,cb)=>cb(false))
 Menu.setApplicationMenu(null)
 main=new BrowserWindow({width:1320,height:892,minWidth:820,minHeight:570,backgroundColor:'#111115',title:'Волна',webPreferences:{...preferences,autoplayPolicy:'no-user-gesture-required'}})
 main.on('leave-full-screen',()=>main.webContents.send('normal-size'))
 lock(main)
 main.loadURL(playerPage)
 main.on('closed',()=>app.quit())
})
