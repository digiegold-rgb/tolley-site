// Input is a locally retained public report and independently reviewed expected
// rows. Keep source documents and property records outside the repository.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {readSouthlawPdf} from '../lib/foreclosure/southlaw';
async function main(){
 const pdf=readFileSync(process.env.REPORT_PDF!);
 const expected=JSON.parse(readFileSync(process.env.REPORT_EXPECTED!,'utf8')) as {reportDate:string;rows:Record<string,unknown>[]};
 const actual=await readSouthlawPdf(new Uint8Array(pdf));
 assert.equal(actual.reportDate,expected.reportDate);assert.equal(actual.rows.length,expected.rows.length);
 let fields=0;
 for(const row of expected.rows){const found=actual.rows.find(r=>r.file===row.file&&r.address===row.address);assert(found,'reviewed identity present');for(const [field,value] of Object.entries(row)){assert.deepEqual(found[field as keyof typeof found],value,`${row.file}:${field}`);fields++;}}
 console.log(JSON.stringify({ok:true,rows:actual.rows.length,fields,reportDate:actual.reportDate,pdfSha256:createHash('sha256').update(pdf).digest('hex'),scope:'sale report, not full statutory notice'}));
}
main().catch(e=>{console.error(e);process.exitCode=1});
