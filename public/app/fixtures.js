"use strict";
/* Mock content, sample shares, mock calendar, and pre-read snapshots of real links (copied from the IntentShare v4 artifact). */
/* ================= Mock content (Content Adapter fixtures) ================= */
const C = {};
function add(o){ C[o.sourceUrl] = Object.assign({isMock:true, metadata:{}}, o); }
add({id:"noodle-lab", kind:"place", sourceUrl:"https://maps.example.com/place/noodle-lab", title:"Noodle Lab · Squirrel Hill", metadata:{duration:"~1.5 h"}, units:[
  {unitId:"u1",text:"Address: 5801 Forbes Ave, Squirrel Hill. About 15 min by bus from both of you.",itemType:"info"},
  {unitId:"u2",text:"Most recommended: dan dan noodles, mentioned in most reviews.",itemType:"menu"},
  {unitId:"u3",text:"Also popular: chili oil wontons. There is a vegetarian noodle option.",itemType:"menu"},
  {unitId:"u4",text:"Hours: 11:30–21:30, closed Tuesdays.",itemType:"info"},
  {unitId:"u7",text:"Price: most noodle bowls $12–16; dan dan noodles $14.",itemType:"info"},
  {unitId:"u5",text:"Weekend dinner waits are often 30–60 min; weekday lunch usually has no wait.",itemType:"info"},
  {unitId:"u6",text:"Parking: street parking only.",itemType:"info"}]});
add({id:"whalefall", kind:"event", sourceUrl:"https://movies.example.com/whalefall", title:"Whalefall · AMC Waterfront listing", metadata:{duration:"1 h 52 min", showtimes:[
  {label:"Wed Oct 28 · 7:10 pm",a:true,b:false},{label:"Fri Oct 30 · 9:40 pm",a:true,b:true},{label:"Sat Oct 31 · 1:30 pm",a:true,b:true},{label:"Sat Oct 31 · 4:15 pm",a:false,b:true}]}, units:[
  {unitId:"u1",text:"Synopsis: a young diver is swallowed by a sperm whale while searching for his father's remains, and has one hour of air to get out.",itemType:"info"},
  {unitId:"u2",text:"Runtime 1 h 52 min. Rated PG-13.",itemType:"info"},
  {unitId:"u3",text:"Trailer, 2 min 10 s, on the listing page.",itemType:"trailer"},
  {unitId:"u4",text:"Showtimes this week at AMC Waterfront: Wed 7:10 pm, Fri 9:40 pm, Sat 1:30 pm, Sat 4:15 pm.",itemType:"showtime"},
  {unitId:"u5",text:"Reviews single out the underwater sound design.",itemType:"info"}]});
add({id:"tomato-egg", kind:"video", sourceUrl:"https://tiktok.example.com/@homecook/video/tomato-egg-noodles", title:"Tomato egg noodles in 15 minutes", durationSec:58, metadata:{duration:"cook 15 min + eat ~30 min"}, units:[
  {unitId:"u1",start:0,end:6,text:"The 15-minute dinner I make every week."},
  {unitId:"u2",start:6,end:18,text:"Ingredients: 2 eggs, 2 tomatoes, noodles, scallion, soy sauce, a pinch of sugar, salt."},
  {unitId:"u3",start:18,end:32,text:"Scramble the eggs first and take them out, then cook the tomatoes until saucy."},
  {unitId:"u4",start:32,end:46,text:"Add the eggs back, season, and pour it over boiled noodles."},
  {unitId:"u5",start:46,end:58,text:"Prep 5 minutes, cook 10. Serves two. Follow for more."}]});
add({id:"smoking", kind:"article", sourceUrl:"https://health.example.com/articles/smoking-blood-vessels", title:"What smoking does to your blood vessels", units:[
  {unitId:"p1",paragraphIndex:1,text:"Smoking damages the inner lining of blood vessels and makes them stiffer over time."},
  {unitId:"p2",paragraphIndex:2,text:"(Fictional figure for demo) In the cited study, non-smokers had XX% fewer ruptured blood vessels than smokers."},
  {unitId:"p3",paragraphIndex:3,text:"Cutting down helps even before quitting completely; risk starts to fall within weeks."},
  {unitId:"p4",paragraphIndex:4,text:"Practical tips: replace cigarette breaks with a short walk, and tell a friend your goal."},
  {unitId:"p5",paragraphIndex:5,text:"A short history of tobacco advertising in the 1950s."}]});
