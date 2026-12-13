// Lists used across the site. Institutions are from the HEA list in the demo; the commission must confirm districts.
export const PROVINCES = ["Central","Copperbelt","Eastern","Luapula","Lusaka","Muchinga","Northern","North-Western","Southern","Western"];
export const HEIS = [
 ["Chalimbana University","Lusaka","Public"],["Copperbelt University","Copperbelt","Public"],["Kwame Nkrumah University","Central","Public"],["Levy Mwanawasa Medical University","Lusaka","Public"],["Mukuba University","Copperbelt","Public"],["Mulungushi University","Central","Public"],["Palabana University","Lusaka","Public"],["Robert Kapasa Makasa University","Muchinga","Public"],["University of Zambia","Lusaka","Public"],
 ["Africa Research University","Lusaka"],["African Christian University","Lusaka"],["African Open University","Copperbelt"],["Ambassador International University","Lusaka"],["Bethel University","Western"],["Blessings University of Excellence","Lusaka"],["Brook Besor University","Lusaka"],["Cavendish University","Lusaka"],["Chreso University","Lusaka"],["City University of Science and Technology","Lusaka"],["Copperstone University","Lusaka"],["DMI-St Eugene University","Lusaka"],["Eden University","Lusaka"],["Evangelical University","Copperbelt"],["Foundation for Cross Cultural University","Copperbelt"],["Gideon Robert University","Lusaka"],["Greenlight University","Lusaka"],["Harvest University","Lusaka"],["Information and Communication University","Lusaka"],["Justo Mwale University","Lusaka"],["Kenneth Kaunda Metropolitan University","Lusaka"],["Livingstone International University of Tourism Excellence and Business Management (LIUTEBM)","Lusaka"],["Lusaka Apex Medical University","Lusaka"],["Management College of Southern Africa (MANCOSA)","Lusaka"],["Mansfield University","Lusaka"],["Mosa University College of Education and Health Sciences","Central"],["Northrise University","Copperbelt"],["Oak University","Lusaka"],["Paglory University","Central"],["Rockview University","Lusaka"],["Rusangu University","Southern"],["South Valley University","Southern"],["Southern University","Southern"],["St. Bonaventure University","Lusaka"],["St. Dominic's Major Seminary","Lusaka"],["Sunningdale University","Lusaka"],["Supershine University","Lusaka"],["Texila American University","Lusaka"],["The University of Barotseland","Western"],["Trans-Africa Christian University","Copperbelt"],["Trinity University","Lusaka"],["Twin Palm Leadership University","Lusaka"],["UNICAF (Zambia Limited) University","Lusaka"],["United Church of Zambia University","Copperbelt"],["University of Africa","Lusaka"],["University of Edenburg","Copperbelt"],["University of Lusaka","Lusaka"],["Victoria Falls University of Technology","Southern"],["Zambia Catholic University","Copperbelt"],["Zambia Christian University","Southern"],["Zambia Open University","Lusaka"],["Zambia Royal Medical University","Lusaka"],["ZCAS University","Lusaka"]
].map(h=>({n:h[0],p:h[1],t:h[2]||"Private"}));
export const KNOWN_UNIONS = {"Levy Mwanawasa Medical University":"LEMMUSU","University of Zambia":"UNZASU","Copperbelt University":"CBUSU","Mulungushi University":"MUSU","Zambia Open University":"ZAOUSU"};
export function defaultUnion(name){ if(KNOWN_UNIONS[name]) return KNOWN_UNIONS[name]; return name.replace(/\(.*?\)/g,"").split(/[\s-]+/).filter(w=>/^[A-Z]/.test(w)&&!["Of","And","The"].includes(w)).map(w=>w[0]).join("").slice(0,6)+"SU"; }
export const DISTRICTS = {
 "Central":["Chibombo","Chisamba","Chitambo","Kabwe","Kapiri Mposhi","Luano","Mkushi","Mumbwa","Ngabwe","Serenje","Shibuyunji"],
 "Copperbelt":["Chililabombwe","Chingola","Kalulushi","Kitwe","Luanshya","Lufwanyama","Masaiti","Mpongwe","Mufulira","Ndola"],
 "Eastern":["Chadiza","Chama","Chasefu","Chipangali","Chipata","Kasenengwa","Katete","Lumezi","Lundazi","Lusangazi","Mambwe","Nyimba","Petauke","Sinda","Vubwi"],
 "Luapula":["Chembe","Chiengi","Chifunabuli","Chipili","Kawambwa","Lunga","Mansa","Milenge","Mwansabombwe","Mwense","Nchelenge","Samfya"],
 "Lusaka":["Chilanga","Chongwe","Kafue","Luangwa","Lusaka","Rufunsa"],
 "Muchinga":["Chinsali","Isoka","Kanchibiya","Lavushimanda","Mafinga","Mpika","Nakonde","Shiwa Ng'andu"],
 "Northern":["Chilubi","Kaputa","Kasama","Lunte","Lupososhi","Luwingu","Mbala","Mporokoso","Mpulungu","Mungwi","Nsama","Senga Hill"],
 "North-Western":["Chavuma","Ikelenge","Kabompo","Kalumbila","Kasempa","Manyinga","Mufumbwe","Mushindamo","Mwinilunga","Solwezi","Zambezi"],
 "Southern":["Chikankata","Chirundu","Choma","Gwembe","Itezhi-Tezhi","Kalomo","Kazungula","Livingstone","Mazabuka","Monze","Namwala","Pemba","Siavonga","Sinazongwe","Zimba"],
 "Western":["Kalabo","Kaoma","Limulunga","Luampa","Lukulu","Mitete","Mongu","Mulobezi","Mwandi","Nalolo","Nkeyema","Senanga","Sesheke","Shangombo","Sikongo","Sioma"]
};
export const PROV_POSTS = [["Provincial Coordinator",1],["Vice Provincial Coordinator",1],["Provincial Secretary",1],["Provincial Treasurer",1],["Provincial Communications Officer",1],["Provincial Women's League Leader",1],["Provincial Committee Members",3]];
export const DIST_POSTS = ["District Coordinator"];
// NACOSU restructured national structure (December 2026): top leadership and national secretaries are elected.
// Directorates, the Women's League committee and the Consultancy Board are appointed, so they are not on the ballot.
export const NAT_TITLES = ["Chairperson", "Vice Chairperson – Administration", "Vice Chairperson – Student Affairs", "Secretary General – Administration", "Secretary General – Special Duties", "Treasurer General", "Secretary – Information & Media (Spokesperson)", "Secretary – Education", "Secretary – Universities", "Secretary – Colleges & TEVETA", "Secretary – Private Institutions", "Secretary – Graduate Affairs", "Secretary – Constitutional & Legal Affairs", "Secretary – Health", "Secretary – Sports & Recreation", "Secretary – Culture & Entertainment", "Secretary – International Student Cooperation", "Secretary – Persons Living with Disabilities", "Secretary – Gender & Social Welfare (Women's League Coordinator)", "Secretary – Technology & Innovation", "Secretary – Agriculture & Production", "Secretary – Student Enterprise & Cooperatives"];
export const ACC_CATS = [
 {id:"AG", t:"Polling agent", c:"#E58A2B", org:"Candidate represented"},
 {id:"OB", t:"Election monitor / observer", c:"#2E7D2B", org:"Organisation"},
 {id:"MD", t:"Media", c:"#2C6BB5", org:"Media house"},
 {id:"EC", t:"Electoral Commission official", c:"#111111", org:"Role"},
 {id:"SC", t:"Security", c:"#B8262C", org:"Unit"},
 {id:"UM", t:"University management", c:"#6B3FA0", org:"Office"}
];
export const ID_TYPES = ["Student number","NRC","Press card","Staff number"];
export const DECLS = [
 ["nocase","I do not have a case with any organ of the Union"],
 ["moral","I have a good moral record with the institution"],
 ["criminal","I have no criminal record in any Zambian court of law"],
 ["affirm","I affirm and subscribe to the University Regulations and the Union Constitution"]
];
export const CN_DECLS = [["good","I am a registered student and a member in good standing of my students' union"],["nocase","I do not have a case with any organ of NACOSU or my union"],["criminal","I have no criminal record in any Zambian court of law"],["affirm","I affirm and subscribe to the NACOSU Constitution"]];
// Standard union posts with the rules from the demo. Check them against your own constitution.
export const UNION_POSTS = [["President", 500, 100, 3], ["Vice President", 500, 100, 3], ["Secretary General", 300, 50, 2], ["Treasurer", 300, 50, 2]].map(([title, fee, need_support, min_year]) => ({ title, seats: 1, only_group: "", fee, need_support, min_year, candidates: [] }));
export const councilPosts = () => [...NAT_TITLES.map((title) => ({ title, seats: 1, only_group: "", fee: 500, need_support: 5 })),
  ...PROVINCES.flatMap((p) => [...PROV_POSTS.map(([t, seats]) => ({ title: `${t}, ${p}`, seats, only_group: p, fee: 250, need_support: 2 })),
    ...DISTRICTS[p].flatMap((d) => DIST_POSTS.map((t) => ({ title: `${t}, ${d}`, seats: 1, only_group: `${p} / ${d}`, fee: 100, need_support: 0 })))])].map((p) => ({ ...p, min_year: 0, candidates: [] }));
