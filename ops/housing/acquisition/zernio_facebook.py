"""Publish only to the owner's explicitly selected, verified Zernio Facebook page."""
import json
import os
from pathlib import Path
import re
import time
from urllib.parse import urlparse
import uuid
import requests
BASE='https://zernio.com/api/v1'

def validate_account(accounts,account_id,page_id):
    matches=[a for a in accounts if a.get('_id')==account_id]
    if len(matches)!=1:raise ValueError('Selected Zernio account unavailable')
    a=matches[0]
    url=urlparse(a.get('profileUrl',''))
    if (a.get('platform')!='facebook' or a.get('isActive') is not True
        or a.get('enabled') is False or a.get('needsReconnection') is True
        or a.get('displayName','').casefold()!='your kc homes'
        or url.hostname not in ('facebook.com','www.facebook.com')
        or url.path.strip('/')!=page_id
        or not a.get('platformUserId','').endswith(':page:'+page_id)):
        raise ValueError('Selected Facebook page identity or connection changed')
    return a

def published_url(post,account_id):
    for target in post.get('platforms',[]):
        account=target.get('accountId')
        if isinstance(account,dict):account=account.get('_id')
        if target.get('platform')=='facebook' and account==account_id and target.get('status')=='published':
            url=target.get('platformPostUrl') or target.get('publishedUrl') or ''
            parsed=urlparse(url)
            if parsed.scheme=='https' and parsed.hostname in ('facebook.com','www.facebook.com','m.facebook.com','fb.com'):
                return url
    return None

def prepare(text,edition,state):
    key=os.environ.get('ZERNIO_API_KEY','')
    account_id=os.environ.get('KC_ZERNIO_FACEBOOK_ACCOUNT_ID','')
    page_id=os.environ.get('KC_FACEBOOK_PAGE_ID','')
    if not key or not re.fullmatch('[a-f0-9]{24}',account_id) or not page_id.isdigit():
        raise ValueError('Zernio Facebook configuration required')
    headers={'Authorization':'Bearer '+key}
    response=requests.get(BASE+'/accounts',headers=headers,timeout=30)
    response.raise_for_status()
    validate_account(response.json().get('accounts',[]),account_id,page_id)
    request_id=str(uuid.uuid5(uuid.NAMESPACE_URL,'tolley:kc-acquisition:'+edition+':facebook:'+account_id))
    receipt_path=Path(state)/('zernio-'+edition+'-facebook.json')
    def save(post):
        data={'postId':post.get('_id'),'status':post.get('status'),'accountId':account_id,
              'pageId':page_id,'requestId':request_id,'publishedUrl':published_url(post,account_id)}
        temporary=receipt_path.with_suffix('.tmp')
        temporary.write_text(json.dumps(data,indent=2));temporary.chmod(0o600);temporary.replace(receipt_path)
        return data['publishedUrl']
    def send():
        response=requests.post(BASE+'/posts',headers={**headers,'Idempotency-Key':request_id},
            json={'content':text,'publishNow':True,'platforms':[{'platform':'facebook','accountId':account_id}]},timeout=60)
        response.raise_for_status()
        data=response.json();post=data.get('post') or data.get('existingPost') or {}
        post_id=post.get('_id') or data.get('postId')
        if not isinstance(post_id,str) or not re.fullmatch('[a-f0-9]{24}',post_id):
            raise RuntimeError('Zernio post receipt missing; reconcile before retry')
        post['_id']=post_id
        url=save(post)
        for _ in range(4):
            if url:return url
            if post.get('status') in ('failed','cancelled'):break
            time.sleep(2)
            response=requests.get(BASE+'/posts/'+post_id,headers=headers,timeout=30)
            response.raise_for_status();post=response.json().get('post') or {};post['_id']=post_id
            url=save(post)
        if url:return url
        raise RuntimeError('Zernio publication not confirmed; saved post ID requires reconciliation')
    return send
