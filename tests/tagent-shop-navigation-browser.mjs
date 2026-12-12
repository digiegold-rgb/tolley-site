import { build } from "esbuild";
import { chromium } from "playwright";
import postcss from "postcss";
import tailwindcss from "@tailwindcss/postcss";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const root = resolve(import.meta.dirname, "..");
const bundle = await build({ stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import Sidebar from './components/leads/LeadsSidebar'; import Mobile from './components/leads/LeadsMobileNav'; import {buildCommands} from './lib/command-registry'; window.commands=buildCommands({owner:true,navigate:href=>window.destination=href}); createRoot(document.getElementById('root')).render(<><Sidebar owner={true}/><Mobile owner={true}/></>);`, resolveDir: root, loader: "tsx" }, bundle: true, write: false, format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"test"' }, plugins: [{ name: "next-fixtures", setup(b) {
  b.onResolve({filter:/^next\/(link|navigation)$/}, args=>({path:args.path,namespace:"fixture"}));
  b.onLoad({filter:/.*/,namespace:"fixture"}, args=>({contents:args.path.endsWith("link") ? 'import React from "react"; export default function Link(props){return React.createElement("a",props)}' : 'export function usePathname(){return "/leads/pipeline"}',resolveDir:root,loader:"js"}));
} }] });
const css = await postcss([tailwindcss({base:root})]).process('@import "tailwindcss";', {from:resolve(root,"app/globals.css")});
const browser=await chromium.launch({headless:true});
try { for (const width of [1440,390]) {
  const page=await browser.newPage({viewport:{width,height:900}}); const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://fixture.invalid/**',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
  await page.goto('https://fixture.invalid'); await page.addStyleTag({content:css.css}); await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.getByRole('link',{name:'Unclaimed',exact:false}).first().waitFor({state:'attached'});
  const nav=width===390?page.getByRole('navigation',{name:'Mobile workspace'}):page.locator('aside');
  assert.equal(await nav.isVisible(),true);
  assert.equal(await nav.getByRole('link',{name:'Unclaimed',exact:false}).count(),1);
  assert.equal(await nav.getByRole('link',{name:'Snap & Know',exact:true}).count(),1);
  assert.equal(await page.getByText('All features',{exact:true}).count(),0);
  const hrefs=await nav.locator('a').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('href')));
  assert.ok(hrefs.includes('/leads/tools')); assert.ok(!hrefs.some(h=>h.includes('/shop')||/tools\/(inventory|analytics|connections|revenue)/.test(h)));
  for(const href of ['/leads/pipeline','/leads/people','/leads/marketing','/leads/admin'])assert.equal(hrefs.filter(h=>h===href).length,1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  const commands=await page.evaluate(()=>window.commands.map(c=>c.id)); assert.ok(commands.includes('action.unclaimed')); assert.ok(!commands.includes('owner.inventory')); assert.ok(commands.includes('owner.spark'));
  await page.evaluate(()=>window.commands.find(c=>c.id==='action.unclaimed').run({close(){}})); assert.equal(await page.evaluate(()=>window.destination),'/leads/unclaimed');
  assert.deepEqual(errors,[]); await page.close(); console.log('PASS T-Agent navigation, store separation and Unclaimed Funds at width',width);
} } finally { await browser.close(); }
