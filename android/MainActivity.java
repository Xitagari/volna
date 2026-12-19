package app.volnamusic.player;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.util.regex.*;
import java.nio.charset.StandardCharsets;
import java.io.*;
import java.net.*;
import org.json.JSONObject;

public class MainActivity extends Activity {
 static final String BASE="https://appassets.androidplatform.net";
 WebView player,site;
 LinearLayout container;
 ValueCallback<Uri[]> chooser;
 String pending;
 boolean ready=false;
 final int dark=0xff121317;
 protected void onCreate(Bundle state){
  super.onCreate(state);
  container=new LinearLayout(this);
  container.setBackgroundColor(dark);
  container.setOrientation(LinearLayout.VERTICAL);
  if(Build.VERSION.SDK_INT>=30){
   container.setOnApplyWindowInsetsListener((v,i)->{
    android.graphics.Insets a=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
    v.setPadding(a.left,a.top,a.right,a.bottom);return i;
   });
   getWindow().setDecorFitsSystemWindows(false);
  }
  setContentView(container);
  player=browser();
  player.setWebChromeClient(new WebChromeClient(){
   public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> callback,FileChooserParams params){
    if(chooser!=null)chooser.onReceiveValue(null);
    chooser=callback;
    Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("audio/*").addCategory(Intent.CATEGORY_OPENABLE);
    pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
    try{startActivityForResult(pick,20);}catch(Exception e){chooser.onReceiveValue(null);chooser=null;}
    return true;
   }
  });
  player.setWebViewClient(new WebViewClient(){
   public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
    Uri u=r.getUrl();
    if(!BASE.equals(u.getScheme()+"://"+u.getAuthority()))return null;
    try{
     if("/index.html".equals(u.getPath()))return new WebResourceResponse("text/html","utf-8",getAssets().open("Volna.html"));
     if("/sc/desktop".equals(u.getPath())&&"GET".equals(r.getMethod())&&r.getRequestHeaders().entrySet().stream().anyMatch(h->"X-Volna".equalsIgnoreCase(h.getKey())&&"1".equals(h.getValue()))){
      WebResourceResponse response=json(desktopCatalog(u));
      response.setResponseHeaders(java.util.Collections.singletonMap("Cache-Control","no-store"));return response;
     }
     if("/sc/meta".equals(u.getPath())&&r.getRequestHeaders().entrySet().stream().anyMatch(h->"X-Volna".equalsIgnoreCase(h.getKey())&&"1".equals(h.getValue())))return json(soundMeta(u.getQueryParameter("path")));
     if("/sc/find".equals(u.getPath()))return json(trackSearch(u.getQueryParameter("q"),u.getQueryParameter("kind")));
     if("/ya/tracks".equals(u.getPath())&&r.getRequestHeaders().entrySet().stream().anyMatch(h->"X-Volna".equalsIgnoreCase(h.getKey())&&"1".equals(h.getValue())))return json(trackDetails(u.getQueryParameter("ids")));
     String link=u.getQueryParameter("url");
     if(link!=null&&"/import".equals(u.getPath()))return json(yandex(link));
     if(link!=null&&"/sc/expand".equals(u.getPath()))return json(expand(link));
    }catch(Exception e){}
    return new WebResourceResponse("application/json","utf-8",502,"Unavailable",null,new ByteArrayInputStream("{}".getBytes()));
   }
   public void onPageFinished(WebView w,String url){if(url.equals(BASE+"/index.html")){ready=true;deliver();}}
   public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
    if(!r.isForMainFrame())return false;
    Uri u=r.getUrl();
    if("volna".equals(u.getScheme())&&"search".equals(u.getHost())&&r.hasGesture())showSite(u.getQueryParameter("q"));
    else if("volna".equals(u.getScheme())&&"focus".equals(u.getHost())&&(BASE+"/index.html").equals(w.getUrl())){
     boolean on="1".equals(u.getQueryParameter("on"));
     if(!on||r.hasGesture())immersive(on);
    }
    else if("https".equals(u.getScheme())&&r.hasGesture()){
     try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception e){}
    }
    return true;
   }
  });
  container.addView(player,new LinearLayout.LayoutParams(-1,0,1));
  player.loadUrl(BASE+"/index.html");
  accept(getIntent());
 }
 void immersive(boolean on){
  if(Build.VERSION.SDK_INT>=30){
   WindowInsetsController c=getWindow().getInsetsController();
   if(c==null)return;
   c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
   if(on)c.hide(WindowInsets.Type.systemBars());else c.show(WindowInsets.Type.systemBars());
  }else{
   getWindow().getDecorView().setSystemUiVisibility(on?
    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_FULLSCREEN:View.SYSTEM_UI_FLAG_VISIBLE);
  }
 }
 WebView browser(){
  WebView w=new WebView(this);w.setBackgroundColor(dark);
  WebSettings s=w.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
  s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMediaPlaybackRequiresUserGesture(false);
  s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  return w;
 }
 WebResourceResponse json(String s){return new WebResourceResponse("application/json","utf-8",new ByteArrayInputStream(s.getBytes(StandardCharsets.UTF_8)));}
 HttpURLConnection connect(String url)throws Exception{
  HttpURLConnection h=(HttpURLConnection)new URL(url).openConnection();
  h.setInstanceFollowRedirects(false);h.setConnectTimeout(9000);h.setReadTimeout(12000);
  return h;
 }
 String desktopCatalog(Uri u)throws Exception{
  String kind=u.getQueryParameter("kind"),id=u.getQueryParameter("id"),q=u.getQueryParameter("q");
  String route;
  if("vibe".equals(kind)&&q!=null&&!q.trim().isEmpty()&&q.length()<=200){
   route="/search/vibe?limit=48&q="+Uri.encode(q.trim());
  }else if(("catalog".equals(kind)||"tracks".equals(kind))&&q!=null&&!q.trim().isEmpty()&&q.length()<=200){
   route=("catalog".equals(kind)?"/search/db/tracks":"/tracks")+"?limit=20&page=0&q="+Uri.encode(q.trim());
  }else if(("stream".equals(kind)||"related".equals(kind))&&id!=null&&id.matches("[1-9][0-9]{0,14}")){
   route="/tracks/"+Uri.encode("soundcloud:tracks:"+id)+("stream".equals(kind)?"/stream?quality=sq":"/related?limit=20&page=0");
  }else throw new IOException();
  HttpURLConnection c=connect("https://api.scnative.dev"+route);
  c.setUseCaches(false);c.setConnectTimeout(3500);c.setReadTimeout(4200);
  try{
   int status=c.getResponseCode();
   if("stream".equals(kind)){
    String target=c.getHeaderField("Location");
    if(target==null||!(status==301||status==302||status==303||status==307||status==308))throw new IOException();
    return new JSONObject().put("location",new URL(c.getURL(),target).toString()).toString();
   }
   if(status!=200)throw new IOException();
   try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
    byte[] b=new byte[8192];int n;
    while((n=in.read(b))!=-1){if(out.size()+n>2000000)throw new IOException();out.write(b,0,n);}
    return out.toString("UTF-8");
   }
  }finally{c.disconnect();}
 }
 String soundMeta(String path)throws Exception{
  if(path==null||!path.matches("/[a-zA-Z0-9_-]{1,120}/(?:sets/)?[a-zA-Z0-9_-]{1,255}"))throw new IOException();
  String link="https://soundcloud.com"+path;
  HttpURLConnection c=connect(link);
  c.setReadTimeout(7000);
  try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
   byte[] buf=new byte[8192];int n;
   while((n=in.read(buf))!=-1){if(out.size()+n>2000000)throw new IOException();out.write(buf,0,n);}
   String page=out.toString("UTF-8");
   int mark=page.indexOf("window.__sc_hydration");
   if(mark<0)return "{}";
   int start=page.indexOf('[',mark),end=page.indexOf("</script>",mark);
   if(start<0||end<=start)return "{}";
   org.json.JSONArray records=new org.json.JSONArray(page.substring(start,end));
   for(int i=0;i<records.length();i++){
    org.json.JSONObject entry=records.getJSONObject(i);
    if(!(path.split("/").length==4?"playlist":"sound").equals(entry.optString("hydratable")))continue;
    org.json.JSONObject t=entry.getJSONObject("data");
    if(!link.equals(t.optString("permalink_url"))||!"public".equals(t.optString("sharing")))return "{}";
    org.json.JSONObject p=t.optJSONObject("publisher_metadata"),a=t.optJSONObject("user");
    org.json.JSONObject info=new org.json.JSONObject();
    for(String k:new String[]{"id","title","duration","policy","streamable"})info.put(k,t.opt(k));
    info.put("album",t.opt("is_album")).put("count",t.opt("track_count"));
    info.put("fullDuration",t.opt("full_duration")).put("image",t.opt("artwork_url")).put("embed",t.opt("embeddable_by"));
    if(a!=null)info.put("artist",a.opt("username"));
    if(p!=null)info.put("credit",p.opt("artist")).put("isrc",p.opt("isrc"));
    return info.toString();
   }
   return "{}";
  }finally{c.disconnect();}
 }
 String trackSearch(String query,String kind)throws Exception{
  if(kind==null)kind="sounds";
  if(!kind.matches("sounds|sets|people"))throw new IOException();
  if(query==null||query.trim().isEmpty()||query.length()>200)throw new IOException();
  HttpURLConnection c=connect("https://soundcloud.com/search/"+kind+"?q="+Uri.encode(query));
  org.json.JSONArray results=new org.json.JSONArray();
  try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
   byte[] buf=new byte[8192];int n;
   while((n=in.read(buf))!=-1){if(out.size()>3000000)throw new IOException();out.write(buf,0,n);}
   Matcher m=Pattern.compile("<h2>\\s*<a href=\"(/[\\w-]+(?:/(?:sets/)?[\\w-]+)?)\"[^>]*>([^<]+)</a>",Pattern.CASE_INSENSITIVE).matcher(out.toString("UTF-8"));
   while(m.find()&&results.length()<20){
    String path=m.group(1);
    if("people".equals(kind)?!path.matches("/[a-zA-Z0-9_-]+"):!valid("https://soundcloud.com"+path)||"sets".equals(kind)!=path.contains("/sets/"))continue;
    results.put(new org.json.JSONArray().put(m.group(1)).put(m.group(2)));
   }
   return results.toString();
  }finally{c.disconnect();}
 }
 String trackDetails(String ids)throws Exception{
  if(ids==null||!ids.matches("[0-9]{1,15}(,[0-9]{1,15}){0,49}"))throw new IOException();
  HttpURLConnection c=connect("https://api.music.yandex.net/tracks");
  try{
   c.setRequestMethod("POST");c.setDoOutput(true);
   c.setRequestProperty("Content-Type","application/x-www-form-urlencoded");
   try(OutputStream out=c.getOutputStream()){out.write(("track-ids="+ids).getBytes(StandardCharsets.UTF_8));}
   try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
    byte[] buf=new byte[8192];int n;
    while((n=in.read(buf))!=-1){if(out.size()+n>4000000)throw new IOException();out.write(buf,0,n);}
    return out.toString("UTF-8");
   }
  }finally{c.disconnect();}
 }
 String yandex(String link)throws Exception{
  Uri u=Uri.parse(link);
  if(!String.valueOf(u.getHost()).matches("music[.]yandex[.](ru|kz|by|com)"))throw new IOException();
  String path=u.getPath().replaceFirst("/$","");
  if(path.matches("/playlists/[a-zA-Z0-9._-]+"))path=path.replaceFirst("/playlists/","/playlist/");
  else if(!path.matches("/users/[a-zA-Z0-9._@-]+/playlists/[0-9]+"))throw new IOException();
  HttpURLConnection c=connect("https://api.music.yandex.net"+path);
  try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
   byte[] buf=new byte[8192];int n;
   while((n=in.read(buf))!=-1){if(out.size()>16000000)throw new IOException();out.write(buf,0,n);}
   return out.toString("UTF-8");
  }finally{c.disconnect();}
 }
 String expand(String link)throws Exception{
  for(int n=0;n<4;n++){
   if(link.matches("https://(www[.]|m[.])?soundcloud[.]com/.*"))return new JSONObject().put("link",link).toString();
   if(!link.matches("https://(on[.]soundcloud[.]com|soundcloud[.]app[.]goo[.]gl)/[a-zA-Z0-9_-]+/?"))throw new IOException();
   HttpURLConnection c=connect(link);
   try{c.getResponseCode();link=c.getHeaderField("Location");}finally{c.disconnect();}
  }
  throw new IOException();
 }
 void showSite(String query){
  if(site!=null)return;
  player.setVisibility(View.GONE);
  LinearLayout bar=new LinearLayout(this);
  Button back=new Button(this),add=new Button(this);
  back.setText("Назад");add.setText("＋ В Волну");
  back.setOnClickListener(v->closeSite());
  add.setOnClickListener(v->select(site.getUrl()));
  bar.addView(back);bar.addView(add,new LinearLayout.LayoutParams(0,-2,1));container.addView(bar);
  site=browser();
  site.setWebViewClient(new WebViewClient(){
   public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
    return r.isForMainFrame()&&!r.getUrl().toString().matches("https://([a-z0-9-]+[.])?soundcloud[.]com/.*");
   }
  });
  site.setOnLongClickListener(v->{
   String link=site.getHitTestResult().getExtra();
   if(!valid(link))return false;
   new AlertDialog.Builder(this).setTitle("Добавить в Волну?").setMessage(link).setPositiveButton("Добавить",(d,i)->select(link)).setNegativeButton("Отмена",null).show();return true;
  });
  container.addView(site,new LinearLayout.LayoutParams(-1,0,1));
  site.loadUrl("https://soundcloud.com/search/sounds?q="+Uri.encode(query==null?"":query));
 }
 boolean valid(String s){return s!=null&&s.matches("https://(m[.]|www[.])?soundcloud[.]com/(?!search/|discover/|you/|charts/)[a-zA-Z0-9_-]+/(sets/)?[a-zA-Z0-9_-]+/?([?#].*)?");}
 void select(String link){
  if(!valid(link)){Toast.makeText(this,"Открой трек или плейлист по названию",Toast.LENGTH_SHORT).show();return;}
  closeSite();pending=link;deliver();
 }
 void closeSite(){
  if(site==null)return;
  container.removeViews(1,2);site.destroy();site=null;player.setVisibility(View.VISIBLE);
 }
 protected void onNewIntent(Intent i){super.onNewIntent(i);accept(i);}
 void accept(Intent i){
  if(!Intent.ACTION_SEND.equals(i.getAction()))return;
  String s=i.getStringExtra(Intent.EXTRA_TEXT);
  if(s==null)return;
  Matcher m=Pattern.compile("https://((www[.]|m[.]|on[.])?soundcloud[.]com|soundcloud[.]app[.]goo[.]gl|(www[.])?audius[.]co)/[^\\s]+").matcher(s);
  if(m.find()){closeSite();pending=m.group();deliver();}
 }
 void deliver(){
  if(ready&&pending!=null&&player!=null&& (BASE+"/index.html").equals(player.getUrl())){
   player.evaluateJavascript("window.receiveLink("+JSONObject.quote(pending)+")",null);
   pending=null;
  }
 }
 protected void onActivityResult(int request,int result,Intent data){
  super.onActivityResult(request,result,data);
  if(request!=20||chooser==null)return;
  Uri[] uris=null;
  if(result==RESULT_OK&&data!=null){
   ClipData clip=data.getClipData();
   if(clip!=null){uris=new Uri[clip.getItemCount()];for(int i=0;i<uris.length;i++)uris[i]=clip.getItemAt(i).getUri();}
   else if(data.getData()!=null)uris=new Uri[]{data.getData()};
  }
  chooser.onReceiveValue(uris);chooser=null;
 }
 public void onBackPressed(){
  if(site!=null){if(site.canGoBack())site.goBack();else closeSite();}
  else player.evaluateJavascript("window.backInPlayer?.()",s->{if(!"true".equals(s))moveTaskToBack(true);});
 }
 protected void onDestroy(){closeSite();player.destroy();super.onDestroy();}
}
