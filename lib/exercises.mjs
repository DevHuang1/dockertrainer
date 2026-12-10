import { parse, stringify } from 'yaml';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const services = ['checkout', 'payments', 'inventory', 'search', 'catalog', 'shipping', 'identity', 'billing', 'notifications', 'analytics'];
const field = (title, path, value, why) => ({ title, path: path.split('.'), value, why });
const images = i => 'nginx:1.27.' + (i % 5);
const configTopics = [
  ['docker','Compose services','compose.yaml', s => ({services:{[s]:{image:'nginx:alpine'}}}), [
    field('Pin the service image','services.$.image',images,'An unpinned tag can resolve to a different build on the next deploy, so pinning keeps reviews and rollbacks reproducible.'),
    field('Set the restart policy','services.$.restart',()=>'unless-stopped','The restart policy decides whether the service recovers from a crash or stays down until someone notices.'),
    field('Limit process count','services.$.pids_limit',i=>64+i*8,'A process limit stops a runaway service from exhausting the host and taking other containers with it.'),
    field('Set application concurrency','services.$.environment.WORKERS',i=>String(i+2),'WORKERS controls how many requests the service handles at once and must match the CPU and memory budget.'),
    field('Make the root filesystem read-only','services.$.read_only',()=>true,'A read-only root filesystem blocks accidental writes and limits what an exploited process can change.')]],
  ['kubernetes','Deployment settings','deployment.yaml', s => ({apiVersion:'apps/v1',kind:'Deployment',metadata:{name:s},spec:{selector:{matchLabels:{app:s}},template:{metadata:{labels:{app:s}},spec:{containers:[{name:s,image:'nginx:alpine'}]}}}}),[
    field('Set replica count','spec.replicas',i=>i+2,'Replicas determine capacity and availability; too few can drop traffic during a rollout.'),
    field('Reserve container memory','spec.template.spec.containers.0.resources.requests.memory',i=>(64+i*16)+'Mi','A memory request lets the scheduler pick a node that can actually fit the pod.'),
    field('Set rollout deadline','spec.progressDeadlineSeconds',i=>180+i*30,'The deadline stops a broken rollout from hanging indefinitely and surfaces the failure.'),
    field('Keep rollout history','spec.revisionHistoryLimit',i=>i+2,'Revision history is the rollback path when a new version misbehaves.'),
    field('Pin the deployed image','spec.template.spec.containers.0.image',images,'Pinning the image makes the deployment reproducible and prevents surprise upgrades.')]],
  ['kubernetes','Batch scheduling','job.yaml',s=>({apiVersion:'batch/v1',kind:'Job',metadata:{name:s},spec:{template:{spec:{restartPolicy:'Never',containers:[{name:s,image:'busybox:1.36',command:['echo','done']}]}}}}),[
    field('Limit retries','spec.backoffLimit',i=>i+1,'A retry limit stops a failing job from looping forever and consuming cluster resources.'),
    field('Set parallel workers','spec.parallelism',i=>i+1,'Parallelism controls throughput and how much cluster capacity the batch consumes.'),
    field('Require successful completions','spec.completions',i=>10+i,'Completions define what done means for a batch job.'),
    field('Expire completed jobs','spec.ttlSecondsAfterFinished',i=>300+i*60,'TTL cleanup prevents finished jobs from accumulating and cluttering the namespace.'),
    field('Bound job duration','spec.activeDeadlineSeconds',i=>120+i*30,'An active deadline stops a stuck job and frees its resources.')]],
  ['ci','GitHub Actions','workflow.yaml',s=>({name:s,on:['push'],jobs:{test:{'runs-on':'ubuntu-latest',steps:[{run:'echo testing'}]}}}),[
    field('Bound job duration','jobs.test.timeout-minutes',i=>i+3,'A timeout prevents a hung job from holding a runner until the platform global limit.'),
    field('Select a runner','jobs.test.runs-on',()=>'ubuntu-24.04','The runner image decides which tools and OS versions the job can rely on.'),
    field('Name the test job','jobs.test.name',(_,s)=>s+' checks','A clear job name makes failures easy to find in the checks list and logs.'),
    field('Limit repository permissions','permissions.contents',()=>'read','Least-privilege permissions reduce what a compromised workflow can change.'),
    field('Group concurrent builds','concurrency.group',(_,s)=>s+'-build','A concurrency group cancels superseded runs and saves runner minutes.')]],
  ['ci','GitLab pipelines','.gitlab-ci.yml',s=>({verify:{script:['echo '+s]}}),[
    field('Select the build image','verify.image',i=>'python:3.'+(10+i%4)+'-slim','The image provides the runtime and tools the job scripts assume.'),
    field('Set job timeout','verify.timeout',i=>(i+3)+' minutes','A timeout stops a stuck job from blocking the pipeline.'),
    field('Mark superseded jobs interruptible','verify.interruptible',()=>true,'Interruptible jobs can be cancelled when a newer commit arrives, saving capacity.'),
    field('Choose a runner tag','verify.tags',(_,s)=>[s],'Tags route the job to a runner that has the required capacity or environment.'),
    field('Set the test worker count','verify.variables.WORKERS',i=>String(i+1),'WORKERS must match the runner resources to avoid oversubscription.')]],
  ['infra','Terraform variables','variables.tf.json',s=>({variable:{service_name:{type:'string',default:s},replicas:{type:'number'},zones:{type:'list(string)'}}}),[
    field('Set the replica default','variable.replicas.default',i=>i+2,'A sane default lets the module work without extra inputs while remaining easy to override.'),
    field('Describe the service variable','variable.service_name.description',(_,s)=>'Name of the '+s+' service','Descriptions are the module documentation and prevent misuse by other teams.'),
    field('Allow two availability zones','variable.zones.default',i=>['zone-'+(i+1),'zone-'+(i+2)],'Multiple zones keep the service available if one zone fails.'),
    field('Require a non-null service name','variable.service_name.nullable',()=>false,'Rejecting null catches missing configuration at plan time instead of deploy time.'),
    field('Document replica capacity','variable.replicas.description',(_,s)=>'Replica count for '+s,'Capacity documentation helps reviewers choose a safe value.')]],
  ['infra','Ansible inventory','inventory.yaml',s=>({all:{hosts:{[s]:{ansible_connection:'local'}}}}),[
    field('Set the inventory address','all.hosts.$.ansible_host',i=>'192.0.2.'+(i+10),'Ansible connects to this address; a wrong one targets the wrong machine.'),
    field('Set the interpreter path','all.hosts.$.ansible_python_interpreter',()=>'/usr/bin/python3','The interpreter path tells Ansible which Python runs the modules on the host.'),
    field('Set the host-specific port','all.hosts.$.ansible_port',i=>2200+i,'A non-default SSH port must be declared or Ansible cannot connect.'),
    field('Choose the remote user','all.hosts.$.ansible_user',(_,s)=>s,'The remote user determines the privileges and ownership of the tasks.'),
    field('Switch the connection plugin','all.hosts.$.ansible_connection',()=>'ssh','The connection plugin selects how Ansible reaches the host, such as local or SSH.')]],
  ['observe','Prometheus scraping','prometheus.yaml',s=>({global:{scrape_interval:'60s'},scrape_configs:[{job_name:s,static_configs:[{targets:['localhost:9090']}]}]}),[
    field('Tune the scrape interval','global.scrape_interval',i=>(15+i)+'s','The interval balances metric freshness against scrape load.'),
    field('Set the scrape timeout','global.scrape_timeout',i=>(3+i)+'s','The timeout must be shorter than the interval or scrapes overlap and queue.'),
    field('Set rule evaluation frequency','global.evaluation_interval',i=>(30+i)+'s','Evaluation frequency controls how quickly alerting rules react to new data.'),
    field('Update the metrics endpoint','scrape_configs.0.metrics_path',(_,s)=>'/'+s+'/metrics','The metrics path must match what the service actually exposes.'),
    field('Set the target label','scrape_configs.0.static_configs.0.labels.service',(_,s)=>s,'Labels let dashboards and alerts identify which service the metrics belong to.')]],
  ['infra','CloudFormation storage','template.yaml',s=>({Resources:{Archive:{Type:'AWS::S3::Bucket',Properties:{Tags:[{Key:'Service',Value:s}]}}}}),[
    field('Enable object versioning','Resources.Archive.Properties.VersioningConfiguration.Status',()=>'Enabled','Versioning protects against accidental overwrites and enables recovery.'),
    field('Retain the bucket on deletion','Resources.Archive.DeletionPolicy',()=>'Retain','Retain prevents a stack deletion from destroying stored data.'),
    field('Retain replaced storage','Resources.Archive.UpdateReplacePolicy',()=>'Retain','Retain on replace keeps the old bucket when a replacement is unavoidable.'),
    field('Block public ACLs','Resources.Archive.Properties.PublicAccessBlockConfiguration.BlockPublicAcls',()=>true,'Blocking public ACLs prevents accidental data exposure.'),
    field('Expire old objects','Resources.Archive.Properties.LifecycleConfiguration.Rules',i=>[{Status:'Enabled',ExpirationInDays:30+i*7}],'Lifecycle expiry controls storage cost and keeps only useful data.')]],
  ['kubernetes','Service routing','service.yaml',s=>({apiVersion:'v1',kind:'Service',metadata:{name:s},spec:{selector:{app:s},ports:[{port:80,targetPort:8080}]}}),[
    field('Change the exposed port','spec.ports.0.port',i=>8000+i,'The service port is the stable address clients use, so changing it affects every consumer.'),
    field('Route to a backend port','spec.ports.0.targetPort',i=>9000+i,'targetPort must match the container listening port or traffic goes nowhere.'),
    field('Name the service port','spec.ports.0.name',()=>'http','Named ports keep Service and pod references readable and stable.'),
    field('Enable session affinity','spec.sessionAffinity',()=>'ClientIP','Affinity keeps a client on one backend when state is stored locally.'),
    field('Route to the canary release','spec.selector.release',()=>'canary','A canary selector shifts only the intended traffic to the new version.')]],
];