add({id:"hybrid", kind:"article", sourceUrl:"https://work.example.com/blog/hybrid-vs-remote", title:"Hybrid vs. remote: what small teams learned", units:[
  {unitId:"p1",paragraphIndex:1,text:"Fully remote teams reported more focus time and fewer interruptions."},
  {unitId:"p2",paragraphIndex:2,text:"Hybrid teams said in-person days helped onboarding and fast decisions."},
  {unitId:"p3",paragraphIndex:3,text:"For teams under 10 people, the deciding factor was time-zone overlap, not office space."},
  {unitId:"p4",paragraphIndex:4,text:"Our office redesign: new standing desks and more plants."},
  {unitId:"p5",paragraphIndex:5,text:"Recommendation: one anchor day a week if most people live nearby; otherwise go remote with written decisions."}]});
add({id:"matcha", kind:"image", sourceUrl:"photo:la-prima-matcha", title:"Photo · iced matcha latte", metadata:{place:"La Prima Espresso, Strip District"}, units:[
  {unitId:"i1",text:"An iced matcha latte in a La Prima Espresso cup.",itemType:"photo"},
  {unitId:"i2",text:"Cup label reads 'matcha · vanilla'.",itemType:"photo"},
  {unitId:"i3",text:"Location tag: La Prima Espresso, 21st St, Strip District.",itemType:"place"},
  {unitId:"i4",text:"Background: menu board and pastry case.",itemType:"photo"}]});
add({id:"bookcase", kind:"video", sourceUrl:"https://video.example.com/watch?v=bookcase-5shelf", title:"How to assemble a 5-shelf bookcase", durationSec:540, metadata:{duration:"~90 min for two people"}, units:[
  {unitId:"u1",start:0,end:40,text:"Intro and a sponsor message."},
  {unitId:"u2",start:40,end:95,text:"Tools: a Phillips screwdriver, a hammer, and ideally a second person."},
  {unitId:"u3",start:95,end:260,text:"Steps 1–4: attach the side panels, insert shelf pins, add the fixed shelves."},
  {unitId:"u4",start:260,end:400,text:"Steps 5–7: nail on the back panel and check that it's square."},
  {unitId:"u5",start:400,end:480,text:"Anchor it to the wall with the included strap."},
  {unitId:"u6",start:480,end:540,text:"Total time: about 90 minutes for two people."}]});
add({id:"noodle-wait", kind:"thread", sourceUrl:"https://reddit.example.com/r/pittsburgh/comments/noodle_lab_wait", title:"Is Noodle Lab worth the weekend wait?", units:[
  {unitId:"c1",paragraphIndex:1,text:"OP: Planning to go Saturday. How bad is the line?"},
  {unitId:"c2",paragraphIndex:2,text:"We waited almost 2 hours last Saturday at 7 pm."},
  {unitId:"c3",paragraphIndex:3,text:"Weekday lunch: walked right in."},
  {unitId:"c4",paragraphIndex:4,text:"The dan dan noodles are great, but not two-hours great."},
  {unitId:"c5",paragraphIndex:5,text:"Unrelated, but parking on Murray Ave is a nightmare."}]});
add({id:"opt", kind:"thread", sourceUrl:"https://reddit.example.com/r/f1visa/comments/opt_changes_915", title:"OPT changes effective 9/15 — megathread (fictional details)", units:[
  {unitId:"c1",paragraphIndex:1,text:"(Fictional) Starting 9/15, employment updates go through a new online portal instead of email."},
  {unitId:"c2",paragraphIndex:2,text:"(Fictional) The reporting window is now 10 days instead of 14."},
  {unitId:"c3",paragraphIndex:3,text:"(Fictional) Applications filed before 9/15 follow the old process."},
  {unitId:"c4",paragraphIndex:4,text:"Ask your school's international office to confirm before acting."},
  {unitId:"c5",paragraphIndex:5,text:"Off-topic: meme thread link."}]});
