const endpoint = 'wss://irc-ws.chat.twitch.tv:443';
export const validChannel = name => /^[a-z0-9_]{1,25}$/.test(name);
const unescapeTag = s => s.replace(/\\([\\:srn])/g, (_,c) => ({'\\':'\\',':':';',s:' ',r:'\r',n:'\n'})[c]);
export function parseChat(line, channel) {
  const match = /^(?:@([^ ]+) )?:([a-z0-9_]+)![^ ]+ PRIVMSG #([a-z0-9_]+) :(.*)$/i.exec(line);
  if (!match || match[3].toLowerCase() !== channel) return null;
  const tags = Object.create(null);
  for (const tag of (match[1]??'').split(';')) {
    const i=tag.indexOf('='); if(i>0)tags[tag.slice(0,i)]=unescapeTag(tag.slice(i+1));
  }
  const login=match[2].toLowerCase();
  return {id:/^\d+$/.test(tags['user-id']??'')? tags['user-id']:login,login,name:tags['display-name']?.trim()||login,text:match[4]};
}
export function createTwitch({onStatus=()=>{},onMessage=()=>{}}={}) {
  let socket, timer, watchdog, attempts=0, channel='', generation=0;
  function emit(state,text){onStatus(text,{state,login:channel});}
  function clear(){clearTimeout(timer);clearTimeout(watchdog);}
  function stop(){
    ++generation;clear();
    const prev=socket;socket=null;
    try{prev?.close();}catch{}
  }
  function disconnect(){stop();channel='';attempts=0;emit('idle','Введи название канала или добавь игроков вручную.');}
  function open(epoch) {
    if(epoch!==generation)return;
    emit('connecting','Подключаюсь к публичному чату…');
    let ws;
    try{ws=new WebSocket(endpoint);}catch{emit('error','Не удалось открыть чат Twitch. Проверь сеть или импортируй игроков.');return;}
    socket=ws;
    const current=()=>epoch===generation && socket===ws;
    let joined=false;
    const send=message=>{if(current()&&ws.readyState===1)ws.send(message)};
    function retry() {
      if(!current())return;
      clear();socket=null;
      try{ws.close()}catch{}
      if(++attempts>5){emit('error','Чат недоступен. Переподключись или импортируй участников вручную.');return;}
      emit('retrying','Связь с Twitch прервалась. Переподключаюсь…');
      timer=setTimeout(()=>open(epoch),Math.min(16_000,1000*2**(attempts-1)));
    }
    function arm(ms){clearTimeout(watchdog);watchdog=setTimeout(retry,ms);}
    arm(12_000);
    ws.addEventListener('open',()=>{
      // Twitch's public guest read-only IRC connection. This literal is not a user's credential.
      send('PASS SCHMOOPIIE');
      send('NICK justinfan'+ String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000));
      send('CAP REQ :twitch.tv/tags twitch.tv/commands');
    });
    ws.addEventListener('message',e=>{
      if(!current()||typeof e.data!=='string')return;
      if(joined)arm(6*60_000);
      for(const line of e.data.split(/\r?\n/)){
        if(line.startsWith('PING ')){send('PONG '+line.slice(5));continue;}
        if(/^:\S+ 001 /.test(line)){send('JOIN #'+channel);continue;}
        if(/^:\S+ 366 /.test(line)&&line.includes(' #'+channel+' ')){
          if(!joined){joined=true;attempts=0;arm(6*60_000);emit('connected','Публичный чат подключён.');}
          continue;
        }
        if(/^:\S+ RECONNECT/.test(line)){retry();break;}
        if(!joined)continue;
        const message=parseChat(line,channel);
        if(message) onMessage(message);
      }
    });
    ws.addEventListener('error',retry);
    ws.addEventListener('close',retry);
  }
  function connect(value) {
    const clean=String(value).trim().toLowerCase().replace(/^@/,'');
    if(!validChannel(clean)){emit('error','Укажи название Twitch-канала без ссылки.');return false;}
    stop();channel=clean;attempts=0;open(generation);return true;
  }
  return {connect,disconnect};
}
