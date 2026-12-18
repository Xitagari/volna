const {contextBridge,ipcRenderer}=require('electron')
if(process.isMainFrame)contextBridge.exposeInMainWorld('desktop',{
 search:q=>ipcRenderer.send('search',String(q).slice(0,200)),
 mini:()=>ipcRenderer.invoke('mini'),
 onSong:fn=>ipcRenderer.on('song',(_,url)=>fn(url)),
 action:name=>ipcRenderer.send('action',name)
})
