import type {InvestorReport} from './investor-research';
export function investorCosts(price:number,rent:number|null,tax:number|null,hoa:number|null,a:InvestorReport['assumptions']){
 const annualTax=tax??price*a.taxRatePct/100,annualHoa=hoa??0;
 const principal=price*(1-a.downPaymentPct/100),r=a.interestRatePct/1200,n=a.loanYears*12;
 const debt=r===0?principal/n:principal*r/(1-(1+r)**-n);
 const operating=(1-a.vacancyPct/100)*(1-a.managementPct/100)-a.maintenancePct/100;
 const net=operating-a.capexPct/100,fixed=annualTax+a.insuranceAnnual+annualHoa;
 const cash=price*(a.downPaymentPct+a.closingCostPct)/100+a.initialRepairs;
 const noi=rent===null?null:12*rent*operating-fixed,flow=rent===null?null:rent*net-fixed/12-debt;
 return {breakEvenMonthlyRent:net>0?(fixed/12+debt)/net:null,noiAnnual:noi,capRatePct:noi===null?null:noi/price*100,cashFlowMonthly:flow,cashOnCashPct:flow===null||!cash?null:flow*12/cash*100,cashRequiredBeforeUnpricedRepairs:cash,monthlyDebtService:debt};
}
