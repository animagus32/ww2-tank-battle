// One ordered WebRTC channel per match. PeerServer exchanges offers only;
// configure STUN explicitly instead of inheriting bundled relay credentials.
const options={secure:true,config:{iceServers:[
    {urls:'stun:stun.cloudflare.com:3478'},{urls:'stun:stun.l.google.com:19302'}
]}};
const version=1;
export const validCode=code=>typeof code==='string'&&/^[0-9]{6}$/.test(code);
const random=()=>crypto.getRandomValues(new Uint32Array(1))[0];
const roomCode=()=>String(100000+random()%900000);
const guestKey=()=>Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
const label='iron-duel';
const mtu=12000,maxSize=512*1024;

export async function loadPeer(){
    if(!window.RTCPeerConnection)throw new Error('webrtc');
    await import(new URL('runtime/vendor/peerjs-1.5.5.min.js',document.baseURI).href);
    return window.Peer;
}

// No shared account or persistent storage. A room code locates the host, a
// separate random token lets only this guest reclaim the seat after a dropout.
export function openLink(Peer,joinCode,{room,connected,message,failed,retrying,latency}){
    const host=joinCode===null;
    if(!host&&!validCode(joinCode))throw new Error('code');
    let code=joinCode,key=host?null:guestKey(),peer,channel,closed=false,accepted=false;
    let collisions=0,deadline=0,retryAt=0,brokerAt=0,lastPacket=0,lastPing=0;
    let timeout=Date.now()+18000;
    const roomId=()=>'iron-duel-'+code;
    const isOpen=()=>accepted&&channel?.open&&!closed;
    function send(packet){
        if(!isOpen())return false;
        let raw=JSON.stringify(packet);
        if(raw.length>maxSize){fail('protocol');return false;}
        // Keep large terrain baselines within browsers' negotiated message size.
        while(raw.length>mtu){
            channel.send('+'+raw.slice(0,mtu));raw=raw.slice(mtu);
        }
        channel.send(raw);
        return true;
    }
    function close(notify=true){
        if(closed)return;
        if(notify)send({type:'leave'});
        closed=true;
        clearInterval(clock);
        const old=peer;
        if(notify&&channel?.open)setTimeout(()=>old?.destroy(),150);
        else old?.destroy();
    }
    function fail(reason){
        if(closed)return;
        close(false);failed(reason);
    }
    function lost(c){
        if(closed||channel!==c)return;
        const wasConnected=accepted;
        accepted=false;channel=null;
        c?.close();
        if(wasConnected){
            deadline=Date.now()+30000;
            retrying();
        }
        if(!deadline){
            if(!host)fail('direct');
            else timeout=0; // A failed join must not time out an otherwise healthy room.
            return;
        }
        retryAt=Date.now()+1300;
    }
    function attach(c){
        if(closed){c.close();return;}
        if(channel||c.label!==label){
            c.on('error',()=>{});
            c.on('open',()=>{
                c.send(JSON.stringify({type:'busy'}));setTimeout(()=>c.close(),150);
            });
            return;
        }
        channel=c;accepted=false;
        timeout=Date.now()+(deadline?6000:16000);
        let parts='';
        c.on('error',()=>lost(c));
        c.on('close',()=>lost(c));
        c.on('open',()=>{
            if(c!==channel||closed)return;
            if(!host)c.send(JSON.stringify({type:'hello',version,key}));
        });
        c.on('data',raw=>{
            if(closed||c!==channel)return;
            if(typeof raw!=='string'||raw.length>mtu+1||parts.length+raw.length>maxSize){
                lost(c);return;
            }
            if(raw[0]==='+'){parts+=raw.slice(1);return;}
            let data;
            try{data=JSON.parse(parts+raw);}catch{lost(c);return;}
            parts='';
            if(!data||typeof data.type!=='string')return;
            if(!accepted){
                if(!host&&data.type==='busy'){
                    if(deadline)lost(c);else fail('busy');
                    return;
                }
                if(data.version!==version||data.type!==(host?'hello':'welcome')){
                    if(host){
                        c.send(JSON.stringify({type:'version',version}));
                        setTimeout(()=>lost(c),150);
                    }else fail('version');
                    return;
                }
                if(host){
                    if(typeof data.key!=='string'||data.key.length<16||data.key.length>48||key&&data.key!==key){
                        lost(c);return;
                    }
                    key=data.key;
                    c.send(JSON.stringify({type:'welcome',version}));
                }
                accepted=true;lastPacket=Date.now();lastPing=0;
                const resumed=Boolean(deadline);
                deadline=0;timeout=0;
                connected(resumed);
                return;
            }
            lastPacket=Date.now();
            if(data.type==='leave')return fail('left');
            if(data.type==='ping')return send({type:'pong',time:data.time});
            if(data.type==='pong'){
                if(data.time===lastPing)latency(lastPacket-lastPing);
                return;
            }
            try{message(data);}catch(error){console.warn('Duel packet',error);fail('protocol');}
        });
    }
    function dial(){
        if(!closed&&!channel&&peer.open)attach(peer.connect(roomId(),{label,reliable:true,serialization:'raw'}));
    }
    function connect(){
        if(host)code=roomCode();
        const p=peer=new Peer(host?roomId():'iron-guest-'+guestKey(),options);
        p.on('open',()=>{
            if(closed||p!==peer)return;
            brokerAt=0;
            if(!channel&&!deadline){
                if(host){timeout=0;room(code);}
                else dial();
            }
        });
        p.on('connection',c=>{
            if(host&&p===peer)attach(c);else c.close();
        });
        p.on('call',call=>call.close());
        p.on('disconnected',()=>{
            if(!closed&&p===peer)brokerAt=Date.now()+2000;
        });
        p.on('error',err=>{
            if(closed||p!==peer||isOpen())return;
            if(err.type==='unavailable-id'&&host&&!key&&collisions++<4){
                p.destroy();connect();return;
            }
            if(deadline){
                if(channel)lost(channel);
                return;
            }
            if(err.type==='peer-unavailable')fail('missing');
            else if(err.type==='webrtc'&&channel)lost(channel);
            else fail('cloud');
        });
    }
    const clock=setInterval(()=>{
        const now=Date.now();
        if(isOpen()){
            if(now-lastPacket>12000){lost(channel);return;}
            if(now-lastPing>=2000){lastPing=now;send({type:'ping',time:now});}
        }else if(deadline&&now>=deadline)fail('timeout');
        else if(timeout&&now>=timeout){
            timeout=0;
            if(channel)lost(channel);else if(!deadline)fail('cloud');
        }else if(deadline&&!host&&!channel&&now>=retryAt){
            retryAt=now+1500;dial();
        }
        if(!closed&&brokerAt&&now>=brokerAt&&peer.disconnected&&!peer.destroyed){
            brokerAt=now+4000;
            peer.reconnect();
        }
    },500);
    try{connect();}catch(error){close(false);throw error;}
    return {send,close,get connected(){return isOpen();},
        get congested(){return (channel?.dataChannel?.bufferedAmount??0)>64000;}};
}
