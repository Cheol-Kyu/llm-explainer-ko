const c='!"#$%&()*+,-./:;<=>?@[\\]^_`{|}~	\n';function f(o,r=c,s=!0,n=" "){let t=s?o.toLowerCase():o;for(const e of r)t=t.split(e).join(n);return t.split(n).filter(e=>e.length>0)}export{f as t};
