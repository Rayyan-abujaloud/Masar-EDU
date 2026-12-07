'use strict';
(function(g){
 const KEY='masar-analytics-events-v1';
 function read(){const raw=localStorage.getItem(KEY);if(!raw)return [];const v=JSON.parse(raw);if(!Array.isArray(v))throw Error('Invalid activity store');return v;}
 function record(id,source,earned,max,at=Date.now(),extra={}){try{if(!Number.isFinite(earned)||!Number.isFinite(max)||max<=0||earned<0||earned>max||!Number.isFinite(at))return false;const rows=read();rows.push({id,source,earned,max,at,assisted:extra.assisted===true?true:extra.assisted===false?false:null});localStorage.setItem(KEY,JSON.stringify(rows));return true;}catch{g.dispatchEvent(new Event('masar-analytics-storage-error'));return false;}}
 g.MasarAnalyticsEvents={record};
})(window);
