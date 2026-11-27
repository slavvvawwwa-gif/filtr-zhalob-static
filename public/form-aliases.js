/* V2-only exact wording from the questionnaire. Add recognition, never clinical criteria.
   The original KB is retained for the frozen v1 comparator. Source text is never rewritten. */
(function(root){
  var rows=[
    {id:'limp-past-noun',conceptId:'bone_limb',phrase:'Хромота была раньше'},
    {id:'form-limp',conceptId:'bone_limb',phrase:'Отмечаю у себя хромоту'},
    {id:'form-nasal-crusts',conceptId:'ozena',phrase:'Отмечаю у себя регулярное появление корок в полости носа'},
    {id:'form-weight-loss',conceptId:'weightloss',phrase:'Худел без видимых причин'}
  ], originals=[],adapted=[];
  function escape(t){return t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/ /g,'\\s+');}
  function apply(KB){
    var found=originals.indexOf(KB);if(found>=0)return adapted[found];
    var result={};Object.keys(KB).forEach(function(k){if(k.charAt(0)!=='_')result[k]=KB[k];});
    result.SPECS=KB.SPECS.map(function(spec){
      var aliases=rows.filter(function(r){return r.conceptId===spec.id;});if(!aliases.length)return spec;
      var copy={};Object.keys(spec).forEach(function(k){copy[k]=spec[k];});
      copy.re=new RegExp('(?:'+spec.re.source+')|'+aliases.map(function(r){return '(^|[^а-яёa-z0-9])(?:'+escape(r.phrase)+')(?=$|[^а-яёa-z0-9])';}).join('|'),spec.re.flags);
      return copy;
    });
    originals.push(KB);adapted.push(result);return result;
  }
  function evidence(record){return rows.filter(function(r){return r.conceptId===record.conceptId&&new RegExp(escape(r.phrase),'i').test(record.original);}).map(function(r){return {id:r.id,phrase:r.phrase,conceptId:r.conceptId};});}
  var api={apply:apply,rows:rows,evidence:evidence};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.FormAliases=api;
})(typeof window!=='undefined'?window:globalThis);
