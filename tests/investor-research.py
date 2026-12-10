import sys,unittest,tempfile
from pathlib import Path
from datetime import datetime,timezone
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'ops/housing/investor'))
from research import underwriting,rent_evidence,make_report,allowed,select_diverse
from sources import number,acs_context,read_acs
class InvestmentTests(unittest.TestCase):
 def test_math(self):
  a={'downPaymentPct':100,'vacancyPct':0,'managementPct':0,'maintenancePct':0,'capexPct':0,'insuranceAnnual':1200,'closingCostPct':0}
  c=underwriting(200000,2000,2400,0,a)
  self.assertEqual(c['noiAnnual'],20400);self.assertEqual(c['capRatePct'],10.2);self.assertEqual(c['cashFlowMonthly'],1700);self.assertEqual(c['breakEvenMonthlyRent'],300)
  debt=underwriting(200000,None,2400,0,{'interestRatePct':0,'downPaymentPct':25,'loanYears':30})
  self.assertAlmostEqual(debt['monthlyDebtService'],416.67,2);self.assertIsNone(debt['capRatePct'])
 def test_acs(self):
  self.assertIsNone(number('-666666666'));self.assertIsNone(number('nan'))
  x=acs_context({'B25003':{'E001':1000,'E003':400,'M001':20},'B25004':{'E002':20,'M002':15,'E003':5}},{'E001':900,'M001':20})
  self.assertAlmostEqual(x['rentalVacancyPct'],20/425*100);self.assertEqual(x['vacancyReliability'],'imprecise');self.assertTrue(x['householdChangeExceedsMoe'])
 def test_comps_and_stale(self):
  p={'BedroomsTotal':3,'PostalCode':'64131','LivingArea':1200}
  comp={'BedroomsTotal':3,'PostalCode':'64131','LivingArea':1400,'ListPrice':1500,'Furnished':'Unfurnished','LeaseAmountFrequency':'Monthly','HMS_LeaseOptions':'1 To 3 Year Lease','ListingId':'HMS1','ModificationTimestamp':'2026-12-10T12:00:00Z'}
  self.assertIsNone(rent_evidence(p,[comp])['median'])
  self.assertEqual(rent_evidence(p,[{**comp,'ListingId':str(i)} for i in range(3)])['median'],1500)
  self.assertEqual(rent_evidence(p,[{**comp,'BedroomsTotal':4}])['compCount'],0)
  self.assertFalse(allowed({'MlgCanView':True,'MlgCanUse':['IDX']}))
  report=make_report({'leadId':'fixture','briefId':'brief','researchMandate':{'criteriaHash':'a'*64}},[],{'state':'complete','finishedAt':'2020-01-01T00:00:00Z'},{})
  self.assertEqual(report['status'],'stale');self.assertEqual(report['candidates'],[])
 def test_reassessment_and_state_comparison(self):
  at=datetime.now(timezone.utc).isoformat().replace('+00:00','Z')
  p={'ListingId':'HMSFIX','ModificationTimestamp':at,'MlgCanView':True,'MlgCanUse':['IDX'],'InternetEntireListingDisplayYN':True,'InternetAddressDisplayYN':True,'StateOrProvince':'KS','CountyOrParish':'Johnson','PostalCode':'66061','City':'Olathe','PropertyType':'Residential','PropertySubType':'Single Family Residence','StandardStatus':'Active','ListPrice':400000,'StreetNumber':'1','StreetName':'Fixture','ListOfficeName':'Fixture','YearBuilt':datetime.now().year,'TaxAnnualAmount':500}
  r=make_report({'leadId':'fixture','briefId':'brief','researchMandate':{'criteriaHash':'a'*64}},[p],{'state':'complete','finishedAt':at},{})
  c=r['candidates'][0];self.assertIsNone(c['annualTax']);self.assertEqual(c['underwriting']['annualTaxUsed'],6000);self.assertTrue(any('reassessment' in s for s in c['selectionReasons']))
  rows=[{'mlsId':str(i),'price':200000+i,'zip':str(66000+i),'state':'KS' if i<8 else 'MO','priceBand':'lower','rentEvidence':{'qualifiedCount':0},'underwriting':{'cashFlowMonthly':None}} for i in range(12)]
  selected=select_diverse(rows);self.assertEqual(len(selected),6);self.assertLessEqual(sum(c['state']=='KS' for c in selected),4)
if __name__=='__main__':unittest.main()
