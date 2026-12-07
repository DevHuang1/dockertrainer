import { createHash } from 'node:crypto';

const step = (title, detail, command, why) => ({ title, detail, command, why });
const output = (name, expected) => ({ name, expected, format: 'text' });
const upstream = '[site]\nroot = release\nhealth_path = /health.txt\n';
const health = 'billing ready\n';
const settings = 'workers=4\ntimeout=30\n';
const digest = createHash('sha256').update(settings).digest('hex');

// Probe a real ephemeral loopback endpoint with the learner’s document root and path.
const smoke = `import configparser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.request import urlopen
from urllib.error import URLError

config = configparser.ConfigParser()
config.read("site.ini")
site = config["site"]
handler = partial(SimpleHTTPRequestHandler, directory=site["root"])
with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with urlopen(f"http://127.0.0.1:{server.server_port}" + site["health_path"], timeout=3) as response:
            body = response.read().decode().strip()
            if body != "billing ready":
                raise SystemExit("Unexpected health response: " + body)
            print(f"{response.status} {body}")
    except URLError as error:
        raise SystemExit("Health check failed: " + str(error))
    finally:
        server.shutdown()
        thread.join()
`;

export const vpsTrack = {
  id: 'ubuntu-vps', title: 'Ubuntu VPS Operations', icon: 'server', color: 'blue',
  labs: [
    {
      id:'vps-console-acceptance',title:'Accept a newly provisioned Ubuntu VPS',level:'Beginner',minutes:8,
      description:'Your team ordered a Z.com-style Ubuntu VPS. Compare the fictional provisioning ticket with a captured first-boot console session before releasing it to the application team.',
      files:{'ticket.txt':'OS=Ubuntu 24.04 LTS\nvCPU=2\nroot_min_GiB=35\ncloud_init=done\n','console.log':'PRETTY_NAME="Ubuntu 24.04 LTS"\n$ nproc\n2\n$ df -h /\nFilesystem Size Used Avail Use% Mounted on\n/dev/vda1 38G 4G 34G 11% /\n$ cloud-init status\nstatus: running\n'},
      steps:[step('Compare the ticket and console','Read ticket.txt and console.log. Check all four ticket fields against the console output: the OS version, the vCPU count from `nproc`, the total root filesystem size from the Size column of `df -h /`, and the `cloud-init status` result.', 'cat ticket.txt && cat console.log', 'Ticket and console are independent sources; comparing them catches provisioning drift.'),step('Find the unfinished check','Compare all four ticket keys with the console. For root_min_GiB use the Size column from `df -h /` (38G), not the Avail column. Find the one requirement that does not match, then create blocker.txt with that ticket key only, exactly as written in ticket.txt (for example `OS`, not its value). Use Editor → New file if the file is not listed. The file must contain only the key and no other text.', undefined, 'The unmet requirement is the reason to hold acceptance.'),step('Issue the handoff decision','Create decision.txt and write exactly `hold` if any of the four requirements fails, or `accept` only if all four pass. Use Editor → New file if needed. The file must contain only that single word and no other text.', undefined, 'All requirements must pass before the host is released to the application team.')],
      solution:[output('blocker.txt','cloud_init'),output('decision.txt','hold')],
    },
    {
      id:'vps-netplan-review',title:'Review a static address before a maintenance window',level:'Intermediate',minutes:12,
      description:'The proposed Netplan file would put the guest on the wrong subnet. Reconcile the local proposal with the allocation ticket.',
      files:{'allocation.txt':'interface ens3\naddress 192.0.2.18/27\ngateway 192.0.2.1\nresolver 192.0.2.2\n','netplan.yaml':'network:\n  version: 2\n  ethernets:\n    ens3:\n      dhcp4: false\n      addresses: [192.0.2.18/30]\n      routes: [{to: default, via: 192.0.2.33}]\n      nameservers: {addresses: [192.0.2.2]}\n'},
      openFile:'netplan.yaml',steps:[step('Inspect the allocation','Read allocation.txt and netplan.yaml. Compare the interface name, address prefix, default gateway, and nameserver; the allocation ticket is the source of truth for every value.', 'cat allocation.txt netplan.yaml', 'Prefix and gateway errors can take the host off the network, so compare before editing.'),step('Repair the proposal','In netplan.yaml set `addresses` to the ticket address with its /27 prefix, the default route `via` to the ticket gateway, and `nameservers.addresses` to the ticket resolver. Keep `dhcp4: false`, the interface `ens3`, and all YAML types, then save.', undefined, 'Every field must match the ticket; preserving names and types keeps Netplan valid.'),step('Review before applying','Confirm the Editor reports no YAML errors, then choose Check lab to compare the parsed file with the allocation. On a real Ubuntu guest, run `netplan generate` before applying the change live.', undefined, 'YAML validation and Check lab catch syntax and allocation mistakes before apply.')],
      solution:{name:'netplan.yaml',format:'yaml',expected:{network:{version:2,ethernets:{ens3:{dhcp4:false,addresses:['192.0.2.18/27'],routes:[{to:'default',via:'192.0.2.1'}],nameservers:{addresses:['192.0.2.2']}}}}}},
    },
    {
      id:'vps-health-probe',title:'Rehearse a web health check before cutover',level:'Intermediate',minutes:12,
      description:'The billing virtual host serves an old release. Fix the practice server’s document root and capture a successful HTTP response before approving the cutover.',
      files:{'site.ini':upstream.replace('root = release','root = previous'),'release/health.txt':health,'previous/health.txt':'billing draining\n','smoke.py':smoke},
      openFile:'site.ini',steps:[step('Reproduce the failure','Run `python3 smoke.py`. It starts a temporary loopback server using site.ini and requests the configured health path; it must fail because the current document root serves the draining release.', 'python3 smoke.py', 'Seeing the wrong health response proves the document root is misconfigured.'),step('Find the right release','Compare previous/health.txt and release/health.txt. The accepted release must return `billing ready`; set `root` in site.ini to that directory and keep `health_path = /health.txt`, then save.', 'cat previous/health.txt release/health.txt', 'Comparing health files identifies which release is the correct one.'),step('Capture acceptance evidence','Run `python3 smoke.py > receipt.txt && cat receipt.txt`. The probe must exit 0, and receipt.txt must contain exactly `200 billing ready` with no extra output.', 'python3 smoke.py > receipt.txt && cat receipt.txt', 'The redirect saves the successful probe output as the cutover receipt.')],
      solution:[output('receipt.txt','200 billing ready'),{name:'site.ini',format:'site-ini',expected:{root:'release',health_path:'/health.txt'}}],
    },
    {
      id:'vps-journal-triage',title:'Explain a service restart loop at handoff',level:'Advanced',minutes:15,
      description:'A newly configured systemd service keeps restarting. Use its captured journal and deployment inventory to repair the working directory in the staging drop-in.',
      files:{'journal.log':'08:10 systemd[1]: Started billing.service\n08:10 billing[803]: Failed at step CHDIR spawning /usr/bin/python3: No such file or directory\n08:10 systemd[1]: billing.service: Main process exited, status=200/CHDIR\n08:11 systemd[1]: billing.service: Scheduled restart job\n','inventory.txt':'/srv/billing/releases/41 retired\n/srv/billing/releases/42 active\n/usr/bin/python3 installed\n','override.conf':'[Service]\nWorkingDirectory=/srv/billing/releases/40\n'},
      openFile:'override.conf',steps:[step('Extract the first actionable error','Run the inserted grep over journal.log in time order. Identify the first failure line and its systemd status token; ignore later restart lines until you know the cause.', "grep -nE 'CHDIR|restart' journal.log", 'The first actionable line tells you which systemd step failed.'),step('Repair the drop-in','Read inventory.txt and find the release marked `active`. In override.conf set `WorkingDirectory` to that absolute path, keep it under `[Service]`, and save.', 'cat inventory.txt override.conf', 'The active release path is the only correct WorkingDirectory.'),step('Document the failure','Write the exact status token from the first failure line, including the numeric part and slash (for example `200/CHDIR`), alone to cause.txt.', undefined, 'The exact status token is the evidence for the post-incident review.')],
      solution:[output('cause.txt','200/CHDIR'),{name:'override.conf',format:'service-ini',expected:{WorkingDirectory:'/srv/billing/releases/42'}}],
    },
    {
      id:'vps-restore-check',title:'Verify a configuration backup before restoring it',level:'Advanced',minutes:15,
      description:'Two backup copies arrived after a failed rollout. Compare their contents with the trusted release digest, restore the intact configuration locally, and verify the restored bytes.',
      files:{'backup-a.conf':settings.replace('timeout=30','timeout=3'),'backup-b.conf':settings,'release.sha.txt':digest+'  restored.conf\n'},
      steps:[step('Compare candidate digests','Run `shasum -a 256 backup-*.conf` and compare each digest with the digest in release.sha.txt. Exactly one candidate must match; note its filename.', 'shasum -a 256 backup-*.conf && cat release.sha.txt', 'Hashing shows which backup is byte-identical to the trusted release.'),step('Restore the verified candidate','Copy the matching backup to restored.conf in the workspace root. Do not rename it, edit its contents, or modify the original backup.', undefined, 'Only the matching candidate should be restored.'),step('Verify the restored bytes','Run `shasum -a 256 -c release.sha.txt > verification.txt && cat verification.txt`. The check must exit 0 and verification.txt must contain exactly `restored.conf: OK`.', 'shasum -a 256 -c release.sha.txt > verification.txt && cat verification.txt', 'The verification output proves the restored file matches the manifest.')],
      solution:[{name:'restored.conf',format:'bytes',expected:settings},output('verification.txt','restored.conf: OK')],
    },
  ].map(lab=>({...lab,topic:'Ubuntu VPS configuration testing'})),
};