export const level = (p) => (!p.only_group ? "national" : p.only_group.includes(" / ") ? "district" : "provincial");
export const PAY = ["Airtel Money", "MTN MoMo", "Zamtel Money", "Bank deposit"];
export const CHECKOUT = ["Airtel Money", "MTN MoMo", "Visa or Mastercard"]; // MoneyWise; the same list is in lib/pay.js

// NACOSU's offices (restructured national structure, December 2026), for leaders' ID cards.
// "where": "province" or "district" when the holder serves one area.
export const STRUCTURE = [
  { t: "Top Leadership", posts: ["Chairperson", "Vice Chairperson – Administration", "Vice Chairperson – Student Affairs", "Secretary General – Administration", "Secretary General – Special Duties", "Treasurer General"] },
  { t: "National Secretary", posts: NAT_TITLES.slice(6) },
  { t: "Directorate – Special Duties", posts: ["Director – Special Duties", "Deputy Director – Special Duties", "Protocol & Events Officer", "Fact-Finding & Investigations Officer", "Crisis Response & Liaison Officer", "Special Assignments Officer"] },
  { t: "Directorate – Media & Communications", posts: ["Director – Media & Communications", "Deputy Director – Media & Communications", "Graphic Design Officer", "Photography Officer", "Videography Officer", "Digital & Social Media Officer", "Committee Member"] },
  { t: "NACOSU Women's League", posts: ["Women's League Coordinator", "Deputy Women's League Coordinator", "Women's League Secretary", "Communications Officer", "Gender Advocacy Officer", "Outreach Officer", "Projects Officer", "Mobilisation Officer", "Committee Member"] },
  { t: "Provincial Committee", where: "province", posts: ["Provincial Coordinator", "Vice Provincial Coordinator", "Provincial Secretary", "Provincial Treasurer", "Provincial Communications Officer", "Provincial Women's League Leader", "Provincial Committee Member"] },
  { t: "District", where: "district", posts: ["District Coordinator"] },
  { t: "Consultancy Board", posts: ["Consultant – Government Affairs", "Consultant – Administrative Management", "Consultant – Research & Innovation", "Consultant – Policy & Development", "Consultant – Partnerships & Collaborations", "Consultant – Compliance & Implementation", "Consultant – Projects & Mobilisation", "Consultant – Student Welfare & Finance", "Consultant – Enterprise & Digital Economy", "Consultant – Legal Affairs"] },
];
