(function () {
  'use strict';
  const engine = window.RosterEngine;
  const {SLOTS,WEEK,CALENDARS,key,dayOf,monthDays,minimum,unavailable,generate,validate,emptyPlan} = engine;
  const storeKey = 'roster-desk-v1';
  const demoMonth = '2027-01', demoDate = '2027-01-11';
  const workspace = document.querySelector('#workspace');
  const modal = document.querySelector('#modal');
  const modalContent = document.querySelector('#modal-content');
  const ui = {page:'roster',view:'Company',value:'',tab:'People',issue:'Coverage gaps',issueDate:'',query:''};
  let data, report, timer, modalSubmit;
  try { data = JSON.parse(localStorage.getItem(storeKey)); } catch { data = null; }
  if (!data?.db?.streams || !data.plans || !data.month) {
    data = {db:window.RosterSample.makeSample(),plans:{},month:demoMonth};
    data.plans[demoMonth] = generate(data.db,emptyPlan(),monthDays(demoMonth));
  }

  const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const get = (collection,id) => data.db[collection].find(item => item.id === id);
  const worker = id => get('people',id)?.name || 'Removed employee';
  const brand = id => get('brands',id)?.name || 'Removed brand';
  const process = id => get('processes',id)?.name || 'Removed process';
  const slotLabel = id => SLOTS.find(s=>s.id===id)?.hours || '';
  const streamName = id => {
    const s = get('streams',id);
    return s ? brand(s.brand)+' · '+process(s.process) : 'Removed brand process';
  };
  const titleDate = date => new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
  const titleMonth = month => new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));
  const attr = (name,value) => ' data-'+name+'="'+esc(value)+'"';
  function btn(label,action,classes='',attrs='',disabled=false) {
    return '<button type="button" class="btn '+classes+'"'+attr('action',action)+attrs+(disabled?' disabled':'')+'>'+esc(label)+'</button>';
  }
  function options(items,value) {
    return items.map(item=>'<option value="'+esc(item[0])+'"'+(String(item[0])===String(value)?' selected':'')+'>'+esc(item[1])+'</option>').join('');
  }
  const plan = () => data.plans[data.month];
  const currentPlan = () => plan() || (data.plans[data.month] = emptyPlan());
  function stash() {
    try {localStorage.setItem(storeKey,JSON.stringify(data));}
    catch {notify('Browser storage is unavailable. Export the roster before you close this page.');}
  }
  function markDirty() {
    Object.values(data.plans).forEach(month=>{month.published=false;});
    stash();
  }
  function notify(text) {
    const box=document.querySelector('#toast');
    box.textContent=text;
    clearTimeout(timer);
    timer=setTimeout(()=>{box.textContent='';},4000);
  }

  function frame(title,subtitle,actions,content) {
    return '<div class="topline"><div class="crumb"><span>Workspace</span><span class="slash" aria-hidden="true">/</span><b>'+esc(title)+'</b></div>'+
      '<span class="badge '+(plan()?.published?'ok':'')+'">'+(plan()?.published?'Finalized':'Draft roster')+'</span></div>'+
      '<header class="hero"><div><h1>'+esc(title)+'</h1><p>'+esc(subtitle)+'</p></div><div class="actions">'+actions+'</div></header>'+content;
  }

  function stats() {
    const percent=report.required ? Math.round(report.filled*100/report.required) : 100;
    const required = report.required.toLocaleString('en-IN');
    return '<div class="stats">'+[
      ['People',data.db.people.length,data.db.pods.length+' operational pods',''],
      ['Brands',data.db.brands.length,data.db.streams.length+' brand processes',''],
      ['Coverage',plan()?percent+'%':'–',plan()?report.filled.toLocaleString('en-IN')+' of '+required+' required shifts':'Generate the month first','accent'],
      ['Open issues',plan()?report.gaps.length+report.hard.length:'–',plan()?report.gaps.length+' gaps · '+report.hard.length+' conflicts':'Mandatory rules only','problem']
    ].map(([a,b,c,d])=>'<article class="metric '+d+'"><p>'+esc(a)+'</p><strong>'+esc(b)+'</strong><small>'+esc(c)+'</small></article>').join('')+'</div>';
  }

  function monthPicker() {
    return '<div class="month-control">'+btn('‹','prev','icon',' aria-label="Previous month"')+
      '<input type="month" aria-label="Roster month" id="month" min="2000-01" max="2099-12" value="'+data.month+'">'+
      btn('›','next','icon',' aria-label="Next month"')+'</div>';
  }

  const choices = {Pod:'pods',Brand:'brands',Process:'processes',Employee:'people'};
  function viewFilters() {
    const collection=choices[ui.view];
    const entries=collection ? data.db[collection].map(item=>[item.id,item.name]) : [];
    return '<label class="sr-only" for="view">Roster view</label><select id="view">'+
      options(['Company','Pod','Brand','Process','Employee'].map(v=>[v,v+' view']),ui.view)+'</select>'+
      (collection?'<label class="sr-only" for="scope">Select '+esc(ui.view.toLowerCase())+'</label><select id="scope">'+
        options([['','All '+collection],...entries],ui.value)+'</select>':'');
  }

  function filteredPeople() {
    if (ui.view==='Pod'&&ui.value) return data.db.people.filter(w=>w.pod===ui.value);
    if (ui.view==='Employee'&&ui.value) return data.db.people.filter(w=>w.id===ui.value);
    const podRank = new Map(data.db.pods.map((p,i)=>[p.id,i]));
    return [...data.db.people].sort((a,b)=>(podRank.get(a.pod)??99)-(podRank.get(b.pod)??99) || a.name.localeCompare(b.name));
  }

  function employeeCell(person,date) {
    const entries = (report.validByDay.get(date)||[]).filter(row=>row.employee===person.id);
    const invalid = report.hard.filter(row=>row.date===date && row.employee===person.id);
    const hardOff = unavailable(data.db,person,date);
    const holiday = data.db.holidays.find(h=>h.date===date);
    const partial = data.db.timeOff.some(event=>event.employee===person.id&&event.date===date&&event.slot);
    let status = 'Unassigned', glyph = '–', color = '';
    if (invalid.length) {status='Conflict';glyph='!';color='conflict';}
    else if (entries.length) {status=entries.map(row=>streamName(row.stream)).join(', ');glyph=String(entries.length);color='working';}
    else if (hardOff==='Weekly off') {status=hardOff;glyph='Off';color='off';}
    else if (hardOff) {status=hardOff;glyph=hardOff.startsWith('Comp-off')?'CO':hardOff.startsWith('Leave')?'L':'U';color='leave';}
    else if (partial) {status='Partially unavailable';glyph='U';color='part';}
    else if (holiday) {status=holiday.name;glyph='PH';color='off';}
    const label=person.name+', '+titleDate(date)+', '+status;
    return '<button class="cell '+color+'" type="button"'+attr('action','employee-day')+
      attr('id',person.id)+attr('date',date)+' title="'+esc(label)+'" aria-label="'+esc(label)+'">'+glyph+'</button>';
  }

  function coverageCell(stream,date) {
    const need=minimum(data.db,stream,date);
    const have=report.counts.get(key(date,stream.id))?.length||0;
    const label=streamName(stream.id)+', '+titleDate(date)+', '+(need?have+' of '+need+' staffed':'Closed');
    return '<button type="button" class="cell '+(need?(have<need?'gap':'covered'):'off')+'"'+attr('action','stream-day')+
      attr('id',stream.id)+attr('date',date)+' title="'+esc(label)+'" aria-label="'+esc(label)+'">'+(need?have+'/'+need:'–')+'</button>';
  }

  function grid() {
    const days=monthDays(data.month);
    const coverage=['Brand','Process'].includes(ui.view);
    const rows=coverage ? data.db.streams.filter(s=>!ui.value||(ui.view==='Brand'?s.brand===ui.value:s.process===ui.value)) : filteredPeople();
    if (!rows.length) return '<div class="empty"><h3>No matching records</h3><p>Choose a different filter or add a record in Directory.</p></div>';
    const dayClass=date=>data.db.holidays.some(h=>h.date===date)?'holiday-date':([0,6].includes(dayOf(date))?'wknd':'');
    const heads=days.map(date=>'<th scope="col" class="'+dayClass(date)+'">'+Number(date.slice(-2))+'<small>'+WEEK[dayOf(date)]+'</small></th>').join('');
    const html=rows.map(item=>{
      const pod=get('pods',item.pod);
      const person=coverage?'':'<span class="avatar '+esc(item.pod.toLowerCase())+'">'+esc(item.name.split(/\s+/).slice(0,2).map(s=>s[0]).join(''))+'</span><span><b>'+esc(item.name)+'</b><small>'+esc(pod?.name||'No pod')+'</small></span>';
      const entity=coverage?'<b>'+esc(brand(item.brand))+'</b><br><small>'+esc(process(item.process))+'</small>':'<div class="person">'+person+'</div>';
      return '<tr><th class="entity" scope="row">'+entity+'</th>'+days.map(date=>'<td class="'+dayClass(date)+'">'+
        (coverage?coverageCell(item,date):employeeCell(item,date))+'</td>').join('')+'</tr>';
    }).join('');
    return '<div class="table-shell" tabindex="0" aria-label="Scrollable monthly roster"><table class="roster-table"><thead><tr><th class="entity" scope="col">'+(coverage?'Brand / process':'Team member')+'</th>'+heads+'</tr></thead><tbody>'+html+'</tbody></table></div>'+
      '<div class="grid-summary">'+rows.length+(coverage?' processes':' employees')+' · '+days.length+' days · Shift times in IST'+
      (ui.view==='Pod'&&ui.value?' · Pod lead '+esc(get('pods',ui.value)?.lead):'')+'</div>';
  }

  function roster() {
    const coverage=['Brand','Process'].includes(ui.view);
    const legend=coverage?
      '<span><i style="background:#afe7cc"></i>Covered</span><span><i class="gap"></i>Gap</span><span><i class="off"></i>Closed</span>':
      '<span><i class="working"></i>Working (shift count)</span><span><i class="off"></i>Off / holiday</span><span><i class="leave"></i>Leave / conflict</span>';
    const demoLeave=data.db.timeOff.some(r=>r.id==='demo-ira-leave');
    const callout='<div class="callout"><span>Try a schedule change for Aster &amp; Oak on 11 January.</span>'+
      btn(demoLeave?'Remove demo leave':'Try demo leave','demo-leave','quiet-btn')+'</div>';
    return frame('Monthly roster','Plan shifts, check client coverage, and resolve conflicts before finalizing.',
      btn('Export CSV','export','', '',!plan())+btn('Generate roster','generate','primary'),stats()+(data.month===demoMonth?callout:'')+
      '<section class="panel"><div class="panel-head"><div><h2>'+esc(titleMonth(data.month))+'</h2><p>'+esc(coverage?'Required and assigned staffing by brand process':'Daily assignments, time off, and availability')+'</p></div>'+
      monthPicker()+'</div><div class="toolbar"><div class="filters">'+viewFilters()+'</div><div class="legend">'+legend+'</div></div>'+
      (plan()?grid():'<div class="empty"><h3>No roster generated for this month</h3><p>Generate a roster to calculate coverage using your current rules.</p></div>')+
      '</section><div class="actions" style="margin-top:12px">'+btn('Review coverage issues','go-issues')+
      btn('Finalize roster','publish','', '',!plan()||!!plan().published)+'</div>');
  }

  function issues() {
    const kinds=[['Coverage gaps',report.gaps],['Schedule conflicts',report.hard],['Preferences',report.soft]];
    const source=kinds.find(([k])=>k===ui.issue)?.[1]||[];
    const filtered=source.filter(item=>!ui.issueDate||item.date===ui.issueDate);
    const body=filtered.map(row=>'<tr><td class="mono">'+esc(titleDate(row.date))+'</td><td>'+esc(streamName(row.stream))+
      '</td><td>'+(row.missing?'<span class="pill bad">'+row.have+'/'+row.need+' covered</span>':esc(worker(row.employee)))+
      '</td><td class="breakdown">'+esc(row.reason)+'</td><td>'+btn('Review','stream-day','quiet-btn',attr('id',row.stream)+attr('date',row.date),!get('streams',row.stream))+'</td></tr>').join('');
    const bar='<div class="tabbar">'+kinds.map(([k,a])=>btn(k+' ('+a.length+')','issue-tab',ui.issue===k?'active':'',attr('value',k))).join('')+'</div>';
    return frame('Coverage issues','Review staffing gaps, hard scheduling conflicts and preferred days or shifts.',
      btn('Monthly roster','go-roster'),stats()+'<section class="panel"><div class="toolbar">'+bar+
      '<div class="toolbar-side"><label for="issue-date" class="sr-only">Filter issue date</label><input type="date" id="issue-date" value="'+esc(ui.issueDate)+'">'+
      (ui.issueDate?btn('Clear date','clear-date','quiet-btn'):'')+'</div></div>'+
      (body?'<div class="table-shell"><table class="regular-table"><thead><tr><th>Date</th><th>Brand / process</th><th>Staffing</th><th>Reason</th><th><span class="sr-only">Action</span></th></tr></thead><tbody>'+body+'</tbody></table></div>':
        '<div class="empty"><h3>No matching '+esc(ui.issue.toLowerCase())+'</h3><p>'+(ui.issueDate?'Try another date or clear the filter.':'The current roster has no items in this view.')+'</p></div>')+
      '</section>');
  }

  function openModal(title,body,footer,submit=null) {
    modalSubmit=submit;
    modalContent.innerHTML='<div class="modal-head"><h2 id="modal-title">'+esc(title)+'</h2>'+
      btn('×','close-modal','icon',' aria-label="Close dialog"')+'</div>'+
      '<form id="modal-form"><div class="modal-body">'+body+'<p class="form-error" id="modal-error" hidden></p></div>'+
      '<div class="modal-foot">'+footer+'</div></form>';
    if(!modal.open) modal.showModal();
  }

  function assignedLine(row,other) {
    return '<div class="notice"><span><b>'+esc(other)+'</b><br><small>'+esc(row.source||'')+'</small></span>'+
      btn('Remove','remove-row','danger',attr('id',row.stream)+attr('person',row.employee)+attr('date',row.date))+'</div>';
  }

  function explainExclusion(row) {
    return '<div class="notice"><span>Excluded from automatic cover<br><small>'+esc(streamName(row.stream)+' · '+worker(row.employee))+
      '</small></span>'+btn('Clear exclusion','clear-exclusion','',attr('id',row.stream)+attr('person',row.employee)+attr('date',row.date))+'</div>';
  }

  function employeeDay(id,date) {
    const person=get('people',id);
    if(!person)return;
    const rows=(plan()?.rows||[]).filter(r=>r.employee===id&&r.date===date);
    const hard=report.hard.filter(row=>row.date===date&&row.employee===id);
    const available=data.db.allocations.filter(a=>a.employee===id&&get('streams',a.stream)).map(a=>
      [a.stream,streamName(a.stream)+' · '+slotLabel(get('streams',a.stream).slot)]);
    const off=unavailable(data.db,person,date);
    const holidays=data.db.holidays.filter(h=>h.date===date);
    const notes=[off,...holidays.map(h=>h.name),...hard.map(h=>h.reason)].filter(Boolean);
    const exclusions=(plan()?.exclusions||[]).filter(k=>k.startsWith(date+'/')&&k.endsWith('/'+id))
      .map(k=>({date,stream:k.split('/')[1],employee:id}));
    openModal(person.name+' · '+titleDate(date),
      (notes.length?'<ul class="list">'+notes.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul>':'')+
      (rows.length?rows.map(row=>assignedLine(row,streamName(row.stream)+' · '+slotLabel(get('streams',row.stream)?.slot))).join(''):
        '<p class="quiet">No shifts are assigned for this day.</p>')+exclusions.map(explainExclusion).join('')+
      (available.length?'<label class="field"><span>Pin a brand process</span><select name="stream">'+options(available,'')+'</select><small>Invalid pins remain visible as scheduling conflicts.</small></label>':''),
      btn('Add time off','new-timeoff','',attr('person',id)+attr('date',date))+
      btn('Repair date','repair','',attr('date',date))+
      (available.length?'<button class="btn primary" type="submit">Pin shift</button>':''),
      available.length?fd=>pin(date,fd.get('stream'),id):null);
  }

  function streamDay(id,date) {
    const stream=get('streams',id);
    if(!stream)return;
    const dayRows=(plan()?.rows||[]).filter(r=>r.stream===id&&r.date===date);
    const safe=report.counts.get(key(date,id))||[];
    const need=minimum(data.db,stream,date);
    const gap=report.gaps.find(row=>row.date===date&&row.stream===id);
    const calendar=stream.calendar || get('brands',stream.brand)?.calendar;
    const people=data.db.allocations.filter(a=>a.stream===id).map(a=>[a.employee,worker(a.employee)+' · '+a.role]);
    const exclusions=(plan()?.exclusions||[]).filter(k=>k.startsWith(date+'/'+id+'/'))
      .map(k=>({date,stream:id,employee:k.split('/')[2]}));
    const conflicts=report.hard.filter(r=>r.date===date&&r.stream===id);
    openModal(streamName(id),'<div class="notice"><span><b>'+esc(titleDate(date))+
      '</b><br><small>'+esc(slotLabel(stream.slot)+' IST · '+(CALENDARS[calendar]||''))+'</small></span><span class="pill '+
      (!need?'':safe.length>=need?'ok':'bad')+'">'+(need?safe.length+' / '+need+' staffed':'Closed')+'</span></div>'+
      conflicts.map(r=>'<p class="form-error">'+esc(worker(r.employee)+' · '+r.reason)+'</p>').join('')+
      (dayRows.length?dayRows.map(row=>assignedLine(row,worker(row.employee))).join(''):'<p class="quiet">No one is assigned.</p>')+
      exclusions.map(explainExclusion).join('')+
      (gap?'<h3>Coverage options</h3><p class="quiet">'+(gap.candidates.length?
        'Repair this date to check whether work can be redistributed across brands.':'Add an eligible employee to this process in Directory.')+
        '</p><ul class="list">'+gap.candidates.map(c=>'<li>'+esc(worker(c.employee)+' · '+(c.reason||'Available'))+'</li>').join('')+'</ul>':'')+
      (people.length?'<label class="field"><span>Pin an eligible employee</span><select name="person">'+options(people,'')+'</select></label>':''),
      btn('Repair date','repair','',attr('date',date))+(people.length?'<button class="btn primary" type="submit">Pin shift</button>':''),
      people.length?fd=>pin(date,id,fd.get('person')):null);
  }

  function pin(date,stream,employee) {
    const p=currentPlan();
    const code=date+'/'+stream+'/'+employee;
    p.exclusions=p.exclusions.filter(k=>k!==code);
    p.pins=p.pins.filter(row=>!(row.date===date&&row.stream===stream&&row.employee===employee));
    p.pins.push({date,stream,employee,source:'Manual'});
    p.rows=p.rows.filter(row=>!(row.date===date&&row.stream===stream&&row.employee===employee));
    p.rows.push({date,stream,employee,source:'Manual'});
    finishEdit('Shift pinned. Coverage and conflicts revalidated.');
  }

  function finishEdit(text) {
    markDirty();
    if(modal.open)modal.close();
    render();
    notify(text);
  }

  function applyRoster(dates) {
    const next=generate(data.db,currentPlan(),dates);
    next.published=false;
    data.plans[data.month]=next;
    stash();
    if(modal.open)modal.close();
    render();
    notify(dates.length===1?'Only '+titleDate(dates[0])+' was repaired.':'Monthly roster generated.');
  }

  function demoChange() {
    const leave=data.db.timeOff.find(r=>r.id==='demo-ira-leave');
    if(leave){
      data.db.timeOff=data.db.timeOff.filter(r=>r.id!=='demo-ira-leave');
      applyRoster([demoDate]);
      notify('Demo leave removed. Only 11 January was repaired.');
      return;
    }
    data.db.timeOff.push({id:'demo-ira-leave',employee:'E01',date:demoDate,slot:'',kind:'Leave',note:'Approved demo leave'});
    markDirty();
    ui.page='issues';ui.issue='Coverage gaps';ui.issueDate=demoDate;
    render();
    notify('Ira Mehta’s leave was saved. Open a gap to review cover.');
  }

  function downloadCsv() {
    const cols=['Date','Brand','Process','Minimum','Filled','Employees','Hard conflict'];
    const csvCell=value=>{
      const t=String(value??'');
      return '"'+(/^[=+@-]/.test(t)?"'"+t:t).replaceAll('"','""')+'"';
    };
    const rows=[];
    monthDays(data.month).forEach(date=>data.db.streams.forEach(stream=>{
      const workers=report.counts.get(key(date,stream.id))||[];
      rows.push([date,brand(stream.brand),process(stream.process),minimum(data.db,stream,date),workers.length,
        workers.map(row=>worker(row.employee)).join(', '),
        report.hard.filter(row=>row.date===date&&row.stream===stream.id).map(row=>row.reason).join(', ')]);
    }));
    const url=URL.createObjectURL(new Blob([[cols,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='roster-'+data.month+'.csv';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }

  function shiftMonth(delta) {
    const year=Number(data.month.slice(0,4));
    const month=Number(data.month.slice(5));
    const next=new Date(Date.UTC(year,month-1+delta,1)).toISOString().slice(0,7);
    updateMonth(next);
  }

  function updateMonth(value) {
    if(!/^(20\d\d)-(0[1-9]|1[0-2])$/.test(value)){render();return;}
    data.month=value;ui.issueDate='';stash();render();
  }

  function render() {
    const gridState=workspace.querySelector('.table-shell');
    const oldPos=gridState?[gridState.scrollLeft,gridState.scrollTop]:[];
    report=validate(data.db,plan(),data.month);
    document.querySelector('#nav-issues').textContent=plan()?report.gaps.length+report.hard.length:'';
    document.querySelectorAll('nav button').forEach(button=>{
      const active=button.dataset.page===ui.page;
      button.classList.toggle('active',active);
      if(active) button.setAttribute('aria-current','page'); else button.removeAttribute('aria-current');
    });
    const recordPage=ui.page==='directory'||ui.page==='availability';
    workspace.innerHTML=recordPage?window.RosterRecords.page(ui.page):ui.page==='issues'?issues():roster();
    const grid=workspace.querySelector('.table-shell');
    if(grid&&oldPos.length) {grid.scrollLeft=oldPos[0];grid.scrollTop=oldPos[1];}
  }

  const router = {
    generate:()=>applyRoster(monthDays(data.month)),
    repair:({date})=>applyRoster([date]),
    prev:()=>shiftMonth(-1),next:()=>shiftMonth(1),
    export:downloadCsv,
    'demo-leave':demoChange,
    'go-issues':()=>{ui.page='issues';ui.issueDate='';render();},
    'go-roster':()=>{ui.page='roster';render();},
    'clear-date':()=>{ui.issueDate='';render();},
    'issue-tab':({value})=>{ui.issue=value;render();},
    'close-modal':()=>modal.close(),
    'employee-day':({id,date})=>employeeDay(id,date),
    'stream-day':({id,date})=>streamDay(id,date),
    'new-timeoff':({person,date})=>window.RosterRecords.edit('timeOff','',{employee:person,date}),
    'remove-row':({id,person,date})=>{
      const p=currentPlan();
      const same=row=>row.stream===id&&row.date===date&&row.employee===person;
      p.rows=p.rows.filter(row=>!same(row));p.pins=p.pins.filter(row=>!same(row));
      const code=date+'/'+id+'/'+person;
      if(!p.exclusions.includes(code)) p.exclusions.push(code);
      finishEdit('Shift removed and excluded from automatic cover for this date.');
    },
    'clear-exclusion':({id,person,date})=>{
      const p=currentPlan();
      p.exclusions=p.exclusions.filter(k=>k!==date+'/'+id+'/'+person);
      finishEdit('Exclusion removed. Repair the date to reassign cover.');
    },
    publish:()=>{
      if(report.gaps.length||report.hard.length){
        ui.page='issues';ui.issueDate='';ui.issue=report.gaps.length?'Coverage gaps':'Schedule conflicts';
        render();notify('Resolve all coverage gaps and hard conflicts before finalizing.');
        return;
      }
      currentPlan().published=true;stash();render();notify('Roster finalized in this browser.');
    }
  };

  document.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button||button.disabled)return;
    if(button.dataset.page){
      ui.page=button.dataset.page;ui.tab=ui.page==='availability'?'Time off':'People';
      ui.issueDate='';ui.query='';render();return;
    }
    const action=button.dataset.action;
    if(router[action]) router[action](button.dataset);
    else if(action) window.RosterRecords.action(action,button.dataset);
  });
  document.addEventListener('change',event=>{
    const t=event.target;
    if(t.id==='month')updateMonth(t.value);
    else if(t.id==='view'){ui.view=t.value;ui.value='';render();}
    else if(t.id==='scope'){ui.value=t.value;render();}
    else if(t.id==='issue-date'){ui.issueDate=t.value;render();}
  });
  document.addEventListener('submit',event=>{
    if(event.target.id!=='modal-form')return;
    event.preventDefault();
    if(!modalSubmit)return;
    const err=modal.querySelector('#modal-error');
    err.hidden=true;
    try {modalSubmit(new FormData(event.target));}
    catch(error){err.textContent=error.message;err.hidden=false;}
  });

  window.RosterApp={
    data,ui,engine,esc,get,worker,brand,process,streamName,slotLabel,attr,btn,options,frame,
    titleDate,openModal,finishEdit,render,monthPicker,demoDate,notify
  };
  document.addEventListener('DOMContentLoaded',()=>{stash();render();});
})();