const reportTopics = [
  ['linux','Filesystem capacity','volume','used_gib','GiB',['root','cache','logs','data']],
  ['docker','Container telemetry','container','rss_mib','MiB',['web','worker','proxy','cache']],
  ['kubernetes','Pod scheduling','node','pending_pods','pods',['worker-a','worker-b','worker-c','worker-d']],
  ['ci','Build performance','job','duration_s','seconds',['compile','lint','test','package']],
  ['git','Repository maintenance','branch','age_days','days',['release','staging','feature','archive']],
  ['observe','Request latency','endpoint','latency_ms','milliseconds',['health','items','orders','users']],
  ['observe','Incident response','incident','recovery_min','minutes',['queue','storage','gateway','worker']],
  ['infra','Cloud cost analysis','resource','cost_usd','USD',['compute','storage','network','database']],
  ['network','Network reliability','route','dropped_packets','packets',['edge','internal','transit','origin']],
  ['network','Backup recovery','snapshot','restore_s','seconds',['daily','weekly','monthly','hourly']],
];

export const extraTracks = [
  ['infra','Cloud & Infrastructure','layers','blue'],['observe','Observability & SRE','inspect','green'],['network','Networking & Recovery','server','amber'],
].map(([id,title,icon,color])=>({id,title,icon,color,labs:[]}));

