/* Uses upstream rrule 2.8.1 (BSD-3-Clause), served locally by Alicerce. */
(function(root){
  'use strict';
  const R=root.rrule&&root.rrule.RRule;
  if(!R)return;
  function iso(v){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(v)))return null;
    const d=new Date(v+'T00:00:00Z');
    return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v?d:null;
  }
  function options(start,repeat){
    const d=iso(start);if(!d)return null;
    const freq={diaria:R.DAILY,semanal:R.WEEKLY,mensal:R.MONTHLY,anual:R.YEARLY}[repeat];
    if(freq===undefined)return null;
    const o={freq,dtstart:d};
    // Financial dates clamp to the final day of a short month instead of skipping it.
    if(repeat==='mensal'||repeat==='anual'){
      o.bymonthday=[d.getUTCDate(),-1];o.bysetpos=1;
      if(repeat==='anual')o.bymonth=d.getUTCMonth()+1;
    }
    return o;
  }
  function dates(start,repeat,count){
    if(!iso(start)||!Number.isInteger(count)||count<1||count>120)return [];
    if(repeat==='nenhuma')return [start];
    const o=options(start,repeat);if(!o)return [];
    return new R({...o,count}).all().map(d=>d.toISOString().slice(0,10));
  }
  function occurs(start,repeat,target){
    const d=iso(target);if(!iso(start)||!d||target<start)return false;
    if(repeat==='nenhuma')return target===start;
    const o=options(start,repeat);if(!o)return false;
    return new R(o).between(d,d,true).length===1;
  }
  root.AlicerceRecurrence=Object.freeze({library:'rrule@2.8.1',dates,occurs});
})(typeof window!=='undefined'?window:globalThis);
