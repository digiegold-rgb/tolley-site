"""Read-only Gmail inbox adapter. Only known acquisition senders become stop events."""
import email
import hashlib
from email.utils import getaddresses, parsedate_to_datetime
import imaplib
import os
from datetime import datetime,timezone,timedelta
import requests

def api(method, payload=None):
    response=requests.request(method,'https://www.tolley.io/api/housing/delivery-event',json=payload,
        headers={'Authorization':'Bearer '+os.environ['HOUSING_DELIVERY_EVENT_SECRET']},timeout=30)
    response.raise_for_status();return response.json()

def main():
    if os.environ.get('EMAIL_SERVER_HOST')!='smtp.gmail.com': raise RuntimeError('Configure an explicit supported mailbox adapter')
    recipients=api('GET')['recipients']
    with imaplib.IMAP4_SSL('imap.gmail.com',timeout=30) as client:
        client.login(os.environ['EMAIL_SERVER_USER'],os.environ['EMAIL_SERVER_PASSWORD'])
        status,_=client.select('INBOX',readonly=True)
        if status!='OK':raise RuntimeError('Inbox unavailable')
        for recipient in recipients:
            address=recipient['email'];since=datetime.fromisoformat(recipient['since'].replace('Z','+00:00'))
            # Exclude IMAP metacharacters even though intake email validation should already reject these.
            if any(c in address for c in '\r\n"\\'):raise RuntimeError('Invalid mailbox address')
            status,data=client.uid('search',None,'SINCE',since.strftime('%d-%b-%Y'),'FROM','"'+address+'"')
            if status!='OK':raise RuntimeError('Mailbox search failed')
            ids=data[0].split()
            if len(ids)>100:raise RuntimeError('Mailbox result limit exceeded')
            for uid in ids:
                status,parts=client.uid('fetch',uid,'(BODY.PEEK[]<0.65536>)')
                if status!='OK':raise RuntimeError('Mailbox header fetch failed')
                message=email.message_from_bytes(next(p[1] for p in parts if isinstance(p,tuple)))
                try:stamp=parsedate_to_datetime(message.get('Date',''))
                except (TypeError,ValueError):continue
                if stamp.tzinfo is None:continue
                if stamp>since and address.lower() in [v.lower() for _,v in getaddresses(message.get_all('From',[]))]:
                    text=''
                    for part in message.walk():
                        if part.get_content_type()=='text/plain' and part.get_content_disposition()!='attachment':
                            content=part.get_payload(decode=True)
                            if content:text=content.decode(part.get_content_charset() or 'utf-8',errors='replace')[:8000];break
                    mid=message.get('Message-ID') or 'sha256:'+hashlib.sha256(message.as_bytes()).hexdigest()
                    api('POST',{'email':address,'event':'reply','messageId':mid[:500],'receivedAt':stamp.astimezone(timezone.utc).isoformat().replace('+00:00','Z'),'text':text})
        # Delivery-status reports are inspected only for known acquisition recipients.
        earliest=(datetime.now(timezone.utc)-timedelta(days=14)).strftime('%d-%b-%Y')
        status,data=client.uid('search',None,'SINCE',earliest,'HEADER','Content-Type','multipart/report')
        if status!='OK':raise RuntimeError('Bounce search failed')
        if len(data[0].split())>100:raise RuntimeError('Bounce result limit exceeded')
        known={r['email'].lower():datetime.fromisoformat(r['since'].replace('Z','+00:00')) for r in recipients}
        for uid in data[0].split():
            status,parts=client.uid('fetch',uid,'(BODY.PEEK[]<0.65536>)')
            if status!='OK':raise RuntimeError('Bounce fetch failed')
            message=email.message_from_bytes(next(p[1] for p in parts if isinstance(p,tuple)))
            try:stamp=parsedate_to_datetime(message.get('Date',''))
            except (TypeError,ValueError):continue
            if not stamp.tzinfo:continue
            for part in message.walk():
                address=part.get('Final-Recipient','').split(';')[-1].strip().lower()
                if address in known and stamp>known[address] and part.get('Action','').lower()=='failed':api('POST',{'email':address,'event':'bounce'})
    api('POST',{'event':'scan_complete'})
    print('Acquisition mailbox scan complete')
if __name__=='__main__':main()