const step = (title, detail, command, why) => ({title,detail,command,why});
const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,'');
function base(track, topic, title, service) {
  return {track,topic,id:[slug(topic),slug(title),service].join('-'),title:title+' · '+service,level:'Intermediate',minutes:6};
}
function setValue(doc,path,value) {
  let parent=doc;
  for(const key of path.slice(0,-1)) parent=parent[key] ??= {};
  parent[path.at(-1)]=value;
}

export function buildExercises() {
  const result=[];
  for(const [track,topic,file,initial,fields] of configTopics) {
    for(const [i,service] of services.entries()) for(const task of fields) {
      const name=file==='.gitlab-ci.yml'?'pipeline.yml':file;
      const doc=initial(service);
      const json=name.endsWith('.json');
      const content=json?JSON.stringify(doc,null,2)+'\n':stringify(doc);
      const path=task.path.map(key=>key==='$'?service:key);
      const value=task.value(i,service);
      const requirement='In '+name+', set '+path.join('.')+' to '+JSON.stringify(value)+'. Change only that value; keep every other key, list item, indentation, and type unchanged.';
      const description='The '+service+' team needs a reviewed change for its next rollout. '+requirement;
      setValue(doc,path,value);
      result.push({...base(track,topic,task.title,service),description,openFile:name,files:{[name]:content},
        steps:[step('Inspect the configuration','Open '+name+' in the Editor and locate '+path.join('.')+'. Read the surrounding keys and the current value so you know exactly what your edit should and should not touch.','cat '+name,'You need the current values before editing so you preserve everything the task does not ask you to change.'),step('Prepare the change for review',requirement+' Save the file after the edit.',undefined,task.why),step('Verify your change','Save '+name+', then choose Check lab. Stacklab parses the whole file and compares it with the expected document, including value types and every preserved key.',undefined,'Checking parses the saved file the way the tool will, catching indentation, quoting, and type mistakes that a visual scan can miss.')],
        solution:{name,format:json?'json':'yaml',expected:doc}});
    }
  }
  for(const [track,topic,entity,metric,unit,names] of reportTopics) {
    for(const [i,service] of services.entries()) {
      const rows=Array.from({length:12},(_,j)=>[names[(j+i)%4]+'-'+(1+Math.floor(j/4)),10+((i*19+j*23+i*j)%91)]);
      const threshold=45+i;
      const values=rows.map(row=>row[1]);
      const tasks=[
        ['Find the peak','largest '+metric+' in '+unit,"awk 'NR>1 && $2>m {m=$2} END {print m}'",Math.max(...values),'Capacity planning is driven by the worst case, not the average, so the peak tells the team what the system must survive.','Write the single largest value as one integer, with no unit or label, to result.txt.'],
        ['Calculate the total','sum of all '+metric+' values in '+unit,"awk 'NR>1 {s+=$2} END {print s}'",values.reduce((a,b)=>a+b,0),'The handoff needs a complete total across every row; a partial sum understates usage or cost.','Write the total as one integer, with no unit or label, to result.txt.'],
        ['Count threshold breaches','number of records with '+metric+' above '+threshold,"awk 'NR>1 && $2>"+threshold+" {n++} END {print n+0}'",values.filter(v=>v>threshold).length,'The breach count shows how widespread the problem is and whether the response should be broad or targeted.','Write the count as one integer, with no unit or label, to result.txt.'],
        ['List affected resources','names with '+metric+' above '+threshold+', one per line in input order',"awk 'NR>1 && $2>"+threshold+" {print $1}'",rows.filter(row=>row[1]>threshold).map(row=>row[0]).join('\n'),'Responders need names, not just a count, and input order keeps the list easy to compare with the snapshot.','Write one resource name per line in the same order as snapshot.txt, with no header and no blank lines, to result.txt.'],
        ['Find the minimum','smallest '+metric+' in '+unit,"awk 'NR==2 || (NR>2 && $2<m) {m=$2} END {print m}'",Math.min(...values),'The minimum shows the healthiest resource or the performance floor, which helps spot imbalance.','Write the single smallest value as one integer, with no unit or label, to result.txt.'],
      ];
      for(const [title,goal,filter,expected,why,output] of tasks) {
        const handoff = {
          'Filesystem capacity':'Storage operations is reviewing disk pressure',
          'Container telemetry':'The platform team is investigating memory usage',
          'Pod scheduling':'The cluster operator is investigating unscheduled workloads',
          'Build performance':'Release engineering is reviewing build times',
          'Repository maintenance':'The maintainers are preparing a branch cleanup',
          'Request latency':'The on-call engineer is investigating slow responses',
          'Incident response':'The incident lead is preparing a recovery-time review',
          'Cloud cost analysis':'Finance needs a resource spending breakdown',
          'Network reliability':'Network operations is tracing packet loss',
          'Backup recovery':'The recovery team is reviewing restore times',
        }[topic];
        const description=handoff+' for '+service+'. Produce the '+goal+' from snapshot.txt for the shift handoff. '+output;
        result.push({...base(track,topic,title,service),description,level:'Beginner',files:{'snapshot.txt':[entity+' '+metric,...rows.map(row=>row.join(' '))].join('\n')+'\n'},
          steps:[step('Inspect the snapshot','Open snapshot.txt. The first line is the header; column 1 is the '+entity+' name and column 2 is '+metric+' measured in '+unit+'. Use only the data rows after the header and do not edit the file.','cat snapshot.txt','Column names and units define what each number means; reading the wrong column produces a plausible but wrong answer.'),step('Produce the report',description,filter+' snapshot.txt > result.txt',why),step('Review the result','Read result.txt with cat and confirm it contains only the requested output. '+output+' Then choose Check lab.','cat result.txt','The handoff file must match the requested format exactly; the next shift will read it without rerunning your commands.')],
          solution:{name:'result.txt',format:'text',expected:String(expected)}});
      }
    }
  }
  return result;
}

