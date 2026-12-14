(function (root) {
  'use strict';

  const SLOTS = [
    {id:'AM', name:'Morning', hours:'09:00–13:00'},
    {id:'PM', name:'Afternoon', hours:'13:00–17:00'},
    {id:'EV', name:'Evening', hours:'17:00–21:00'}
  ];
  const WEEK = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const CALENDARS = {'always':'365 days', 'holiday':'Public holidays off', 'sun-holiday':'Sundays and public holidays off'};
  const key = (date, stream) => date + '/' + stream;
  const dayOf = date => new Date(date + 'T12:00:00Z').getUTCDay();

  function monthDays(month) {
    const [year, number] = month.split('-').map(Number);
    return Array.from({length:new Date(Date.UTC(year, number, 0)).getUTCDate()}, (_, i) =>
      month + '-' + String(i + 1).padStart(2, '0'));
  }

  function minimum(db, stream, date) {
    const calendar = stream.calendar || db.brands.find(brand => brand.id === stream.brand)?.calendar;
    const day = dayOf(date);
    if (calendar === 'sun-holiday' && day === 0) return 0;
    if (calendar !== 'always' && db.holidays.some(holiday => holiday.date === date)) return 0;
    return stream.byDay?.[day] ?? stream.minimum;
  }

  function unavailable(db, person, date, slot) {
    if (!person) return 'Employee is unavailable';
    const event = db.timeOff.find(item => item.employee === person.id && item.date === date &&
      (!item.slot || item.slot === slot));
    if (event) return event.kind + (event.note ? ' · ' + event.note : '');
    if (person.off.includes(dayOf(date))) return 'Weekly off';
    if (slot && !person.slots.includes(slot)) return 'Outside available shifts';
    return '';
  }

  function model(db) {
    const people = new Map(db.people.map(person => [person.id,person]));
    const streams = new Map(db.streams.map(stream => [stream.id,stream]));
    const allocations = new Map(db.streams.map(stream => [stream.id,[]]));
    db.allocations.forEach(a => allocations.get(a.stream)?.push(a));
    return {people,streams,allocations};
  }

  // Residual edges let a later demand move an earlier assignment and avoid a greedy false gap.
  function minCostCover(graph, source, sink) {
    while (true) {
      const cost = Array(graph.length).fill(Infinity);
      const parent = Array(graph.length).fill(null);
      const queued = Array(graph.length).fill(false);
      const queue = [source];
      cost[source] = 0;
      queued[source] = true;
      for (let i = 0; i < queue.length; i++) {
        const from = queue[i];
        queued[from] = false;
        graph[from].forEach((edge, edgeIndex) => {
          const nextCost = cost[from] + edge.cost;
          if (edge.capacity < 1 || nextCost >= cost[edge.to]) return;
          cost[edge.to] = nextCost;
          parent[edge.to] = [from, edgeIndex];
          if (!queued[edge.to]) { queue.push(edge.to); queued[edge.to] = true; }
        });
      }
      if (!parent[sink]) return;
      let node = sink;
      while (node !== source) {
        const [from, index] = parent[node];
        const edge = graph[from][index];
        edge.capacity--;
        graph[node][edge.reverse].capacity++;
        node = from;
      }
    }
  }

  function explainAssignment(db, index, plan, entry, rows) {
    const stream = index.streams.get(entry.stream);
    const person = index.people.get(entry.employee);
    if (!stream) return 'Brand process was removed';
    if (!minimum(db,stream,entry.date)) return 'Process is closed on this date';
    if (plan.exclusions.includes(entry.date+'/'+entry.stream+'/'+entry.employee)) return 'Assignment was excluded';
    if (!(index.allocations.get(stream.id) || []).some(a => a.employee === entry.employee)) return 'Employee is not allocated to this process';
    const reason = unavailable(db,person,entry.date,stream.slot);
    if (reason) return reason;
    if (rows.some(row => row.employee === person.id && index.streams.get(row.stream)?.slot === stream.slot))
      return 'Overlapping shift';
    if (rows.filter(row => row.employee === person.id).length >= person.maxSlots)
      return 'Daily shift limit exceeded';
    return '';
  }

  function generateDay(db, plan, date) {
    const index = model(db);
    const previous = new Set(plan.rows.filter(row => row.date === date).map(row => row.stream+'/'+row.employee));
    const locked = plan.pins.filter(row => row.date === date);
    const validPins = [];
    locked.forEach(row => {
      if (!explainAssignment(db,index,plan,row,validPins)) validPins.push(row);
    });

    const graph = [];
    const addNode = () => {graph.push([]); return graph.length-1;};
    const addEdge = (from,to,capacity,cost=0) => {
      const edge = {to,capacity,cost,reverse:graph[to].length};
      graph[to].push({to:from,capacity:0,cost:-cost,reverse:graph[from].length});
      graph[from].push(edge);
      return edge;
    };
    const from = addNode(), to = addNode();
    const peopleSlots = new Map();
    const candidates = [];
    db.people.forEach(person => {
      const assigned = validPins.filter(row => row.employee === person.id);
      const occupied = new Set(assigned.map(row => index.streams.get(row.stream).slot));
      const remaining = person.maxSlots - assigned.length;
      if (remaining < 1) return;
      const worker = addNode();
      addEdge(from,worker,remaining);
      person.slots.forEach(slot => {
        if (occupied.has(slot) || unavailable(db,person,date,slot)) return;
        const node = addNode();
        peopleSlots.set(person.id+'/'+slot,node);
        addEdge(worker,node,1);
      });
    });

    db.streams.forEach(stream => {
      const capacity = minimum(db,stream,date)-validPins.filter(pin => pin.stream === stream.id).length;
      if (capacity < 1) return;
      const demand = addNode();
      addEdge(demand,to,capacity);
      (index.allocations.get(stream.id) || []).forEach(allocation => {
        const employee = allocation.employee;
        const node = peopleSlots.get(employee+'/'+stream.slot);
        if (node === undefined || plan.exclusions.includes(date+'/'+stream.id+'/'+employee)) return;
        const person = index.people.get(employee);
        const stability = previous.has(stream.id+'/'+employee) ? 0 : 3;
        const penalty = (allocation.role === 'Backup' ? 5 : 0) +
          (person.preferredOff.includes(dayOf(date)) ? 20 : 0) +
          (person.preferredSlots.length && !person.preferredSlots.includes(stream.slot) ? 4 : 0);
        const edge = addEdge(node,demand,1,stability+penalty);
        candidates.push({edge,row:{date,stream:stream.id,employee,source:allocation.role}});
      });
    });
    minCostCover(graph,from,to);
    return [...locked.map(row => ({...row,source:'Manual'})),
      ...candidates.filter(item => item.edge.capacity === 0).map(item => item.row)];
  }

  function generate(db, plan, dates) {
    const affected = new Set(dates);
    return {
      ...plan,
      rows: [...plan.rows.filter(row => !affected.has(row.date)),
        ...dates.flatMap(date => generateDay(db,plan,date))]
    };
  }

  function validate(db, plan, month) {
    const index = model(db);
    const dates = monthDays(month);
    const dateSet = new Set(dates);
    const validByDay = new Map();
    const counts = new Map();
    const hard = [], soft = [], gaps = [];
    const ordered = (plan?.rows || []).filter(row => dateSet.has(row.date))
      .sort((a,b) => Number(b.source === 'Manual')-Number(a.source === 'Manual'));
    ordered.forEach(entry => {
      const valid = validByDay.get(entry.date) || [];
      validByDay.set(entry.date, valid);
      const reason = explainAssignment(db,index,plan,entry,valid);
      if (reason) { hard.push({...entry,reason}); return; }
      const person = index.people.get(entry.employee);
      const stream = index.streams.get(entry.stream);
      valid.push(entry);
      const k = key(entry.date,entry.stream);
      if (!counts.has(k)) counts.set(k,[]);
      counts.get(k).push(entry);
      const tradeoffs = [];
      if (person.preferredOff.includes(dayOf(entry.date))) tradeoffs.push('Preferred day off');
      if (person.preferredSlots.length && !person.preferredSlots.includes(stream.slot)) tradeoffs.push('Outside preferred shifts');
      if (tradeoffs.length) soft.push({...entry,reason:tradeoffs.join(' and ')});
    });

    let required = 0, filled = 0;
    db.streams.forEach(stream => {
      dates.forEach(date => {
        const need = minimum(db,stream,date);
        const have = counts.get(key(date,stream.id))?.length || 0;
        required += need;
        filled += Math.min(need,have);
        if (need <= have) return;
        const candidates = (index.allocations.get(stream.id) || []).map(a => {
          const worker = index.people.get(a.employee);
          const row = {date,stream:stream.id,employee:worker?.id};
          const used = (counts.get(key(date,stream.id)) || []).some(r => r.employee === worker?.id);
          return {...a,used,reason:used?'Already assigned':explainAssignment(db,index,plan || emptyPlan(),row,validByDay.get(date)||[])};
        });
        const available = candidates.filter(person => !person.reason);
        const eligible = candidates.filter(person => !person.used);
        const reason = !candidates.length ? 'No employees allocated' :
          available.length ? 'Eligible staff available. Repair this date.' :
          !eligible.length ? 'Every eligible employee is already on this process' :
          eligible.map(person => index.people.get(person.employee)?.name+': '+person.reason).join(' / ');
        gaps.push({date,stream:stream.id,missing:need-have,need,have,reason,candidates});
      });
    });
    gaps.sort((a,b) => a.date.localeCompare(b.date) || a.stream.localeCompare(b.stream));
    return {required,filled,counts,validByDay,hard,soft,gaps};
  }

  function emptyPlan() { return {rows:[],pins:[],exclusions:[],published:false}; }
  const api = {SLOTS,WEEK,CALENDARS,key,dayOf,monthDays,minimum,unavailable,generate,validate,emptyPlan};
  if (typeof module !== 'undefined') module.exports = api;
  else root.RosterEngine = api;
})(globalThis);
