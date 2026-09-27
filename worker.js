import { Client } from 'https://esm.sh/@simonschick/blitzortungapi@1.0.5';

const OPENSKY_TOKEN_URL='https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token';
const OPENSKY_STATES_URL='https://opensky-network.org/api/states/all';
const ADSBLOL_MILITARY_URL='https://api.adsb.lol/v2/mil';
const EMERGENCY_SQUAWKS=new Set(['7500','7600','7700']);

export class FlightPoller {
  constructor(state,env){this.state=state;this.env=env;this.tokenCache=null;this.tokenExpiresAt=0;}
  async fetch(request){const url=new URL(request.url);if(url.pathname==='/init'){const alarm=await this.state.storage.getAlarm();if(alarm===null)await this.state.storage.setAlarm(Date.now()+1000);return new Response('initialized');}if(url.pathname==='/data'){const stored=await this.state.storage.get('cachedFlights');return new Response(JSON.stringify(stored||[]),{headers:{'Content-Type':'application/json'}});}return new Response('not found',{status:404});}
  async alarm(){try{await this.pollAndStore();}catch(err){console.error('Poll cycle failed:',err.message);}await this.state.storage.setAlarm(Date.now()+12000);}
  async getOpenSkyToken(){const now=Date.now();if(this.tokenCache&&now<this.tokenExpiresAt-60000)return this.tokenCache;const res=await fetch(OPENSKY_TOKEN_URL,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:this.env.OPENSKY_CLIENT_ID,client_secret:this.env.OPENSKY_CLIENT_SECRET})});if(!res.ok)throw new Error(`OpenSky auth failed: ${res.status}`);const data=await res.json();this.tokenCache=data.access_token;this.tokenExpiresAt=now+data.expires_in*1000;return this.tokenCache;}
  async fetchOpenSkyStates(){const token=await this.getOpenSkyToken();const res=await fetch(OPENSKY_STATES_URL,{headers:{Authorization:`Bearer ${token}`}});if(res.status===429){console.warn('OpenSky rate limited');return[];}if(!res.ok)throw new Error(`OpenSky states failed: ${res.status}`);const data=await res.json();return(data.states||[]).map((s)=>({icao24:s[0],callsign:s[1]?s[1].trim():null,lon:s[5],lat:s[6],altitude_m:s[7],velocity_ms:s[9],heading:s[10],squawk:s[14]}));}
  async fetchMilitaryIcaoSet(){try{const res=await fetch(ADSBLOL_MILITARY_URL);if(!res.ok)return new Set();const data=await res.json();return new Set((data.ac||[]).map((a)=>a.hex?.toUpperCase()).filter(Boolean));}catch{return new Set();}}
  async pollAndStore(){const[states,militarySet]=await Promise.all([this.fetchOpenSkyStates(),this.fetchMilitaryIcaoSet()]);const enriched=states.filter((s)=>s.lat!=null&&s.lon!=null).map((s)=>({...s,is_military:militarySet.has(s.icao24.toUpperCase()),emergency:EMERGENCY_SQUAWKS.has(s.squawk)}));await this.state.storage.put('cachedFlights',enriched);await this.upsertFlightStates(enriched);const emergencies=enriched.filter((f)=>f.emergency);if(emergencies.length>0)await this.insertEmergencyEvents(emergencies);}
  async upsertFlightStates(flights){if(!flights.length)return;const res=await fetch(`${this.env.SUPABASE_URL}/rest/v1/flight_states`,{method:'POST',headers:{apikey:this.env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${this.env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':'application/json',Prefer:'resolution=merge-duplicates'},body:JSON.stringify(flights.map((f)=>({icao24:f.icao24,callsign:f.callsign,lat:f.lat,lon:f.lon,altitude_m:f.altitude_m,velocity_ms:f.velocity_ms,heading:f.heading,squawk:f.squawk,is_military:f.is_military,emergency:f.emergency,last_seen:new Date().toISOString()})))});if(!res.ok)console.error('Supabase flight_states upsert failed:',res.status);}
  async insertEmergencyEvents(emergencies){const res=await fetch(`${this.env.SUPABASE_URL}/rest/v1/events`,{method:'POST',headers:{apikey:this.env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${this.env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':'application/json'},body:JSON.stringify(emergencies.map((f)=>({event_type:'flight_emergency',source:'opensky',lat:f.lat,lon:f.lon,occurred_at:new Date().toISOString(),severity:5,metadata:{icao24:f.icao24,callsign:f.callsign,squawk:f.squawk,altitude_m:f.altitude_m}})))});if(!res.ok)console.error('Supabase events insert failed:',res.status);}
}

export class LightningRelay {
  constructor(state,env){this.state=state;this.env=env;this.client=null;}
  async fetch(request){const url=new URL(request.url);if(url.pathname==='/init'){if(!this.client){this.client=new Client();this.client.on('data',async(strike)=>{await this.appendStrike(strike);});this.client.on('error',(err)=>{console.error('Blitzortung error:',err.message);});try{await this.client.connect();}catch(err){console.error('Blitzortung connect failed:',err.message);}}return new Response('lightning relay initialized');}if(url.pathname==='/data'){const stored=(await this.state.storage.get('recentStrikes'))||[];return new Response(JSON.stringify(stored),{headers:{'Content-Type':'application/json'}});}return new Response('not found',{status:404});}
  async appendStrike(strike){const existing=(await this.state.storage.get('recentStrikes'))||[];const entry={lat:strike.location.latitude,lon:strike.location.longitude,time:strike.time instanceof Date?strike.time.toISOString():new Date().toISOString(),intensity:strike.deviation??strike.maxDeviation??1};await this.state.storage.put('recentStrikes',[entry,...existing].slice(0,500));}
}

async function handleDarkVesselEvent(request,env,corsHeaders){
  let body;try{body=await request.json();}catch{return new Response(JSON.stringify({error:'invalid JSON'}),{status:400,headers:{...corsHeaders,'Content-Type':'application/json'}});}
  const required=['mmsi','last_lat','last_lon','gap_start','gap_duration_ms'];
  for(const field of required){if(body[field]===undefined)return new Response(JSON.stringify({error:`missing field: ${field}`}),{status:400,headers:{...corsHeaders,'Content-Type':'application/json'}});}
  const res=await fetch(`${env.SUPABASE_URL}/rest/v1/events`,{method:'POST',headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':'application/json'},body:JSON.stringify([{event_type:'dark_vessel',source:'aisstream',lat:body.last_lat,lon:body.last_lon,occurred_at:body.gap_start,severity:3,metadata:{mmsi:body.mmsi,name:body.name??null,gap_start:body.gap_start,gap_duration_ms:body.gap_duration_ms}}])});
  if(!res.ok)return new Response(JSON.stringify({error:'insert failed'}),{status:500,headers:{...corsHeaders,'Content-Type':'application/json'}});
  return new Response(JSON.stringify({success:true}),{status:200,headers:{...corsHeaders,'Content-Type':'application/json'}});
}

export default {
  async fetch(request,env){
    const url=new URL(request.url);
    const corsHeaders={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
    if(request.method==='OPTIONS')return new Response(null,{headers:corsHeaders});
    if(url.pathname==='/api/flights'){const id=env.FLIGHT_POLLER.idFromName('singleton');const stub=env.FLIGHT_POLLER.get(id);await stub.fetch('https://internal/init');const dataRes=await stub.fetch('https://internal/data');return new Response(await dataRes.text(),{headers:{...corsHeaders,'Content-Type':'application/json'}});}
    if(url.pathname==='/api/lightning'){const id=env.LIGHTNING_RELAY.idFromName('singleton');const stub=env.LIGHTNING_RELAY.get(id);await stub.fetch('https://internal/init');const dataRes=await stub.fetch('https://internal/data');return new Response(await dataRes.text(),{headers:{...corsHeaders,'Content-Type':'application/json'}});}
    if(url.pathname==='/api/dark-vessel-event'&&request.method==='POST')return handleDarkVesselEvent(request,env,corsHeaders);
    return new Response('ARES Worker',{status:200,headers:corsHeaders});
  }
};