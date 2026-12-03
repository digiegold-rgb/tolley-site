"""Zero-ad-spend organic offers. --publish uses existing verified owner connections."""
import argparse
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import sys
from datetime import datetime
from zoneinfo import ZoneInfo
from urllib.parse import urlencode

HOME = Path.home()
STATE = HOME / '.local/state/tolley-kc-acquisition'

def offer(channel, now):
    intent = 'buy' if now.weekday() < 3 else 'sell'
    edition = now.strftime('%G-W%V') + '-' + intent
    link = 'https://www.tolley.io/housing/' + ('search' if intent == 'buy' else 'sell')
    link += '?' + urlencode({'utm_source': channel, 'utm_medium': 'organic_social', 'utm_campaign': edition})
    message = ('Looking for a home in the KC metro? Tell me your preferred area, budget and timeline. I can help you narrow the search and discuss your next steps.' if intent == 'buy' else 'Thinking about selling in the KC metro? Let’s discuss your home, timing and preparation before you spend on updates. Request a no-obligation pricing conversation.')
    return edition, ('Buying' if intent == 'buy' else 'Selling') + ' in Kansas City — ' + now.strftime('%B %d, %Y') + '\n\n' + message + '\n\n' + link + '\nCall Jared: 913-283-3826\n\nJared Tolley | Your KC Homes LLC | United Real Estate Kansas City | Equal Housing Opportunity'

def load(name, path):
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def linkedin_prepare(text):
    sys.path.insert(0,str(HOME/'housing-hub'))
    import linkedin_post as li
    if not li.STORAGE.is_file(): raise RuntimeError('LinkedIn sign-in required')
    def send():
        with li.sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True)
            try:
                ctx=browser.new_context(storage_state=str(li.STORAGE),viewport={'width':1440,'height':1200})
                page=ctx.new_page(); page.set_default_timeout(25000)
                li.ensure_session(page)
                page.get_by_role("button", name=li.re.compile("Start a post",li.re.I)).first.click(timeout=15000)
                page.locator("[contenteditable=true]").first.wait_for(state="visible",timeout=15000)
                dialog=page
                li.fill_caption(page,dialog,text)
                li.publish(page,dialog)
                if not li.verify_posted(page,text.split('\n',1)[0][:60]): raise RuntimeError('Post outcome unverified')
                return 'Verified in owner recent activity'
            finally: browser.close()
    return send

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--publish',action='store_true');ap.add_argument('--channel',choices=['facebook','linkedin']);args=ap.parse_args()
    now=datetime.now(ZoneInfo('America/Chicago'))
    offers={channel:offer(channel,now) for channel in ([args.channel] if args.channel else ('facebook','linkedin'))}
    if not args.publish:
        print(json.dumps(offers,indent=2));return
    STATE.mkdir(parents=True,exist_ok=True,mode=0o700)
    with (STATE/'publish.lock').open('w') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        db=sqlite3.connect(STATE/'receipts.sqlite3')
        db.execute('CREATE TABLE IF NOT EXISTS attempts (edition TEXT,channel TEXT,createdAt TEXT,status TEXT,evidence TEXT)')
        sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
        import distribute
        results={}
        for channel,(edition,text) in offers.items():
            distribute.VERSION=edition
            # Existing Facebook adapter verifies page ID, exact business name and CREATE_CONTENT.
            results[channel]=distribute.dispatch(db,channel,lambda c=channel,t=text: distribute.facebook(t, next(line for line in t.splitlines() if line.startswith('https://www.tolley.io/housing/'))) if c=='facebook' else linkedin_prepare(t))
        db.close();print(json.dumps(results))
if __name__=='__main__':main()