add({id:"collab", kind:"video", sourceUrl:"https://www.youtube.com/watch?v=S-sYlFiGFv8", title:"Shared YouTube video (placeholder transcript)", durationSec:1080, units:[
  {unitId:"u1",start:0,end:60,text:"Intro: why most teams waste time in meetings."},
  {unitId:"u2",start:60,end:240,text:"Principle 1: write the decision down before the meeting, not after."},
  {unitId:"u3",start:240,end:420,text:"Principle 2: default to async updates; meet only to decide."},
  {unitId:"u4",start:420,end:600,text:"Sponsor segment."},
  {unitId:"u5",start:600,end:840,text:"Principle 3: one owner per decision; everyone else advises."},
  {unitId:"u6",start:840,end:1080,text:"Recap, and how to start next week."}]});
add({id:"hackathon", kind:"event", sourceUrl:"https://events.example.com/fall-hackathon", title:"Fall Hackathon 2026 · registration", metadata:{deadline:"Fri Oct 30 · 11:59 pm", remind:"Thu Oct 29 · 6:00 pm"}, units:[
  {unitId:"e1",text:"Registration closes Friday, Oct 30 at 11:59 pm.",itemType:"deadline"},
  {unitId:"e2",text:"Teams of 2–4; solo sign-ups get matched.",itemType:"info"},
  {unitId:"e3",text:"Steps: fill in the form, add a one-line idea, confirm by email.",itemType:"steps"},
  {unitId:"e4",text:"Event dates: Nov 14–15.",itemType:"info"},
  {unitId:"e5",text:"Gallery of past winners.",itemType:"info"}]});
add({id:"agenda2", kind:"article", sourceUrl:"https://docs.example.com/offsite-agenda-v2", title:"Team offsite agenda · v2", metadata:{previousTitle:"Team offsite agenda · v1"}, units:[
  {unitId:"p1",paragraphIndex:1,text:"Start time moved to 10:00 (was 9:00)."},
  {unitId:"p2",paragraphIndex:2,text:"Location changed to room 4401 (was the lounge)."},
  {unitId:"p3",paragraphIndex:3,text:"Lunch at 12:30, unchanged."},
  {unitId:"p4",paragraphIndex:4,text:"Afternoon: project demos, 2:00–4:00."}]});
add({id:"agenda1", kind:"article", sourceUrl:"https://docs.example.com/offsite-agenda-v1", title:"Team offsite agenda · v1", units:[
  {unitId:"p1",paragraphIndex:1,text:"Start at 9:00 in the lounge."},{unitId:"p2",paragraphIndex:2,text:"Lunch at 12:30."},{unitId:"p3",paragraphIndex:3,text:"Afternoon: project demos."}]});
add({id:"frisbee", kind:"video", sourceUrl:"https://video.example.com/watch?v=frisbee-fails&t=74", title:"Dogs vs. frisbees: 5 minutes of fails", durationSec:300, metadata:{creator:"Daily Dog Clips", published:"Sep 2026"}, units:[
  {unitId:"u1",start:0,end:30,text:"Intro montage."},
  {unitId:"u2",start:30,end:62,text:"A golden retriever overshoots the frisbee."},
  {unitId:"u3",start:62,end:88,text:"A corgi catches it, then falls into the pool."},
  {unitId:"u4",start:88,end:120,text:"Slow-motion replay of the pool jump."},
  {unitId:"u5",start:120,end:300,text:"More clips and the outro."}]});
add({id:"elevator", kind:"video", sourceUrl:"https://video.example.com/watch?v=the-last-elevator", title:"The Last Elevator · thriller short", durationSec:492, metadata:{creator:"Night Owl Shorts", published:"Oct 2026"}, units:[
  {unitId:"u1",start:0,end:70,text:"A night-shift guard notices the elevator stopping at a floor that isn't on the panel."},
  {unitId:"u2",start:70,end:210,text:"He rides it up and finds an office identical to his own, lit and empty."},
  {unitId:"u3",start:210,end:360,text:"On the security monitor he sees himself already sitting at that desk."},
  {unitId:"u4",start:360,end:492,text:"(Fictional) Ending: he realizes the man on the tape is him from the next night, and the doors close."}]});
