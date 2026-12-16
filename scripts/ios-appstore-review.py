"""Inspect only Labeeb's App Store release using repository-scoped credentials."""
import os, re, time, json, sys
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

def compact(x):
    return {"id":x["id"],"attributes":x.get("attributes",{})}
def write(method,path,data):
    r=session.request(method,"https://api.appstoreconnect.apple.com/v1/"+path,json={"data":data},timeout=60)
    if not r.ok:
        print(path,r.status_code,r.text)
        r.raise_for_status()
    return r.json() if r.content else {}
apps=get("apps",**{"filter[bundleId]":"ai.alshaye.labeeb"})["data"]
assert len(apps)==1
app=apps[0]
aid=app["id"]
assert aid=="6837645517"
show("APP",compact(app))
versions=get(f"apps/{aid}/appStoreVersions",**{"filter[platform]":"IOS","limit":20})["data"]
show("VERSIONS",[compact(v) for v in versions])
builds=get("builds",**{"filter[app]":aid,"sort":"-uploadedDate","limit":10})["data"]
show("BUILDS",[compact(b) for b in builds])
submissions=get(f"apps/{aid}/reviewSubmissions",limit=20)["data"]
show("SUBMISSIONS",[compact(s) for s in submissions])
target=[v for v in versions if v["attributes"]["versionString"]=="0.1.3"]
if not target:
    assert os.environ.get("REVIEW_ACTION","inspect")=="inspect", "Create the store version and upload metadata first"
    sys.exit(0)
assert len(target)==1
v=target[0]; vid=v["id"]
locales=get(f"appStoreVersions/{vid}/appStoreVersionLocalizations",limit=50)["data"]
for loc in locales:
    show("LOCALIZATION",compact(loc))
    sets=get(f"appStoreVersionLocalizations/{loc['id']}/appScreenshotSets")["data"]
    count=0
    for ss in sets:
        shots=get(f"appScreenshotSets/{ss['id']}/appScreenshots",limit=50)["data"]
        show("SCREENSHOTS",{"locale":loc["attributes"]["locale"],"display":ss["attributes"],"files":[{"name":x["attributes"].get("fileName"),"state":x["attributes"].get("assetDeliveryState")} for x in shots]})
        # The Arabic page capture was visually reviewed and caught an empty page
        # before Wikipedia rendered. Omit only that generated screenshot.
        if os.environ.get("REVIEW_ACTION")=="submit" and loc["attributes"]["locale"]=="ar-SA":
            for shot in list(shots):
                if shot["attributes"].get("fileName")=="02_page.png":
                    assert len(shots)>1
                    write("DELETE",f"appScreenshots/{shot['id']}",None)
                    shots.remove(shot)
                    show("REMOVED_INCOMPLETE_CAPTURE",{"locale":"ar-SA","file":"02_page.png"})
        count+=len(shots)
        assert all(x["attributes"].get("assetDeliveryState",{}).get("state")=="COMPLETE" for x in shots),"Screenshots still processing"
    if loc["attributes"]["locale"] in ("ar-SA", "en-US"):
        assert count>0, "Missing screenshots for a primary store locale"
detail=get(f"appStoreVersions/{vid}/appStoreReviewDetail")["data"]
show("REVIEW_DETAIL",{"id":detail["id"],"presentFields":[k for k,v in detail["attributes"].items() if v],"demoAccountRequired":detail["attributes"].get("demoAccountRequired")})
show("LINKED_BUILD",get(f"appStoreVersions/{vid}/relationships/build")["data"])
if os.environ.get("REVIEW_ACTION","inspect")!="submit":
    sys.exit(0)
assert os.environ.get("TARGET_VERSION")=="0.1.3"
assert os.environ.get("TARGET_BUILD")=="202612161057"
build=[b for b in builds if b["attributes"]["version"]==os.environ["TARGET_BUILD"]]
assert len(build)==1
b=build[0]; bid=b["id"]
assert b["attributes"]["processingState"]=="VALID" and not b["attributes"]["expired"]
assert b["attributes"].get("usesNonExemptEncryption") is False
pr=get(f"builds/{bid}/preReleaseVersion")["data"]
assert pr["attributes"]["version"]=="0.1.3" and pr["attributes"]["platform"]=="IOS"
assert all(detail["attributes"].get(k) for k in ["contactFirstName","contactLastName","contactPhone","contactEmail"])
assert {l["attributes"]["locale"] for l in locales}>={"ar-SA","en-US"}
assert all(l["attributes"].get("whatsNew") and l["attributes"].get("description") and l["attributes"].get("supportUrl") for l in locales)
state=v["attributes"]["appStoreState"]
if state in ["WAITING_FOR_REVIEW","IN_REVIEW","PENDING_DEVELOPER_RELEASE"]:
    assert get(f"appStoreVersions/{vid}/relationships/build")["data"]["id"]==bid
    show("ALREADY_SUBMITTED",compact(v)); sys.exit(0)
assert state in ["PREPARE_FOR_SUBMISSION","READY_FOR_REVIEW"],state
if state=="PREPARE_FOR_SUBMISSION":
    write("PATCH",f"appStoreVersions/{vid}",{"type":"appStoreVersions","id":vid,"attributes":{"releaseType":"MANUAL"},"relationships":{"build":{"data":{"type":"builds","id":bid}}}})
else:
    assert get(f"appStoreVersions/{vid}/relationships/build")["data"]["id"]==bid
    assert v["attributes"]["releaseType"]=="MANUAL"
active=[s for s in submissions if s["attributes"].get("platform")=="IOS" and s["attributes"]["state"]!="COMPLETE"]
assert len(active)<=1,"Multiple active submissions; inspect manually"
if active:
    sub=active[0]
    assert sub["attributes"]["state"]=="READY_FOR_REVIEW",sub["attributes"]["state"]
else:
    sub=write("POST","reviewSubmissions",{"type":"reviewSubmissions","attributes":{"platform":"IOS"},"relationships":{"app":{"data":{"type":"apps","id":aid}}}})["data"]
sid=sub["id"]
items=get(f"reviewSubmissions/{sid}/items",include="appStoreVersion")["data"]
assert len(items)<=1,"Unrelated review items present"
if items:
    assert items[0]["relationships"]["appStoreVersion"]["data"]["id"]==vid
else:
    write("POST","reviewSubmissionItems",{"type":"reviewSubmissionItems","relationships":{"reviewSubmission":{"data":{"type":"reviewSubmissions","id":sid}},"appStoreVersion":{"data":{"type":"appStoreVersions","id":vid}}}})
show("SUBMIT_RESULT",compact(write("PATCH",f"reviewSubmissions/{sid}",{"type":"reviewSubmissions","id":sid,"attributes":{"submitted":True}})["data"]))
show("FINAL_VERSION",compact(get(f"appStoreVersions/{vid}")["data"]))
show("FINAL_SUBMISSION",compact(get(f"reviewSubmissions/{sid}")["data"]))
