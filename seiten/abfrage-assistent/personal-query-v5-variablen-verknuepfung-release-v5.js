'use strict';

globalThis.personalQuery = (() => {
  const labels = {
    eq: '= Gleich', ne: '≠ Ungleich', contains: 'enthält', lacks: 'enthält nicht',
    begins: 'beginnt mit', ends: 'endet mit', gt: '> Größer als', ge: '≥ Mindestens',
    lt: '< Kleiner als', le: '≤ Höchstens', after: '> Liegt nach', before: '< Liegt vor',
    empty: 'ist leer', filled: 'ist ausgefüllt', in: 'ist einer von', notIn: 'ist keiner von'
  };
  const blank = value => value == null || value === '' ||
    (Array.isArray(value) && value.every(blank));
  const search = value => String(value ?? '').normalize('NFC').trim().toLocaleLowerCase('de');
  const list = value => Array.isArray(value) ? value : [value];
  const count = {start: 0, output: 1, condition: 1, AND: 2, OR: 2, NOT: 1, XOR: 2};
  const multiGate = kind => ['AND', 'OR', 'XOR'].includes(kind);
  const maxInputs = 12;
  const listOps = new Set(['in', 'notIn']);
  const numberTypes = new Set(['number', 'percent', 'duration']);
  const dateTypes = new Set(['date', 'ctime', 'mtime']);
  const normalizeDate = value => String(value).match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? '';
  const noValue = new Set(['empty', 'filled']);
  const unitField = fields => [...fields.values()].find(field => search(field.name)==='einheit');

  function operators(type) {
    const common = ['eq', 'ne', 'in', 'notIn', 'empty', 'filled'];
    if (['checkbox', 'single-select', 'multiple-select'].includes(type)) return common;
    if (numberTypes.has(type)) return [...common, 'gt', 'ge', 'lt', 'le'];
    if (dateTypes.has(type)) return [...common, 'after', 'before'];
    return [...common, 'contains', 'lacks', 'begins', 'ends'];
  }
  function allowedInputCount(kind, length) {
    return Object.hasOwn(count,kind) && (multiGate(kind) ?
      length>=count[kind] && length<=maxInputs : length===count[kind]);
  }
  function listValue(value, type) {
    if (dateTypes.has(type)) return normalizeDate(value);
    return String(value ?? '').trim();
  }
  function comparisonValue(value, type) {
    if (blank(value)) return null;
    if (numberTypes.has(type)) {
      const number=Number(value);
      return Number.isFinite(number)?number:null;
    }
    if (dateTypes.has(type)) return normalizeDate(value)||null;
    return search(value)||null;
  }
  function predicate(node, field) {
    if (!field) throw Error('Bei einer Bedingung fehlt das Feld.');
    const {op, value} = node;
    if (!operators(field.type).includes(op)) throw Error('Wähle einen Vergleich für „'+field.name+'“.');
    const operands = (listOps.has(op) ? list(value) : [value]).map(item=>comparisonValue(item,field.type));
    if (!noValue.has(op) && (!operands.length || operands.includes(null))) {
      throw Error('Bei „'+field.name+'“ fehlt ein gültiger Vergleichswert.');
    }
    const compare = item => {
      const a=comparisonValue(item,field.type), b=operands[0];
      if (a===null) return false;
      if (listOps.has(op)) return operands.includes(a);
      switch(op) {
        case 'gt': case 'after': return a>b;
        case 'lt': case 'before': return a<b;
        case 'ge': return a>=b;
        case 'le': return a<=b;
        case 'contains': case 'lacks': return a.includes(b);
        case 'begins': return a.startsWith(b);
        case 'ends': return a.endsWith(b);
        default: return a===b;
      }
    };
    return row => {
      const current = row[field.key];
      if (op==='empty') return blank(current);
      if (op==='filled') return !blank(current);
      if (blank(current)) return false;
      const matches=list(current).some(compare);
      return ['ne','lacks','notIn'].includes(op)?!matches:matches;
    };
  }

  const rowKey='_id';
  const joinedKey=(relation,key)=>relation.legacy?'joined:'+key:'joined:'+encodeURIComponent(relation.table)+':'+key;
  function linkIds(value){
    return list(value).flatMap(item=>{
      if(typeof item==='string')return [item];
      if(!item||typeof item!=='object')return [];
      if(Array.isArray(item.rows))return linkIds(item.rows);
      return [item.row_id??item._id??item.id].filter(id=>typeof id==='string'&&id);
    });
  }
  function relationKeyReader(readRaw){
    const normalizeScalar=value=>typeof value==='number'||typeof value==='boolean'||typeof value==='string'?search(value):'';
    const idsOnly=(field,other)=>!field||field.type==='link'||!other||other.type==='link';
    return (record,field,other)=>{
      if(!field)return [record.id];
      const raw=readRaw(record.raw,field);
      if(field.type==='link')return linkIds(raw);
      if(idsOnly(field,other))return list(raw).filter(value=>typeof value==='string').map(value=>value.trim()).filter(Boolean);
      return list(record.values[field.key]??raw).map(value=>
        normalizeScalar(value?.name??value?.display_value??value?.label??value?.id??value)).filter(Boolean);
    };
  }
  function checkRelation(left,right,leftKey,rightKey,readRaw){
    const leftField=left.fields.get(leftKey), rightField=right.fields.get(rightKey);
    if((!leftField&&leftKey!==rowKey)||(!rightField&&rightKey!==rowKey))
      throw Error('Eine Verknüpfungsspalte fehlt.');
    const keys=relationKeyReader(readRaw), index=new Map();
    let rightFilled=0,leftFilled=0,matched=0,multiple=0;
    for(const row of right.records){
      const values=new Set(keys(row,rightField,leftField));
      if(values.size)rightFilled++;
      for(const value of values){
        if(!index.has(value))index.set(value,new Set());
        index.get(value).add(row.id);
      }
    }
    for(const row of left.records){
      const values=keys(row,leftField,rightField);
      if(values.length)leftFilled++;
      const hits=new Set(values.flatMap(value=>[...(index.get(value)??[])]));
      if(hits.size)matched++;
      if(hits.size>1)multiple++;
    }
    return {matched,multiple,leftFilled,rightFilled,leftTotal:left.records.length,rightTotal:right.records.length,
      idMismatch:!!leftField&&!!rightField&&(leftField.type==='link')!==(rightField.type==='link')};
  }

  function joinSnapshots(left,right,relation,readRaw,primaryTable){
    const leftTable=relation.leftTable??primaryTable;
    const leftField=left.fields.get(relation.leftKey), rightField=right.fields.get(relation.rightKey);
    if((!leftField&&relation.leftKey!==rowKey)||(!rightField&&relation.rightKey!==rowKey))
      throw Error('Eine Verknüpfungsspalte fehlt. Prüfe die Zuordnung unter „Tabellen verknüpfen“.');
    const keys=relationKeyReader(readRaw);
    const byKey=new Map();
    for(const row of right.records)for(const key of new Set(keys(row,rightField,leftField))){
      if(!byKey.has(key))byKey.set(key,[]);
      byKey.get(key).push(row);
    }
    const rightColumns=[...right.fields.values()];
    const fields=new Map([...left.fields].map(([key,field])=>[key,{...field,table:field.table??primaryTable}]));
    for(const field of rightColumns){
      const key=joinedKey(relation,field.key);
      fields.set(key,{...field,key,originalName:field.name,name:relation.table+' · '+field.name,
        table:relation.table,joined:true});
    }
    const records=[];
    for(const row of left.records){
      const matches=new Set();
      const values=relation.leftKey===rowKey&&leftTable!==primaryTable
        ?[row.joinedIds?.[leftTable]].filter(Boolean):keys(row,leftField,rightField);
      for(const key of values)for(const match of byKey.get(key)??[])matches.add(match);
      if(!matches.size&&relation.keepUnmatched)matches.add(null);
      for(const match of matches){
        const values={...row.values}, joinedRaw=Object.assign(Object.create(null),row.raw.joinedRaw);
        for(const field of rightColumns){
          const key=joinedKey(relation,field.key);
          values[key]=match?.values[field.key]??null;
          joinedRaw[key]=match?readRaw(match.raw,field):null;
        }
        records.push({...row,joinedIds:{...row.joinedIds,[relation.table]:match?.id??null},raw:{...row.raw,joinedRaw},values});
      }
    }
    return {fields,records,loadedAt:new Date(Math.min(+left.loadedAt,+right.loadedAt))};
  }

  function joinRelations(primary,byTable,relations,readRaw,table){
    return relations.reduce((result,relation)=>joinSnapshots(result,byTable.get(relation.table),relation,readRaw,table),primary);
  }
  function readRelations(start,primary){
    const definitions=start?.relations??(start?.relation?[{...start.relation,legacy:true}]:[]);
    if(!Array.isArray(definitions)||definitions.length>30)throw Error('Ungültige Tabellenverknüpfungen.');
    const available=new Set([primary]);
    let legacy=false;
    return definitions.map(relation=>{
      const leftTable=relation?.leftTable??primary;
      if(!relation||typeof relation.table!=='string'||!relation.table||available.has(relation.table)||
        !available.has(leftTable)||typeof relation.leftKey!=='string'||!relation.leftKey||
        typeof relation.rightKey!=='string'||!relation.rightKey||relation.legacy===true&&legacy)
        throw Error('Ungültige oder doppelte Tabellenverknüpfung.');
      available.add(relation.table);
      legacy ||= relation.legacy===true;
      return {table:relation.table,leftTable,leftKey:relation.leftKey,rightKey:relation.rightKey,
        keepUnmatched:relation.keepUnmatched===true,legacy:relation.legacy===true};
    });
  }

  function compile(nodes, fields, condition=predicate) {
    const visited = new Map(), visiting = new Set();
    function visit(id) {
      if (visiting.has(id)) throw Error('Die Abfrage enthält eine Schleife.');
      if (visited.has(id)) return;
      const node=nodes.get(id);
      if (!node || !allowedInputCount(node.kind,node.inputs.length)) throw Error('Verbinde alle Eingänge auf dem Weg zur Ausgabe.');
      visiting.add(id);
      for (const from of node.inputs) visit(from);
      const evaluateCondition=node.kind==='condition'?condition(node,fields.get(node.field)):null;
      visited.set(id,{node,kind:node.kind,inputs:node.inputs,negated:node.negated ?? [],evaluateCondition});
      visiting.delete(id);
    }
    visit('output');
    const unit=nodes.get('start')?.unit || '';
    const unitCondition=unit?predicate({op:'eq',value:unit},unitField(fields)):null;
    const evaluate = (row, raw) => {
      if (unitCondition && !unitCondition(row)) return false;
      const result=new Map();
      for (const [id,node] of visited) {
        const values=node.inputs.map((input,index)=>node.negated[index]? !result.get(input):result.get(input));
        const [first]=values;
        let match;
        switch(node.kind) {
          case 'start': match=true; break;
          case 'output': match=first; break;
          case 'condition': match=first && node.evaluateCondition(row,raw); break;
          case 'AND': match=values.every(Boolean); break;
          case 'OR': match=values.some(Boolean); break;
          case 'NOT': match=!first; break;
          case 'XOR': match=values.filter(Boolean).length%2===1; break;
        }
        result.set(id,match);
      }
      return result.get('output');
    };
    return {evaluate,visited,unit};
  }

  const identifier = name => '"'+String(name).replaceAll('"','""')+'"';
  const literal = value => "'"+String(value).replaceAll("'","''")+"'";
  const fieldIdentifier=field=>field.table?identifier(field.table)+'.'+identifier(field.originalName??field.name):identifier(field.name);
  function expression(node, field) {
    const name=fieldIdentifier(field), {op,value}=node;
    if (op==='empty') return 'IS_EMPTY('+name+')';
    if (op==='filled') return 'NOT IS_EMPTY('+name+')';
    const scalar = item => numberTypes.has(field.type)?String(Number(item)):
      field.type==='checkbox'?String(item).toUpperCase():literal(item);
    const comparison={eq:'=',ne:'<>',gt:'>',ge:'>=',lt:'<',le:'<=',after:'>',before:'<'};
    const textOps={contains:'CONTAINS',lacks:'CONTAINS',begins:'STARTS_WITH',ends:'ENDS_WITH'};
    let term;
    if (listOps.has(op)) {
      const items=list(value).map(scalar).join(', ');
      term=field.type==='multiple-select' || field.type==='link' ?
        (op==='notIn'?'NOT ':'')+'HAS_ANY_VALUE('+name+', '+items+')' :
        name+(op==='notIn'?' NOT IN ':' IN ')+'('+items+')';
    } else if (textOps[op]) {
      term=(op==='lacks'?'NOT ':'')+textOps[op]+'('+name+', '+scalar(value)+')';
    } else if (field.type==='multiple-select' || field.type==='link') {
      term=(op==='ne'?'NOT ':'')+'HAS_VALUE('+name+', '+scalar(value)+')';
    } else term=name+' '+comparison[op]+' '+scalar(value);
    return '(NOT IS_EMPTY('+name+') AND '+term+')';
  }

  function preview(plan, fields, source, columns, relation) {
    const parts=new Map();
    for (const [id,{node,kind,inputs,negated}] of plan.visited) {
      const edges=inputs.map((input,index)=>negated[index]?'(NOT '+parts.get(input)+')':parts.get(input));
      const [a]=edges;
      let term;
      switch(kind) {
        case 'start': term='TRUE'; break;
        case 'output': term=a; break;
        case 'condition': {
          const symbols={currentUser:':angemeldeter_benutzer',today:':heute',tomorrow:':morgen',yesterday:':gestern'};
          const test=node.variable
            ?fieldIdentifier(fields.get(node.field))+' '+(labels[node.op]?.split(' ')[0]??'=')+' '+symbols[node.variable]
            :expression(node,fields.get(node.field));
          term=a==='TRUE'?test:'('+a+' AND '+test+')';
          break;
        }
        case 'NOT': term='(NOT '+a+')'; break;
        case 'XOR': term=edges.reduce((left,right)=>'('+left+' <> '+right+')'); break;
        default: term='('+edges.join(' '+kind+' ')+')';
      }
      if (term.length>15000) throw Error('Die SQL-Vorschau ist für diesen Aufbau zu lang.');
      parts.set(id,term);
    }
    const selected=columns.map(fieldIdentifier).join(', ');
    const filters=[plan.unit && expression({op:'eq',value:plan.unit},unitField(fields)),parts.get('output')].filter(Boolean);
    const join=(Array.isArray(relation)?relation:relation?[relation]:[]).map(item=>
      '\n'+(item.keepUnmatched?'LEFT JOIN ':'INNER JOIN ')+identifier(item.table)+' ON '+
      identifier(item.leftTable??source)+'.'+identifier(item.leftName)+' = '+identifier(item.table)+'.'+identifier(item.rightName)
    ).join('');
    return 'SELECT '+selected+'\nFROM '+identifier(source)+join+'\nWHERE '+filters.join(' AND ')+';';
  }
  return {joinSnapshots,joinRelations,checkRelation,readRelations,joinedKey,linkIds,rowKey,labels,operators,noValue,listOps,listValue,multiGate,maxInputs,allowedInputCount,unitField,predicate,compile,preview,search};
})();
