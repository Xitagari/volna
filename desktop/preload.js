const {contextBridge,ipcRenderer}=require('electron')
if(process.isMainFrame)contextBridge.exposeInMainWorld('desktop',{
 search:q=>ipcRenderer.send('search',String(q).slice(0,200)),
 full:value=>ipcRenderer.invoke('focus-mode',value),
 onExit:fn=>ipcRenderer.on('normal-size',fn),
 mini:()=>ipcRenderer.invoke('mini'),
 onSong:fn=>ipcRenderer.on('song',(_,url)=>fn(url)),
 action:name=>ipcRenderer.send('action',name)
})
