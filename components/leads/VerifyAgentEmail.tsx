"use client";
import { useEffect,useState } from "react";
export default function VerifyAgentEmail(){
  const [token,setToken]=useState<string|null>(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  useEffect(()=>{
    const capture=()=>{
      const params=new URLSearchParams(window.location.hash.slice(1));const value=params.get("verify");
      if(value&&/^[a-f0-9]{64}$/.test(value)) {setToken(value);window.history.replaceState(null,"",window.location.pathname+window.location.search);}
    };
    capture();window.addEventListener("hashchange",capture);
    return ()=>window.removeEventListener("hashchange",capture);
  },[]);
  async function act(confirm:boolean){setBusy(true);try{
    const r=await fetch(`/api/tagent/verification/${confirm?"confirm":"email"}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(confirm?{token}:{})});const data=await r.json();if(!r.ok)throw new Error(data.error);setMessage(data.message);if(confirm){setToken(null);window.dispatchEvent(new Event("tagent-verification-changed"));}
  }catch(e){setMessage(e instanceof Error?e.message:"Verification failed");}finally{setBusy(false);}}
  return <section className="border rounded p-4 space-y-3"><h2 className="text-xl">Verify your agent email</h2><p>We match your details against the connected Heartland directory, confirm your email, then check your state license. Exceptions go to Jared in HQ.</p>{token?<><p>Confirm this email belongs to the account you are currently signed into. Merely opening the link does not approve an account.</p><button disabled={busy} onClick={()=>void act(true)}>Confirm email and check license</button></>:<button disabled={busy} onClick={()=>void act(false)}>Check directory and send verification link</button>}<p role="status">{message}</p></section>;
}
