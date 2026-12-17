'use strict';
window.basisDashboardDate=function(value){
 if(typeof value!=='string')return value;
 const m=/^(\d{4})-(\d{2})-(\d{2})(?:[ T]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?)?$/.exec(value.trim());
 if(!m)return value;
 const [,y,mo,d,h,min,sec]=m,iso=y+'-'+mo+'-'+d;
 const day=new Date(iso+'T00:00:00Z');
 if(!Number.isFinite(+day)||day.toISOString().slice(0,10)!==iso)return value;
 const seconds=sec&&sec!=='00'?':'+sec:'';
 return d+'.'+mo+'.'+y+(h&&(h!=='00'||min!=='00'||seconds)?' '+h+':'+min+seconds:'');
};
