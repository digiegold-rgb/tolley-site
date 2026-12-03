import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCsv,registryLine} from '../lib/foreclosure/files';
import {propstreamRows} from '../lib/foreclosure/imports';
import {contractDates} from '../lib/foreclosure/contract-parser';
import {parseReportPages,robotsAllowReport} from '../lib/foreclosure/southlaw';

test('CSV preserves quoted addresses, escaped quotes and multiline fields; malformed files fail',()=>{
 assert.deepEqual(parseCsv('a,b\r\n"one, two","say ""yes"""\r\n"line\nline",ok'),[['a','b'],['one, two','say "yes"'],['line\nline','ok']]);
 assert.throws(()=>parseCsv('a,"unterminated'),/Unclosed/);assert.throws(()=>parseCsv('"a"bad,b'),/Unexpected/);
});
test('PropStream imports only documented phone columns and keeps contact evidence separate',()=>{
 const [r]=propstreamRows('Property Address,City,State,Zip,Owner 1 First Name,Owner 1 Last Name,Phone 1,Phone 1 Type\n"123 Example St, Unit B",Independence,MO,64050,Test,Owner,8165550200,Mobile');
 assert.equal(r.address,'123 Example St, Unit B, Independence, MO 64050');assert.equal(r.owner,'Test Owner');assert.deepEqual(r.phones,['+18165550200']);
 assert.throws(()=>propstreamRows('Property Address,Phone,Phone\nA,8165550200,8165550201'),/Duplicate/);
});
test('Registry parser distinguishes full-list membership from change operations',()=>{
 assert.deepEqual(registryLine('816,5550200','full'),{phone:'+18165550200',listed:true});
 assert.deepEqual(registryLine('8165550200,2026-12-02 12:00:00,D','delta'),{phone:'+18165550200',listed:false});
 assert.throws(()=>registryLine('8165550200,2026-12-02 12:00:00,D','full'));
 assert.throws(()=>registryLine('Phone,Owner','full'));assert.throws(()=>registryLine('8165550200,now,REMOVE','delta'));
});
test('Contract dates are explicit, valid and unambiguous; relative dates remain unknown',()=>{
 const d=contractDates('Inspection deadline: December 18, 2030\nClosing date: 12/28/2030\nAppraisal deadline: 10 days after acceptance.\nContract date: 2030-02-30');
 assert.equal(d.inspection_deadline,'2030-12-18');assert.equal(d.closing_date,'2030-12-28');assert.equal(d.appraisal_deadline,null);assert.equal(d.contract_date,null);
 assert.equal(contractDates('Closing date: 2030-12-20\nClosing date: 2030-12-22').closing_date,null);
});
function report(continued='N/A'){
 const headers=['Property Address','Property City','Property Zip','Sale Date','Sale Time','Continued Date/Time','Opening Bid','Sale Location(City)','Civil Case No.','Firm File#'];
 const xs=[54,144,216,279,333,387,486,549,639,711];
 return [[{text:'Foreclosure Sales Report: Missouri',x:300,y:534},...headers.map((text,i)=>({text,x:xs[i],y:461})),{text:'Jackson',x:27,y:439},...['123 Example St','Independence','64050','12/3/2030','1:00PM',continued,'$100.00','Independence','','123456'].map((text,i)=>({text,x:xs[i],y:425})),{text:'Information Reported as of: 12/2/2030 10:00PM',x:20,y:20}]];
}
test('Sale report uses continued date, preserves bid semantics and rejects column drift',()=>{
 const parsed=parseReportPages(report('12/10/2030 2:00 PM'));assert.equal(parsed.rows[0].saleDate,'2030-12-10');assert.equal(parsed.rows[0].originalDate,'2030-12-03');assert.equal(parsed.rows[0].saleTime,'2:00PM');assert.equal(parsed.rows[0].openingBid,'$100.00');
 const bad=report();bad[0]=bad[0].filter(x=>x.text!=='Firm File#');assert.throws(()=>parseReportPages(bad),/columns changed/);
 assert.throws(()=>parseReportPages(report('Unknown')),/continued/);
});
test('Collector respects robot groups, wildcards, specificity and explicit exceptions',()=>{
 assert(robotsAllowReport('User-agent: *\nDisallow:\nUser-agent: badbot\nDisallow: /'));
 assert(!robotsAllowReport('User-agent: *\nDisallow: /*.pdf$'));
 assert(robotsAllowReport('User-agent: *\nDisallow: /app/\nAllow: /app/uploads/report/'));
 assert(!robotsAllowReport('User-agent: TolleyForeclosureMonitor\nUser-agent: other\nDisallow: /\nUser-agent: *\nAllow: /'));
 assert(!robotsAllowReport('<html>invalid response</html>'));
});
