#!/usr/bin/env python3
"""Read broker forwards without opening tracked links or sending mail."""
import email,hashlib,imaplib,json,os,re
from datetime import datetime,timedelta,timezone
from email.utils import getaddresses
from zoneinfo import ZoneInfo
import requests

def parse_forward(sender,text,message_id,received_at):
    address=sender.strip().lower()
    if address!='marta@unitedre.net':return None
    if not re.search(r'possible (buyer|seller) lead|original bullseye lead|new lead alert',text,re.I):return None
    # Ignore a later conversation quoting an already imported referral.
    text=re.split(r'(?m)^On .{0,500}wrote:\s*$',text)[0]
    lines=re.sub(r'(?m)^\s*(?:>\s*)+','',text)
    # Gmail plain text retains bold markers and duplicates linked phone digits.
    lines=re.sub(r'<[^>\r\n]*>', '', lines).replace('*','')
    def field(pattern):
        m=re.search(r'(?im)^\s*(?:'+pattern+r')\s*:\s*([^\r\n]+)',lines)
        return m.group(1).strip() if m else ''
    name=field('name') or ' '.join(filter(None,[field('first name'),field('last name')]))
    phone=field(r'phone(?: number)?');mail=field('email|e-mail|eamil')
    if not name or not (phone or mail):return None
    digits=re.sub(r'\D','',phone)
    if len(digits)==11 and digits.startswith('1'):digits=digits[1:]
    phone='+1'+digits if re.fullmatch(r'[2-9]\d{2}[2-9]\d{6}',digits) else ''
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',mail):mail=''
    if not phone and not mail:return None
    buyer=field('buyer').lower()=='yes';seller=field('seller').lower()=='yes'
    role='both' if buyer and seller else 'seller' if seller else 'buyer' if buyer else 'unknown'
    inquiry=field('inquiry date');stamp=received_at
    if inquiry:
        try:stamp=datetime.strptime(re.sub(r'\s+(CST|CDT)$','',inquiry),'%m/%d/%Y %H:%M:%S').replace(tzinfo=ZoneInfo('America/Chicago')).astimezone(timezone.utc).isoformat().replace('+00:00','Z')
        except ValueError:pass
    comment=re.search(r'(?im)^\s*comments\s*:[ \t]*([^\r\n]*(?:\r?\n(?!\s*$|\s*[\w -]+:)[^\r\n]+)*)',lines)
    comments=' '.join(comment.group(1).split()) if comment else ''
    return {'name':name[:150],**({'phone':phone} if phone else {}),**({'email':mail.lower()} if mail else {}),
        'role':role,'source':'broker_referral','sourceRef':'broker-message:'+hashlib.sha256(message_id.encode()).hexdigest(),
        'inquiryAt':stamp,'comments':comments[:3500],
        'permissionEvidence':'Original real estate inquiry forwarded by Marta Grace, United Real Estate KC. Referral fee not stated; verify terms with broker.'}

def main():
    if os.environ.get('EMAIL_SERVER_HOST')!='smtp.gmail.com':raise RuntimeError('Supported read-only Gmail connection required')
    count=0
    with imaplib.IMAP4_SSL('imap.gmail.com',timeout=30) as client:
        client.login(os.environ['EMAIL_SERVER_USER'],os.environ['EMAIL_SERVER_PASSWORD'])
        status,_=client.select('INBOX',readonly=True)
        if status!='OK':raise RuntimeError('Inbox unavailable')
        since=(datetime.now(timezone.utc)-timedelta(days=7)).strftime('%d-%b-%Y')
        status,data=client.uid('search',None,'SINCE',since,'FROM','"marta@unitedre.net"')
        if status!='OK' or len(data[0].split())>100:raise RuntimeError('Bounded mailbox search failed')
        for uid in data[0].split():
            status,parts=client.uid('fetch',uid,'(BODY.PEEK[]<0.65536>)')
            if status!='OK':raise RuntimeError('Read failed')
            raw=next(p[1] for p in parts if isinstance(p,tuple));message=email.message_from_bytes(raw)
            senders=getaddresses(message.get_all('From',[]))
            if len(senders)!=1:continue
            text='\n'.join(p.get_payload(decode=True).decode(p.get_content_charset() or 'utf-8',errors='replace') for p in message.walk() if p.get_content_type()=='text/plain' and p.get_payload(decode=True))
            mid=message.get('Message-ID') or hashlib.sha256(raw).hexdigest()
            # Keep retries stable even if Date is missing. Do not invent a fresh inquiry on each poll.
            try:received=email.utils.parsedate_to_datetime(message['Date']).astimezone(timezone.utc).isoformat().replace('+00:00','Z')
            except (ValueError,TypeError):continue
            payload=parse_forward(senders[0][1],text,mid,received)
            if not payload:continue
            r=requests.post('https://www.tolley.io/api/svc/leads',headers={'Authorization':'Bearer '+os.environ['LEAD_SERVICE_TOKEN'],'Idempotency-Key':payload['sourceRef']},json=payload,timeout=30,allow_redirects=False)
            r.raise_for_status();count+=1
    print(json.dumps({'state':'complete','accepted_or_replayed':count}))
if __name__=='__main__':
    try:main()
    except Exception as exc:print(json.dumps({'state':'failed','error':type(exc).__name__}));raise SystemExit(1)