add({id:"book", kind:"article", sourceUrl:"https://books.example.com/make-it-stick", title:"Make It Stick (Brown, Roediger & McDaniel, 2014)", units:[
  {unitId:"b1",paragraphIndex:1,text:"Core idea: retrieving what you learned works better than rereading it."},
  {unitId:"b2",paragraphIndex:2,text:"Spacing and mixing practice feel harder but last longer."},
  {unitId:"b3",paragraphIndex:3,text:"Struggling with a problem before seeing the answer improves learning."},
  {unitId:"b4",paragraphIndex:4,text:"Publisher information and editions."}]});
add({id:"bday", kind:"video", sourceUrl:"https://music.example.com/track/happy-birthday-jazz", title:"Happy Birthday · jazz piano", durationSec:150, units:[
  {unitId:"u1",start:0,end:150,text:"A jazz piano arrangement of Happy Birthday."}]});
add({id:"road", kind:"video", sourceUrl:"https://music.example.com/track/open-highway", title:"Open Highway · The Mock Band", durationSec:220, units:[
  {unitId:"u1",start:0,end:40,text:"Upbeat guitar intro."},{unitId:"u2",start:40,end:120,text:"Verse about leaving the city at dawn."},{unitId:"u3",start:120,end:220,text:"Chorus: windows down, nowhere to be."}]});
add({id:"stretch", kind:"video", sourceUrl:"https://video.example.com/watch?v=desk-stretch", title:"10-minute desk stretch routine", durationSec:600, units:[
  {unitId:"u1",start:0,end:120,text:"Neck rolls and side stretches."},{unitId:"u2",start:120,end:300,text:"Shoulder openers."},{unitId:"u3",start:300,end:480,text:"Seated back twists."},{unitId:"u4",start:480,end:600,text:"Wrist and hand stretches."}]});

const SCENARIOS = [
  {id:"S1", exp:"PROPOSE·activity", msg:"Let's go eat here", url:"https://maps.example.com/place/noodle-lab"},
  {id:"S2", exp:"PROPOSE·activity", note:"indirect", msg:"I want to see Whalefall", url:"https://movies.example.com/whalefall"},
  {id:"S3", exp:"PROPOSE·activity", note:"indirect", msg:"I want to eat this", url:"https://tiktok.example.com/@homecook/video/tomato-egg-noodles"},
  {id:"S4", exp:"REQUEST·activity", sec:"DELIVER·opinion", msg:"This article is right, so please smoke less from now on", url:"https://health.example.com/articles/smoking-blood-vessels"},
  {id:"S5", exp:"REQUEST·opinion", msg:"This one compares hybrid and remote. Which do you think fits our team?", url:"https://work.example.com/blog/hybrid-vs-remote"},
  {id:"S6", exp:"SUGGEST·activity", msg:"The matcha latte at La Prima with vanilla syrup is so good", photo:"photo:la-prima-matcha"},
  {id:"S7", exp:"COMMIT·activity", msg:"I'll help you put this bookcase together on Saturday", url:"https://video.example.com/watch?v=bookcase-5shelf"},
  {id:"S8", exp:"REFUSE·activity", msg:"I'll skip that place, this thread says the weekend wait is two hours", url:"https://reddit.example.com/r/pittsburgh/comments/noodle_lab_wait"},
  {id:"S9", exp:"DELIVER·information", msg:"Big OPT changes start 9/15 this year", url:"https://reddit.example.com/r/f1visa/comments/opt_changes_915"},
  {id:"S10", exp:"DELIVER·opinion", sec:"PROPOSE·activity", msg:"This video is right, we should work this way from now on", url:"https://www.youtube.com/watch?v=S-sYlFiGFv8"},
  {id:"S11", exp:"REMIND·information", msg:"Reminder: registration for this closes Friday", url:"https://events.example.com/fall-hackathon"},
  {id:"S12", exp:"AMEND·information", msg:"Sent the wrong one earlier, here's the new version", url:"https://docs.example.com/offsite-agenda-v2"},
  {id:"S13", exp:"EXPRESS·reaction", msg:"lol", url:"https://video.example.com/watch?v=frisbee-fails&t=74"},
  {id:"S14", exp:"EXPRESS·attitude", msg:"Thanks for recommending this book, it really changed how I think about learning", url:"https://books.example.com/make-it-stick"},
  {id:"S15", exp:"GREET", msg:"Happy birthday! 🎂 This one's for you", url:"https://music.example.com/track/happy-birthday-jazz"},
  {id:"S16", exp:"DECLARE", msg:"This is officially our road trip song", url:"https://music.example.com/track/open-highway"},
  {id:"S17", exp:"OTHER", msg:"", url:"https://video.example.com/watch?v=desk-stretch"},
  {id:"S1b", exp:"PROPOSE·activity", note:"indirect · pilot wording", msg:"We could go here sometime", url:"https://maps.example.com/place/noodle-lab"},
  {id:"S1c", exp:"PROPOSE·activity", note:"indirect", msg:"This place looks good", url:"https://maps.example.com/place/noodle-lab"},
  {id:"S18", exp:"EXPRESS·reaction", note:"spoiler risk", msg:"That ending though", url:"https://video.example.com/watch?v=the-last-elevator"},
  {id:"S19", exp:"SUGGEST·activity", note:"page can't be read", msg:"This place looks so good", url:"https://www.instagram.com/p/C9pilot-unreadable/"}
];

