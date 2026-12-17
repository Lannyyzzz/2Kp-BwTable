
const trainingFilterFields=[
  {field:'Status',key:'0000',prefix:'ausbildung-status-',group:'Planungsstatus',options:[
    ['234042','Planung abgeschlossen','abgeschlossen'],['977762','in Planung','in-planung'],
    ['623164','Neu','neu'],['686155','Durchgeführt','durchgefuehrt'],['565328','Storniert','storniert'],['383090','Extern','extern']
  ]},
  {field:'buchbar',key:'8Hmy',prefix:'ausbildung-buchbarkeit-',group:'Buchbarkeit',options:[
    ['406365','Buchbar',''],['70688','Nicht mehr buchbar',''],['257609','Nicht öffentlich','']
  ]}
];
const trainingFilterNormalize=value=>String(value??'').trim().toLocaleLowerCase('de');
const oldTrainingCodes=new Map([
  ...trainingFilterFields[0].options.map(([id,,suffix])=>['ausbildung-status-'+suffix,'ausbildung-status-id:'+id]),
  ...['ausbildung-buchbar','ausbildung-nicht-mehr-buchbar','ausbildung-nicht-oeffentlich'].map((code,index)=>
    [code,'ausbildung-buchbarkeit-id:'+trainingFilterFields[1].options[index][0]])
]);
const canonicalTrainingCode=code=>oldTrainingCodes.get(code) ?? code;
function trainingFilterOptions(def,column){
  const values=column?.data?.options ?? column?.options;
  return Array.isArray(values)
    ? values.filter(option=>def.field!=='Status' || trainingFilterNormalize(option.name)!=='planen')
    : def.options.map(([id,name])=>({id,name}));
}
function trainingFilterChoice(def,column,value){
  const candidate=value?.id ?? value?.name ?? value;
  const options=trainingFilterOptions(def,column);
  return options.find(option=>String(option.id)===String(candidate))
    ?? options.find(option=>trainingFilterNormalize(option.name)===trainingFilterNormalize(candidate));
}
