/* Marker vocabulary; routing is independent of diagnostic confirmation.
 * Sources and scope: audit/v2-annotation-review/autoantibodies-catalog-2026-11-07.md. */
(function(root){
var groups=[
 ['rheum','ana','ANA / АНФ / антинуклеарные антитела','ana|анф|ана|антинуклеарн[а-яё]*|антиядерн[а-яё]*'],
 ['rheum','dna','Антитела к ДНК','(?:anti[- ]?)?dsdna|антител[а-яё]*\\s+к\\s+(?:двуспиральн[а-яё]*|нативн[а-яё]*)\\s+днк'],
 ['rheum','chromatin','Антитела к хроматину / нуклеосомам','антител[а-яё]*\\s+к\\s+(?:хроматин[а-яё]*|нуклеосом[а-яё]*|рибосомальн[а-яё]*\\s+белк[а-яё]*\\s*p)|anti[- ]?(?:chromatin|nucleosome|ribosomal[- ]?p)'],
 ['rheum','sm','Anti-Sm','anti[- ]?sm|антител[а-яё]*\\s+к\\s+смит[а-яё]*'],
 ['rheum','rnp','Anti-RNP','(?:anti[- ]?)?(?:u1[- ]?)?rnp|sm/rnp'],
 ['rheum','ro','SSA / Ro52 / Ro60','(?:anti[- ]?)?(?:ss[- ]?a|ro[- ]?(?:52|60))'],
 ['rheum','la','SSB / La','(?:anti[- ]?)ss[- ]?b|anti[- ]?la'],
 ['rheum','rf','Ревматоидный фактор','ревматоидн[а-яё]*\\s+фактор|рф|rf'],
 ['rheum','ccp','АЦЦП / anti-CCP','аццп|anti[- ]?ccp|acpa'],
 ['rheum','mcv','Anti-MCV / АМЦВ','амцв|anti[- ]?mcv|anti[- ]?carp'],
 ['rheum','scl','Scl-70 / топоизомераза I','(?:anti[- ]?)?scl[- ]?70|антител[а-яё]*\\s+к\\s+топоизомераз[а-яё]*\\s*(?:i|1)'],
 ['rheum','centromere','Антицентромерные антитела','антицентромерн[а-яё]*|антител[а-яё]*\\s+к\\s+центромер[а-яё]*|cenp[- ]?[ab]'],
 ['rheum','rnap','РНК-полимераза III','(?:anti[- ]?)?rna[- ]?polymerase\\s*(?:iii|3)|антител[а-яё]*\\s+к\\s+рнк[- ]?полимераз[а-яё]*\\s*(?:iii|3)'],
 ['rheum','fibrillarin','Фибрилларин / U3-RNP','(?:anti[- ]?)?fibrillarin|антифибрилларин[а-яё]*|(?:anti[- ]?)?u3[- ]?rnp'],
 ['rheum','thto','Anti-Th/To','(?:anti[- ]?)?th/to'],
 ['rheum','pmscl','PM/Scl','(?:anti[- ]?)?pm/scl(?:[- ]?(?:75|100))?'],
 ['rheum','myositis','Миозитные антитела','anti[- ]?(?:jo[- ]?1|pl[- ]?(?:7|12)|ej|oj|mi[- ]?2|mda[- ]?5|tif[- ]?1(?:gamma|γ)?|nxp[- ]?2|sae|srp|hmgcr|ku|cn1a|nt5c1a|ks|zo|ha)|jo[- ]?1'],
 ['rheum','anca','ANCA / PR3 / MPO','(?:pr3|mpo)(?:[- ]?anca)?|(?:c|p|ц|п)[- ]?(?:anca|анца)|анца|anca|антител[а-яё]*\\s+к\\s+(?:протеиназ[а-яё]*[- ]?3|миелопероксидаз[а-яё]*)'],
 ['rheum','cardiolipin','Антитела к кардиолипину','антител[а-яё]*\\s+к\\s+кардиолипин[а-яё]*|anti[- ]?cardiolipin|acl'],
 ['rheum','b2gpi','Антитела к β2-гликопротеину I','антител[а-яё]*\\s+к\\s+(?:бета|β|beta)[- ]?2[- ]?гликопротеин[а-яё]*\\s*(?:i|1)?|anti[- ]?(?:β2|beta[- ]?2|b2)gpi'],
 ['rheum','phospholipid','Другие антифосфолипидные антитела','(?:anti[- ]?)?aps/pt|(?:anti[- ]?)?aps[- ]?pt|антител[а-яё]*\\s+к\\s+(?:фосфатидилсерин[а-яё]*|протромбин[а-яё]*)'],
 ['rheum','panel','Ревмопробы / аутоиммунная панель','ревмопроб[а-яё]*|аутоиммунн[а-яё]*\\s+панел[а-яё]*'],
 ['rheum','inflammation','СРБ / СОЭ / АСЛ-О / HLA-B27','срб|crp|соэ|esr|асл[- ]?о|aso|hla[- ]?b27'],
 ['endo','thyroid','Антитела щитовидной железы','(?:анти|ат|anti)[- ]?(?:тпо|tpo|тг|tg)|tpoab|tgab|trab|tsi|антител[а-яё]*\\s+к\\s+(?:тиреопероксидаз[а-яё]*|тиреоглобулин[а-яё]*|рецептор[а-яё]*\\s+ттг)'],
 ['endo','diabetes','Аутоантитела диабета','(?:anti[- ]?)?gad[- ]?65|(?:anti[- ]?)?ia[- ]?2|(?:anti[- ]?)?znt[- ]?8|iaa|ica|антител[а-яё]*\\s+к\\s+(?:инсулин[а-яё]*|островков[а-яё]*\\s+клетк[а-яё]*)'],
 ['gastro','celiac','Антитела целиакии','антител[а-яё]*\\s+к\\s+(?:тканев[а-яё]*\\s+трансглутаминаз[а-яё]*|эндомизи[а-яё]*|дезамидированн[а-яё]*\\s+пептид[а-яё]*\\s+глиадин[а-яё]*)|(?:anti[- ]?)?(?:ttg|ema|dgp)'],
 ['gastro','liver','Печёночные аутоантитела','ama(?:[- ]?m2)?|sma|asma|(?:anti[- ]?)?(?:lkm[- ]?1|lc[- ]?1|sla(?:/lp)?|f[- ]?actin|gp210|sp100)|антимитохондриальн[а-яё]*|антител[а-яё]*\\s+к\\s+гладк[а-яё]*\\s+мышц[а-яё]*']
];
var api=groups.map(function(g){return {id:'ag_marker_'+g[1],home:g[0],label:g[2]+' (результат анализа)',sig:'unexpl',marker:true,re:new RegExp('(^|[^а-яёa-z0-9])(?:'+g[3]+')(?=$|[^а-яёa-z0-9])','i')};});
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AgreedMarkers=api;
})(typeof window!=='undefined'?window:globalThis);