/* Mock calendar for this week (Oct 26 – Nov 1). a/b = free for A (you) / B. */
const SLOTS = [
  {label:"Wed Oct 28 · 12:00",a:false,b:true},{label:"Wed Oct 28 · 19:00",a:true,b:false},
  {label:"Thu Oct 29 · 12:00",a:true,b:true},{label:"Fri Oct 30 · 18:30",a:true,b:true},
  {label:"Sat Oct 31 · 12:00",a:true,b:true},{label:"Sat Oct 31 · 15:30",a:false,b:true},{label:"Sun Nov 1 · 11:00",a:true,b:false}];


/* Real links the study uses, read ahead of time (snapshots). Each entry lists every URL form that resolves to it.
   Links not listed here are read by the server (/api/content). */
const REAL = [
  { match:[/maps\.app\.goo\.gl\/UvzFnB7fk1VAWEyv5/, /google\.[a-z.]+\/maps\/place\/BAO/i, /0x8834f3c448e27f21/],
    content:{id:"bao-cmu", kind:"place", title:"BAO (CMU) · S Craig St", isMock:false, snapshot:"2026-10-27",
      metadata:{duration:"~1 h", rating:"4.2", reviews:"327"},
      units:[
        {unitId:"u1", itemType:"info", text:"Asian restaurant serving Taiwanese, Japanese, Korean and Chinese dishes."},
        {unitId:"u2", itemType:"info", text:"Address: 400 S Craig St, Pittsburgh, PA 15213."},
        {unitId:"u3", itemType:"info", text:"About 0.3 mi from CMU's main campus, roughly a 7-minute walk (straight-line estimate)."},
        {unitId:"u4", itemType:"info", text:"Google Maps rating 4.2 from 327 reviews."},
        {unitId:"u5", itemType:"info", text:"Open today; closes 9:30 PM (may have changed)."},
        {unitId:"u6", itemType:"menu", text:"Popular items in reviews: soup dumplings, pork and shrimp soup dumplings, fried pork buns, steamed pork bao, dim sum, handmade noodles, boba tea."},
        {unitId:"u7", itemType:"info", text:"Review themes: fresh handmade dumplings and noodles, large portions, clean and quick; one reviewer found service slow after ordering."},
        {unitId:"u8", itemType:"info", text:"Order online through Toast; phone (412) 687-7777."}
      ]}},
  { match:[/maps\.app\.goo\.gl\/3aMR29CX1f12KW9t7/, /google\.[a-z.]+\/maps\/place\/Chipotle/i, /0x8834f226a6ae0385/],
    content:{id:"chipotle-forbes", kind:"place", title:"Chipotle Mexican Grill · Forbes Ave", isMock:false, snapshot:"2026-10-27",
      metadata:{duration:"~30 min", rating:"3.0", reviews:"967"},
      units:[
        {unitId:"u1", itemType:"info", text:"Fast-casual Mexican chain: burritos, bowls and tacos; price level $."},
        {unitId:"u2", itemType:"info", text:"Address: 4611 Forbes Ave, Pittsburgh, PA 15213."},
        {unitId:"u3", itemType:"info", text:"About 0.25 mi from CMU's main campus, roughly a 5-minute walk (straight-line estimate)."},
        {unitId:"u4", itemType:"info", text:"Google Maps rating 3.0 from 967 reviews."},
        {unitId:"u5", itemType:"info", text:"Hours: 10:45 AM–11:00 PM every day (may have changed)."},
        {unitId:"u6", itemType:"menu", text:"Menu: burritos, burrito bowls, tacos and salads; reviewers mention the veggie burrito."},
        {unitId:"u7", itemType:"info", text:"Review themes: typical Chipotle quality; long lunch lines with few staff; several say portions got smaller; tables not always clean."},
        {unitId:"u8", itemType:"info", text:"Phone (412) 904-3716."}
      ]}},
  { match:[/youtu\.be\/N6FkmdL0Lg0/, /youtube\.com\/.*[?&]v=N6FkmdL0Lg0/, /youtube\.com\/shorts\/N6FkmdL0Lg0/],
    content:{id:"factory-claude", kind:"video", title:"How Factory is building autonomous software with Claude", isMock:false, snapshot:"2026-10-27",
      metadata:{creator:"Claude (YouTube)", published:"Oct 23, 2026"},
      units:[
        {unitId:"u1", start:0, end:19, text:"Intro: Factory builds Droids, AI coding agents for enterprise software work; CEO Matan Grinberg talks with Anthropic's Kai Gill."},
        {unitId:"u2", start:19, end:108, text:"Founding Factory: Grinberg's path from string theory research to starting the company."},
        {unitId:"u3", start:108, end:142, text:"Mission: bringing autonomy to software engineering."},
        {unitId:"u4", start:142, end:178, text:"Lessons from being too early to the market."},
        {unitId:"u5", start:178, end:249, text:"Droids and the 'dark factory' idea: software built with almost no human in the loop."},
        {unitId:"u6", start:249, end:298, text:"COBOL modernization: a legacy-code project that cut human effort by about 90%."},
        {unitId:"u7", start:298, end:329, text:"When Droids need frontier models for long-running tasks across large codebases."},
        {unitId:"u8", start:329, end:391, text:"What Opus enables: tasks that need less human oversight."},
        {unitId:"u9", start:391, end:431, text:"Shipping 300 things and rethinking which work matters."},
        {unitId:"u10", start:431, end:492, text:"The Anthropic partnership."},
        {unitId:"u11", start:492, end:571, text:"Barriers that still stand in the way of a fully autonomous software factory."},
        {unitId:"u12", start:571, end:631, text:"Advice for founders."}
      ]}},
  { match:[/maps\.app\.goo\.gl\/VK2DGG1AepVseuz29/, /speckled[+\-_ ]?egg/i],
    content:{id:"speckled-egg", kind:"place", title:"The Speckled Egg · Union Trust Building, Downtown", isMock:false, snapshot:"2026-10-26",
      metadata:{duration:"~1–1.5 h"},
      units:[
        {unitId:"u1", itemType:"info", text:"Breakfast, brunch and lunch cafe inside the Union Trust Building, 501 Grant Street, Downtown Pittsburgh."},
        {unitId:"u2", itemType:"info", text:"Kitchen hours 8 am–3 pm, Tuesday to Sunday; closed Mondays (may have changed)."},
        {unitId:"u3", itemType:"info", text:"Reservations are advised: weekend waits can reach about an hour; weekday mornings around 8 am are calmer."},
        {unitId:"u4", itemType:"menu", text:"Repeat favorite: the goat cheese omelet, made with eggs from local pasture-raised hens."},
        {unitId:"u5", itemType:"menu", text:"Also popular: buttermilk poppyseed pancakes, brown butter French toast, and the fried chicken biscuit."},
        {unitId:"u6", itemType:"menu", text:"Drinks: espresso drinks including a lavender latte and brown sugar latte, fresh juices, and a few cocktails."},
        {unitId:"u7", itemType:"info", text:"Bright, plant-filled space with seating under the building's rotunda; the entrance has no street sign, so go in through the building's main doors."},
        {unitId:"u8", itemType:"info", text:"Bar happy hour Wednesday to Friday, 4–7 pm (may have changed)."}
      ]}},
  { match:[/youtu\.be\/Z_k0hvdXYjM/, /youtube\.com\/.*[?&]v=Z_k0hvdXYjM/, /youtube\.com\/shorts\/Z_k0hvdXYjM/],
    content:{id:"zutomayo-akanesasu", kind:"music", title:"ZUTOMAYO · Akanesasu Koro MV", isMock:false, snapshot:"2026-10-26",
      metadata:{},
      units:[
        {unitId:"u1", itemType:"info", text:"Official music video for the song Akanesasu Koro by ZUTOMAYO (Zutto Mayonaka de Ii no ni)."},
        {unitId:"u2", itemType:"info", text:"Posted on ZUTOMAYO's official YouTube channel."},
        {unitId:"u3", itemType:"info", text:"ZUTOMAYO is a Japanese music project led by vocalist ACAne, known for animated music videos."},
        {unitId:"u4", itemType:"info", text:"The title uses akanesasu, a classical Japanese word associated with the red glow of the sky."}
      ]}},
  { match:[/morcillapittsburgh\.com/i, /google\.[a-z.]+\/maps\/place\/morcilla/i, /maps\.app\.goo\.gl\/(zFGBuMCuVicfvYBv7|hqfn6Bia7XoREYt8A)/],
    content:{id:"morcilla", kind:"place", title:"Morcilla · Spanish restaurant, Butler St", isMock:false, snapshot:"2026-10-26",
      metadata:{duration:"~1.5–2 h"},
      units:[
        {unitId:"u1", itemType:"info", text:"Spanish restaurant with a family-style menu focused on small plates, meant for sharing."},
        {unitId:"u2", itemType:"info", text:"Address: 3519 Butler Street, Pittsburgh, PA 15201."},
        {unitId:"u3", itemType:"info", text:"Hours: Tue–Thu 5–9 pm, Fri 5–10 pm, Sat 4–10 pm; closed Sunday and Monday."},
        {unitId:"u4", itemType:"info", text:"Reservations through the website; groups larger than 4 call (412) 652-9924."},
        {unitId:"u5", itemType:"menu", text:"Known for the chef's signature charcuterie program with a Spanish accent."},
        {unitId:"u6", itemType:"menu", text:"Dishes reviewers recommend: oxtail montadito, fried artichokes, grilled skate, oyster mushrooms, and a large chicken and rice plate."},
        {unitId:"u7", itemType:"menu", text:"Drinks: craft cocktails, Spanish wines and vermouth, and an extensive sherry list."},
        {unitId:"u8", itemType:"info", text:"Reviewers note portions are generous; one dessert was enough for two people."}
      ]}},
  { match:[/xhslink\.com\/o\/21GucG2CoIq/, /(xiaohongshu|rednote)\.com\/(discovery\/item|explore)\/6ae41930000000001901e400/],
    content:{id:"xhs-cos-bf", kind:"thread", title:"Cos 今年黑五折扣 · Xiaohongshu", isMock:false, snapshot:"2026-11-06",
      metadata:{creator:"杰西卡子", published:"Late Oct 2026", platform:"Xiaohongshu"},
      units:[
        {unitId:"u1", itemType:"info", text:"Xiaohongshu post titled 'Cos 今年黑五折扣' (COS Black Friday discount this year)."},
        {unitId:"u2", itemType:"info", text:"Post text: the author has wanted to buy this cashmere sweater for a long time, but it keeps being sold out."},
        {unitId:"u3", itemType:"info", text:"She wonders whether it will be back for the Black Friday sale, and worries COS will not restock it."},
        {unitId:"u4", itemType:"info", text:"The post image is a screenshot of the COS US website: Brushed Pure Cashmere Crew-Neck Cardigan, women's knitwear, $299."},
        {unitId:"u5", itemType:"info", text:"The product page marks this cardigan as 'Excluded from offer', even though the site shows a 10% off banner."},
        {unitId:"u6", itemType:"info", text:"Shown in blue; also offered in black and a gray-brown color."},
        {unitId:"u7", itemType:"info", text:"Sizes XS, S, M and L show a notify-me bell (sold out); only XL looks available."},
        {unitId:"u8", itemType:"comment", text:"A commenter says the cardigan can't really be washed; hers looked worse after dry cleaning, so missing it is no great loss."},
        {unitId:"u9", itemType:"comment", text:"Another commenter suggests a similar, newly released crew-neck at Aritzia that fit her better, though it is a wool-cashmere blend, not pure cashmere."},
        {unitId:"u10", itemType:"info", text:"About 390 likes and 79 comments. The post does not give Black Friday dates or the sale discount."}
      ]}}
];
