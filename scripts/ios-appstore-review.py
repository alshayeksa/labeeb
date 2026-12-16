"""Inspect only Labeeb's App Store release using repository-scoped credentials."""
import os, re, time, json
import jwt, requests
body = re.sub(r"\s+", "", re.sub(r"-----[A-Z ]+-----", "", os.environ["KEY"].replace("\\n", "\n")))
pem = "-----BEGIN PRIVATE KEY-----\n" + "\n".join(body[i:i+64] for i in range(0,len(body),64)) + "\n-----END PRIVATE KEY-----\n"
token = jwt.encode({"iss":os.environ["ISSUER_ID"].strip(),"iat":int(time.time()),"exp":int(time.time())+900,"aud":"appstoreconnect-v1"},pem,algorithm="ES256",headers={"kid":os.environ["KEY_ID"].strip()})
session=requests.Session()
session.headers.update({"Authorization":"Bearer "+token})
def get(path, **params):
    r=session.get("https://api.appstoreconnect.apple.com/v1/"+path,params=params,timeout=60)
    if not r.ok:
        print(path, r.status_code, r.text)
        r.raise_for_status()
    return r.json()
def show(label,data):
    print(label+" "+json.dumps(data,ensure_ascii=False))
apps=get("apps",**{"filter[bundleId]":"ai.alshaye.labeeb"})["data"]
assert len(apps)==1
app=apps[0]
show("APP",app)
aid=app["id"]
versions=get(f"apps/{aid}/appStoreVersions",**{"filter[platform]":"IOS","limit":20})["data"]
show("VERSIONS",versions)
show("BUILDS",get("builds",**{"filter[app]":aid,"sort":"-uploadedDate","limit":5})["data"])
show("SUBMISSIONS",get(f"apps/{aid}/reviewSubmissions",limit=20)["data"])
for v in versions:
    vid=v["id"]
    show("LOCALIZATIONS "+vid,get(f"appStoreVersions/{vid}/appStoreVersionLocalizations")["data"])
    r=session.get(f"https://api.appstoreconnect.apple.com/v1/appStoreVersions/{vid}/appStoreReviewDetail",timeout=60)
    if r.ok:
        d=r.json()["data"]
        show("REVIEW_DETAIL "+vid, {"id":d["id"],"presentFields":[k for k,v in d["attributes"].items() if v],"demoAccountRequired":d["attributes"].get("demoAccountRequired")})
    show("LINKED_BUILD "+vid,get(f"appStoreVersions/{vid}/relationships/build")["data"])
