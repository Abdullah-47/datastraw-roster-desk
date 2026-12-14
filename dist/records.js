(function () {
  'use strict';
  const app=window.RosterApp;
  const {data,ui,engine,esc,get,worker,brand,process,streamName,slotLabel,attr,btn,options,frame,titleDate,openModal,finishEdit,render}=app;
  const db=data.db;
  const {SLOTS,WEEK,CALENDARS}=engine;
  const mapCollection={
    'People':'people','Brands':'brands','Processes':'processes','Pods':'pods',
    'Coverage rules':'streams','Allocations':'allocations','Time off':'timeOff','Holidays':'holidays'
  };

  const requirement=row=>Object.entries(row.byDay||{}).sort().map(([idx,min])=>WEEK[Number(idx)]+' '+min).join(', ');
  const recordTypes={
    people:{
      label:'team member', cols:['Name','Pod','Weekly offs','Available shifts','Daily limit','Preferences'],
      row:item=>[item.name,get('pods',item.pod)?.name,item.off.map(d=>WEEK[d]).join(', '),item.slots.join(', '),
        item.maxSlots+' shifts',[
          item.preferredOff.length?'Off '+item.preferredOff.map(d=>WEEK[d]).join(', '):'',
          item.preferredSlots.length?'Shifts '+item.preferredSlots.join(', '):''
        ].filter(Boolean).join(' · ')]
    },
    brands:{label:'brand',cols:['Brand','Pod','Default operating calendar','Processes'],
      row:item=>[item.name,get('pods',item.pod)?.name,CALENDARS[item.calendar],db.streams.filter(s=>s.brand===item.id).length]},
    processes:{label:'process',cols:['Process','Brand processes'],row:item=>[item.name,db.streams.filter(s=>s.process===item.id).length]},
    pods:{label:'pod',cols:['Pod','Pod lead','Team members','Brands'],
      row:item=>[item.name,item.lead,db.people.filter(p=>p.pod===item.id).length,db.brands.filter(b=>b.pod===item.id).length]},
    streams:{label:'coverage rule',cols:['Brand','Process','Shift (IST)','Operating calendar','Minimum','Day overrides'],
      row:item=>[brand(item.brand),process(item.process),slotLabel(item.slot),item.calendar?CALENDARS[item.calendar]:'Brand default',
        item.minimum,requirement(item)]},
    allocations:{label:'allocation',cols:['Brand process','Team member','Role'],
      row:item=>[streamName(item.stream),worker(item.employee),item.role]},
    timeOff:{label:'time off',cols:['Employee','Date','Type','Scope','Note'],
      row:item=>[worker(item.employee),titleDate(item.date),item.kind,item.slot?slotLabel(item.slot):'Full day',item.note]},
    holidays:{label:'holiday',cols:['Holiday','Date'],row:item=>[item.name,titleDate(item.date)]}
  };

  function idFor(type,item) {
    if(type==='allocations')return item.stream+'/'+item.employee;
    if(type==='holidays')return item.date;
    return item.id;
  }

  function page(pageName) {
    const availability=pageName==='availability';
    const tabs=availability?['Time off','Holidays']:['People','Brands','Processes','Pods','Coverage rules','Allocations'];
    if(!tabs.includes(ui.tab)) ui.tab=tabs[0];
    const type=mapCollection[ui.tab];
    const def=recordTypes[type];
    const query=ui.query.trim().toLowerCase();
    const records=db[type].filter(item=>def.row(item).join(' ').toLowerCase().includes(query));
    const bar='<div class="tabbar">'+tabs.map(tab=>btn(tab,'records-tab',tab===ui.tab?'active':'',attr('value',tab))).join('')+'</div>';
    const search='<form class="toolbar-side" id="record-search"><label class="sr-only" for="search-query">Search records</label><input type="search" id="search-query" name="query" value="'+esc(ui.query)+'" placeholder="Search records"><button class="btn" type="submit">Search</button></form>';
    const rows=records.map(item=>'<tr>'+def.row(item).map(value=>'<td>'+esc(value??'—')+'</td>').join('')+
      '<td><div class="row-actions">'+btn('Edit','edit-record','quiet-btn',attr('type',type)+attr('id',idFor(type,item)))+'</div></td></tr>').join('');
    return frame(availability?'Availability':'Directory',availability?
      'Manage approved leave, comp-offs, unavailability and holidays. Weekly offs are configured per employee.':
      'Manage the team, client operating rules and the people eligible to cover each process.',
      btn('Add '+def.label,'add-record','primary',attr('type',type)),
      '<section class="panel"><div class="toolbar">'+bar+search+'</div>'+
      (rows?'<div class="table-shell"><table class="regular-table"><thead><tr>'+def.cols.map(col=>'<th>'+esc(col)+'</th>').join('')+
        '<th><span class="sr-only">Edit</span></th></tr></thead><tbody>'+rows+'</tbody></table></div>':
        '<div class="empty"><h3>No matching records</h3><p>Add a record or change the search.</p></div>')+
      '<div class="grid-summary">'+records.length+' of '+db[type].length+' records</div></section>');
  }

  function label(text,inner,hint='',full=false) {
    return '<label class="field '+(full?'full':'')+'"><span>'+esc(text)+'</span>'+inner+(hint?'<small>'+esc(hint)+'</small>':'')+'</label>';
  }
  function input(title,name,value='',kind='text',extras='',hint='') {
    return label(title,'<input name="'+name+'" type="'+kind+'" value="'+esc(value)+'" '+extras+'>',hint);
  }
  function select(title,name,choices,value,hint='') {
    return label(title,'<select name="'+name+'" required>'+options(choices,value)+'</select>',hint);
  }
  const entities=type=>db[type].map(item=>[item.id,item.name]);
  const shiftOptions=SLOTS.map(s=>[s.id,s.name+' · '+s.hours]);
  function checks(title,name,choices,values=[]) {
    return '<fieldset class="full"><legend>'+esc(title)+'</legend><div class="checks">'+choices.map(([value,text])=>
      '<label><input type="checkbox" name="'+name+'" value="'+esc(value)+'"'+(values.map(String).includes(String(value))?' checked':'')+
      '>'+esc(text)+'</label>').join('')+'</div></fieldset>';
  }

  function buildForm(type, item) {
    const days=WEEK.map((name,idx)=>[idx,name]);
    const calendar=Object.entries(CALENDARS);
    switch(type) {
      case 'people':
        return input('Full name','name',item.name,'text','required maxlength="70"')+select('Pod','pod',entities('pods'),item.pod)+
          input('Maximum shifts per day','maxSlots',item.maxSlots??2,'number','required min="1" max="3"')+
          checks('Available shift blocks','slots',SLOTS.map(s=>[s.id,s.name]),item.slots||SLOTS.map(s=>s.id))+
          checks('Mandatory weekly offs','off',days,item.off)+checks('Preferred days off','preferredOff',days,item.preferredOff)+
          checks('Preferred shift blocks','preferredSlots',SLOTS.map(s=>[s.id,s.name]),item.preferredSlots);
      case 'brands':
        return input('Brand name','name',item.name,'text','required maxlength="70"')+select('Pod','pod',entities('pods'),item.pod)+
          select('Operating calendar','calendar',calendar,item.calendar);
      case 'processes':
        return input('Process name','name',item.name,'text','required maxlength="70"');
      case 'pods':
        return input('Pod name','name',item.name,'text','required maxlength="70"')+input('Pod lead','lead',item.lead,'text','required maxlength="70"');
      case 'streams':
        return select('Brand','brand',entities('brands'),item.brand)+select('Process','process',entities('processes'),item.process)+
          select('Coverage shift','slot',shiftOptions,item.slot)+
          select('Calendar override','calendar',[['inherit','Use brand default'],...calendar],item.calendar||'inherit')+
          input('Default minimum staff','minimum',item.minimum??1,'number','required min="1" max="30"')+
          input('Day-specific minimums','byDay',requirement(item),'text','maxlength="90"','Format: Sat 2, Mon 1. Zero closes an otherwise open day.');
      case 'allocations':
        return select('Brand process','stream',db.streams.map(s=>[s.id,streamName(s.id)]),item.stream)+
          select('Employee','employee',entities('people'),item.employee)+select('Role','role',[['Primary','Primary'],['Backup','Backup']],item.role);
      case 'timeOff':
        return select('Employee','employee',entities('people'),item.employee)+
          input('Date','date',item.date||data.month+'-01','date','required min="2000-01-01" max="2099-12-31"')+
          select('Kind','kind',[['Leave','Approved leave'],['Comp-off','Approved comp-off'],['Unavailable','Unavailable']],item.kind)+
          select('Shift','slot',[['all','Full day'],...shiftOptions],item.slot||'all')+input('Note','note',item.note,'text','maxlength="100"');
      case 'holidays':
        return input('Holiday name','name',item.name,'text','required maxlength="70"')+
          input('Date','date',item.date||data.month+'-01','date','required min="2000-01-01" max="2099-12-31"');
    }
  }

  function newId(type) {
    const prefix={people:'E',brands:'B',pods:'P',processes:'PROC',streams:'RULE',timeOff:'OFF'}[type];
    return prefix+'-'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)).slice(0,8);
  }

  function weekdays(input) {
    const byDay={};
    String(input||'').split(',').map(s=>s.trim()).filter(Boolean).forEach(entry=>{
      const match=entry.match(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s+(\d{1,2})$/i);
      if(!match||Number(match[2])>30)throw Error('Use day and staff count, for example Sat 2, Mon 1.');
      const index=WEEK.findIndex(day=>day.toLowerCase()===match[1].toLowerCase());
      if(Object.hasOwn(byDay,index))throw Error('Set only one minimum per weekday.');
      byDay[index]=Number(match[2]);
    });
    return byDay;
  }

  function requiredText(fd,name) {
    const value=String(fd.get(name)||'').trim();
    if(!value)throw Error('Enter a value for '+name+'.');
    return value;
  }

  function makeRecord(type,fd,id) {
    const val=name=>String(fd.get(name)||'').trim();
    const has=(collection,field)=>{
      const value=val(field);
      if(!get(collection,value))throw Error('Choose a valid '+field+'.');
      return value;
    };
    const date=()=>{const value=val('date');if(!/^20\d{2}-\d{2}-\d{2}$/.test(value))throw Error('Choose a valid date.');return value;};
    const fields=()=>({id:id||newId(type),name:requiredText(fd,'name')});
    switch(type){
      case 'people': {
        const slots=fd.getAll('slots');
        if(!slots.length)throw Error('Choose at least one available shift.');
        const maxSlots=Number(val('maxSlots'));
        if(!Number.isInteger(maxSlots)||maxSlots<1||maxSlots>3)throw Error('Daily shift limit must be between 1 and 3.');
        const preferredSlots=fd.getAll('preferredSlots');
        if(preferredSlots.some(slot=>!slots.includes(slot)))throw Error('Preferred shifts must be available shifts.');
        return {...fields(),pod:has('pods','pod'),maxSlots,slots,preferredSlots,off:fd.getAll('off').map(Number),
          preferredOff:fd.getAll('preferredOff').map(Number)};
      }
      case 'brands': return {...fields(),pod:has('pods','pod'),calendar:val('calendar')};
      case 'processes': return fields();
      case 'pods': return {...fields(),lead:requiredText(fd,'lead')};
      case 'streams':{
        const minimum=Number(val('minimum'));
        if(!Number.isInteger(minimum)||minimum<1||minimum>30)throw Error('Minimum staff must be between 1 and 30.');
        return {id:id||newId(type),brand:has('brands','brand'),process:has('processes','process'),
          slot:val('slot'),minimum,byDay:weekdays(val('byDay')),calendar:val('calendar')==='inherit'?'':val('calendar')};
      }
      case 'allocations':return {stream:has('streams','stream'),employee:has('people','employee'),role:val('role')};
      case 'timeOff':return {id:id||newId(type),employee:has('people','employee'),date:date(),kind:val('kind'),
        slot:val('slot')==='all'?'':val('slot'),note:val('note')};
      case 'holidays':return {date:date(),name:requiredText(fd,'name')};
    }
  }

  function edit(type,id='',defaults={}) {
    const def=recordTypes[type];
    const item=db[type].find(row=>idFor(type,row)===id);
    const footer=(item?btn('Remove','ask-remove','danger',attr('type',type)+attr('id',id)):'')+
      btn('Cancel','close-modal')+'<button class="btn primary" type="submit">Save '+esc(def.label)+'</button>';
    openModal((item?'Edit ':'Add ')+def.label,'<div class="form-grid">'+buildForm(type,item||defaults)+
      '</div><small>Existing assignments stay visible and are revalidated after saving. Repair affected dates to redistribute work.</small>',
      footer,fd=>{
        const next=makeRecord(type,fd,id);
        const k=idFor(type,next);
        if(db[type].some(row=>row!==item&&(idFor(type,row)===k||
          (type==='streams'&&row.brand===next.brand&&row.process===next.process&&row.slot===next.slot)||
          (type==='timeOff'&&row.employee===next.employee&&row.date===next.date&&row.slot===next.slot))))
          throw Error('This record already exists.');
        if(item) db[type].splice(db[type].indexOf(item),1,next); else db[type].push(next);
        finishEdit('Saved. Existing roster assignments were revalidated.');
      });
  }

  function removalBarrier(type,id) {
    if(type==='pods'&&(db.people.some(p=>p.pod===id)||db.brands.some(b=>b.pod===id))) return 'Move the employees and brands out of this pod first.';
    if(type==='brands'&&db.streams.some(s=>s.brand===id)) return 'Remove the brand’s coverage rules first.';
    if(type==='processes'&&db.streams.some(s=>s.process===id)) return 'Remove coverage rules that use this process first.';
    if(type==='streams'&&db.allocations.some(a=>a.stream===id)) return 'Remove the allocations for this rule first.';
    if(type==='people'&&(db.allocations.some(a=>a.employee===id)||db.timeOff.some(t=>t.employee===id))) return 'Remove the employee’s allocations and time-off records first.';
    return '';
  }

  function remove(type,id) {
    const def=recordTypes[type];
    const barrier=removalBarrier(type,id);
    if(barrier){openModal('Cannot remove '+def.label,'<p>'+esc(barrier)+'</p>',btn('Close','close-modal'));return;}
    openModal('Remove '+def.label+'?',
      '<p>This removes the record from the workspace. Existing shifts remain visible so any affected coverage or conflicts can be reviewed.</p>',
      btn('Cancel','close-modal')+'<button class="btn danger" type="submit">Remove record</button>',()=>{
        const i=db[type].findIndex(item=>idFor(type,item)===id);
        if(i>=0) db[type].splice(i,1);
        finishEdit('Record removed. Review coverage before finalizing.');
      });
  }

  function action(name,{type,id,value}) {
    if(name==='records-tab'){ui.tab=value;ui.query='';render();}
    else if(name==='add-record')edit(type);
    else if(name==='edit-record')edit(type,id);
    else if(name==='ask-remove')remove(type,id);
  }

  document.addEventListener('submit',event=>{
    if(event.target.id!=='record-search')return;
    event.preventDefault();
    ui.query=String(new FormData(event.target).get('query')||'');
    render();
  });
  window.RosterRecords={page,action,edit};
})();