// Staged configuration parser for single-section INI files.
function readSection(content, section) {
  let current = '';
  const values = {};
  for (const raw of content.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    if (line.startsWith('[') && line.endsWith(']')) { current = line.slice(1, -1); continue; }
    const separator = line.indexOf('=');
    if (current !== section || separator < 1) throw new Error('Unexpected configuration directive');
    values[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
  }
  return values;
}

const kindOf = value => Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;

function describeDiff(actual, expected, prefix = '') {
  if (kindOf(actual) !== kindOf(expected)) {
    return prefix
      ? `${prefix} has type ${kindOf(actual)} instead of ${kindOf(expected)}.`
      : `the file structure is ${kindOf(actual)} instead of ${kindOf(expected)}.`;
  }
  if (Array.isArray(expected)) {
    if (actual.length !== expected.length) {
      return `${prefix || 'list'} has ${actual.length} item${actual.length === 1 ? '' : 's'} (expected ${expected.length}).`;
    }
    for (let i = 0; i < expected.length; i++) {
      const nested = describeDiff(actual[i], expected[i], prefix ? `${prefix}[${i}]` : `[${i}]`);
      if (nested) return nested;
    }
    return null;
  }
  if (expected && typeof expected === 'object') {
    for (const key of Object.keys(expected)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (!(key in actual)) return `${path} is missing.`;
      const nested = describeDiff(actual[key], expected[key], path);
      if (nested) return nested;
    }
    for (const key of Object.keys(actual)) {
      if (!(key in expected)) return `remove unexpected key ${prefix ? `${prefix}.${key}` : key}.`;
    }
    return null;
  }
  if (!Object.is(actual, expected)) {
    return prefix ? `check the value of ${prefix}.` : 'the value does not match the exercise instructions.';
  }
  return null;
}

function pathValue(doc, path) {
  if (typeof doc === 'string' && path.length === 1 && path[0] === 'text') return doc;
  let value = doc;
  for (const key of path) {
    if (value === null || value === undefined) return undefined;
    value = value[key];
  }
  return value;
}

function rulePasses(doc, rule) {
  const value = pathValue(doc, rule.path);
  switch (rule.op) {
    case 'present': return value !== undefined;
    case 'absent': return value === undefined;
    case 'equals': return isDeepStrictEqual(value, rule.value);
    case 'notEquals': return !isDeepStrictEqual(value, rule.value);
    case 'oneOf': return rule.value.some(option => isDeepStrictEqual(value, option));
    case 'contains': return Array.isArray(value)
      ? value.some(item => isDeepStrictEqual(item, rule.value))
      : typeof value === 'string' && value.includes(rule.value);
    case 'notContains': return Array.isArray(value)
      ? !value.some(item => isDeepStrictEqual(item, rule.value))
      : typeof value !== 'string' || !value.includes(rule.value);
    case 'regex': return typeof value === 'string' && new RegExp(rule.value, 'm').test(value);
    case 'nonEmpty': return typeof value === 'string' ? value.trim().length > 0 : value !== undefined && value !== null;
    case 'gte': return typeof value === 'number' && value >= rule.value;
    case 'lte': return typeof value === 'number' && value <= rule.value;
    default: return false;
  }
}

function checkRules(name, doc, rules) {
  const failed = rules.find(rule => !rulePasses(doc, rule));
  if (failed) return { passed: false, message: `In ${name}, this condition is not met: ${failed.label}.` };
  return { passed: true, message: 'Fix verified. The reported problem is resolved and unrelated settings were preserved.' };
}

function textHint(name, actual, expected) {
  if (!actual) return `${name} is empty. Write the requested result before checking.`;
  if (expected.endsWith('%') && !actual.endsWith('%')) {
    return `In ${name}, include the percent sign (%) with two decimal places.`;
  }
  if (/^\d+$/.test(expected) && /[a-z]/i.test(actual)) {
    return `In ${name}, enter a single integer without units.`;
  }
  const expectedLines = expected.split('\n');
  const actualLines = actual.split('\n');
  if (expectedLines.length > 1 && actualLines.length !== expectedLines.length) {
    return `In ${name}, expected ${expectedLines.length} lines (found ${actualLines.length}). Check the requested format and ordering.`;
  }
  return `Review ${name} against the exercise instructions.`;
}

export async function checkExercise(solution, directory) {
  if (Array.isArray(solution)) {
    const results = [];
    for (const deliverable of solution) {
      results.push({ name: deliverable.name, ...(await checkExercise(deliverable, directory)) });
    }
    const passedCount = results.filter(r => r.passed).length;
    if (passedCount === results.length) {
      return { passed: true, message: 'Scenario complete. All handoff deliverables passed.' };
    }
    const firstFail = results.find(r => !r.passed);
    const prefix = passedCount > 0 ? `${passedCount} of ${results.length} deliverables passed. ` : '';
    return { passed: false, message: prefix + firstFail.message };
  }
  try {
    const content = await readFile(join(directory, solution.name), 'utf8');
    let value;
    switch (solution.format) {
      case 'text': value = content.replace(/\r\n/g, '\n').trim(); break;
      case 'bytes': value = content; break;
      case 'site-ini': value = readSection(content, 'site'); break;
      case 'service-ini': value = readSection(content, 'Service'); break;
      case 'proxy-ini': value = readSection(content, 'proxy'); break;
      case 'json': value = JSON.parse(content); break;
      case 'assertions': value = solution.doc === 'text' ? content : solution.doc === 'json' ? JSON.parse(content) : parse(content); break;
      case 'contains': value = content; break;
      default: value = parse(content);
    }
    if (solution.format === 'assertions') return checkRules(solution.name, value, solution.rules);
    if (solution.format === 'contains') {
      const text = value.toLowerCase();
      const missing = solution.terms.filter(term => !text.includes(term.toLowerCase()));
      if (missing.length) return { passed: false, message: `Your diagnosis is missing the idea of ${missing.join(', ')}. Explain it in your own words.` };
      return { passed: true, message: 'Diagnosis recorded. Your explanation names the cause and its consequence.' };
    }
    const expected = solution.format === 'text' ? String(solution.expected).trim() : solution.expected;
    const passed = isDeepStrictEqual(value, expected);
    if (passed) return { passed: true, message: 'Exercise complete. Your saved result matches the task.' };
    if (solution.format === 'text') return { passed: false, message: textHint(solution.name, value, expected) };
    if (solution.format === 'bytes') return { passed: false, message: `${solution.name} does not match the expected file bytes.` };
    const diff = describeDiff(value, solution.expected);
    return { passed: false, message: diff ? `In ${solution.name}, ${diff}` : `Review ${solution.name} against the exercise instructions.` };
  } catch (error) {
    return {
      passed: false,
      message: error.code === 'ENOENT'
        ? `Create ${solution.name} before checking.`
        : `Could not read ${solution.name}. Check its syntax and save again.`,
    };
  }
}
