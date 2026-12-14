(function (root) {
  'use strict';
  const names = [
    'Ira Mehta','Dev Malik','Riya Kapoor','Neel Suri','Anya Bhat','Adil Shah','Naina Bose','Vihaan Gill',
    'Meera Rao','Kabir Seth','Zoya Khan','Arjun Nair','Tara Iyer','Rehan Das','Maya Sen','Rohan Jain',
    'Asha Kulkarni','Eshan Roy','Sana Ali','Om Verma','Siya Shah','Aman Bedi','Diya Joseph','Neil Paul',
    'Kavya Sood','Sahil Gupta','Reva Batra','Rahul Menon','Ishita Dey','Nikhil Varma','Leena Nair','Yash Dhar','Mira Kaur'
  ];
  const brandNames = [
    'Aster & Oak','Brightcup','Cedar Lane','Dawn Pantry','Elm & Tide','Fable Form','Grove Cart','Harbor Home',
    'Indigo Loom','Juniper Co.','Kite Kitchen','Lumen Goods','Moss Trail','North & Finch','Olive Room',
    'Pebble Studio','Quartz Market','River Thread','Sagewell','Trellis Living','Urban Finch','Velvet Grove',
    'Willow Works','Wildfern','Yarrow Labs'
  ];

  function makeSample() {
    const sample = {
      pods: [
        {id:'P1',name:'North',lead:'Anika Sharma'},
        {id:'P2',name:'East',lead:'Vikram Rao'},
        {id:'P3',name:'South',lead:'Lina Dutta'},
        {id:'P4',name:'West',lead:'Jay Kumar'}
      ],
      processes: [
        {id:'CS',name:'Customer support'},
        {id:'ACC',name:'Abandoned cart'},
        {id:'NDR',name:'Delivery exceptions'},
        {id:'RET',name:'Retention'}
      ],
      people:[],brands:[],streams:[],allocations:[],
      holidays:[{date:'2027-01-01',name:'New Year’s Day'},{date:'2027-01-26',name:'Republic Day'}],
      timeOff:[
        {id:'seed-leave',employee:'E24',date:'2027-01-19',slot:'AM',kind:'Unavailable',note:'Training'},
        {id:'seed-comp',employee:'E28',date:'2027-01-21',slot:'',kind:'Comp-off',note:'Approved'},
        {id:'seed-partial',employee:'E30',date:'2027-01-26',slot:'PM',kind:'Unavailable',note:'Afternoon only'}
      ]
    };
    const employee = n => 'E'+String(n+1).padStart(2,'0');
    const pod = n => 'P'+(n%4+1);
    const groups = [[20,21],[22,23],[24,25,26],[27,28,29],[30,31,32]];
    names.forEach((name,i) => {
      const group = groups.findIndex(team => team.includes(i));
      sample.people.push({
        id:employee(i),name,pod:pod(group<0 ? i : group+20),
        off:i<20 ? [0] : [i%7],preferredOff:i%5===2?[6]:[],
        slots:['AM','PM','EV'],preferredSlots:i%7===2?['AM','PM']:[],maxSlots:2
      });
    });
    brandNames.forEach((name,i) => {
      const id = 'B'+String(i+1).padStart(2,'0');
      const calendar = i<20 ? (i===5 || i===13?'holiday':'sun-holiday') : (i===21?'holiday':'always');
      sample.brands.push({id,name,pod:pod(i),calendar});
      const add = (process,slot,min,primary,byDay={},override='') => {
        const stream = id+'-'+process;
        sample.streams.push({id:stream,brand:id,process,slot,minimum:min,byDay,calendar:override});
        primary.forEach(i => sample.allocations.push({stream,employee:employee(i),role:'Primary'}));
      };
      if (i<20) {
        add('CS','AM',1,[i]);
        add(i%3===1?'ACC':'NDR','PM',1,[i]);
      } else {
        const crew = groups[i-20];
        add('CS','AM',1,crew.length===3?crew.slice(0,2):crew,crew.length===3?{6:2}:{});
        add(i%2?'ACC':'NDR','PM',1,crew.length===3?crew.slice(1):crew,{},'sun-holiday');
        if (crew.length===3) add('RET','EV',1,[crew[2],crew[0]],{},'holiday');
      }
    });
    // Two cross-client backup allocations. Primary staffing remains 20 single-owner brands out of 25.
    sample.allocations.push({stream:'B01-CS',employee:'E21',role:'Backup'});
    sample.allocations.push({stream:'B01-NDR',employee:'E22',role:'Backup'});
    return sample;
  }

  if (typeof module !== 'undefined') module.exports = {makeSample};
  else root.RosterSample = {makeSample};
})(globalThis);
