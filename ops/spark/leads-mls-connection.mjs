import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
export async function connectResearchBrowser(chromium, stateDir) {
 try {
  const browser=await chromium.connectOverCDP(process.env.MLS_CDP_URL||'http://127.0.0.1:9223',{timeout:15000});
  return {context:browser.contexts()[0],close:async()=>{}};
 } catch {
  // An unresponsive shared browser must not be killed or have its tabs closed.
  // A separate operator profile uses the ordinary login flow and stops at MFA.
  const profile=resolve(stateDir,'recovery-browser');
  await mkdir(profile,{recursive:true,mode:0o700});
  const context=await chromium.launchPersistentContext(profile,{headless:true,timeout:30000});
  return {context,close:()=>context.close()};
 }
}
