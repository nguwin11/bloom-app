// ══════════════════════════════════════════════════════════════
//  BLOOM — Health Coach
//  State, calculations, rendering, and setup wizard
// ══════════════════════════════════════════════════════════════

// ── STATE ──────────────────────────────────────────────────────
const STORAGE_KEY = 'bloom_v1';

let state = {
  profile: null,
  // profile shape:
  // { name, age, sex, weightKg, heightCm, activity, goal, units,
  //   calorieGoal, proteinGoal, carbGoal, fatGoal, trackCycle }
  cycle: null,
  // cycle shape: { lastPeriodStart, cycleLength }
  logs: {}
  // logs shape: { "YYYY-MM-DD": { meals:[...], sleep:{hours,quality}, period:{onPeriod,flow,symptoms:[]} } }
};

function loadState() {
  try { const s = localStorage.getItem(STORAGE_KEY); if (s) state = JSON.parse(s); }
  catch(e) { console.error('Load failed', e); }
}
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch(e) { console.error('Save failed', e); }
}

// ── DATE UTILS ─────────────────────────────────────────────────
function todayStr() { return new Date().toISOString().split('T')[0]; }

function formatLong(ds) {
  const [y,m,d] = ds.split('-').map(Number);
  return new Date(y,m-1,d).toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});
}
function formatShort(ds) {
  const [y,m,d] = ds.split('-').map(Number);
  return new Date(y,m-1,d).toLocaleDateString('en-US',{month:'short',day:'numeric'});
}
function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}
function getPastDays(n) {
  return Array.from({length:n},(_,i)=>{
    const d = new Date(); d.setDate(d.getDate()-(n-1-i));
    return d.toISOString().split('T')[0];
  });
}

// ── HEALTH CALCULATIONS ────────────────────────────────────────
function calcBMR(weightKg, heightCm, age, sex) {
  const base = 10*weightKg + 6.25*heightCm - 5*age;
  return sex === 'male' ? base + 5 : base - 161;
}
function calcTDEE(bmr, activity) {
  const f = { sedentary:1.2, light:1.375, moderate:1.55, active:1.725 };
  return bmr * (f[activity] || 1.375);
}
function calcCalorieGoal(tdee, goal) {
  if (goal === 'loss')  return Math.round(tdee - 500);
  if (goal === 'gain')  return Math.round(tdee + 300);
  return Math.round(tdee);
}
function calcMacroGoals(calorieGoal, weightKg, goal) {
  const lbs = weightKg * 2.205;
  const proteinFromWeight = Math.round(goal === 'gain' ? lbs * 0.9 : lbs * 0.7);
  const proteinFromCals   = Math.round(calorieGoal * 0.30 / 4);
  const protein = Math.max(proteinFromWeight, proteinFromCals);
  const fat     = Math.round(calorieGoal * 0.28 / 9);
  const carbs   = Math.round((calorieGoal - protein*4 - fat*9) / 4);
  return { protein, carbs: Math.max(carbs, 50), fat };
}

function displayWeight(kg, units) {
  if (units === 'metric') return `${Math.round(kg)} kg`;
  return `${Math.round(kg * 2.205)} lbs`;
}
function displayHeight(cm, units) {
  if (units === 'metric') return `${Math.round(cm)} cm`;
  const totalIn = cm / 2.54;
  const ft = Math.floor(totalIn / 12);
  const inch = Math.round(totalIn % 12);
  return `${ft}'${inch}"`;
}

// ── CYCLE CALCULATIONS ─────────────────────────────────────────
function getDayOfCycle() {
  if (!state.cycle?.lastPeriodStart) return null;
  const today = new Date();
  const [y,m,d] = state.cycle.lastPeriodStart.split('-').map(Number);
  const start = new Date(y,m-1,d);
  const diff = Math.floor((today - start) / (1000*60*60*24));
  const cycleLen = state.cycle.cycleLength || 28;
  return (diff % cycleLen) + 1;
}

function getCyclePhase(dayNum, cycleLen) {
  const len = cycleLen || 28;
  const ovDay = Math.round(len / 2);
  if (dayNum <= 5)           return 'menstrual';
  if (dayNum < ovDay - 1)    return 'follicular';
  if (dayNum <= ovDay + 1)   return 'ovulation';
  return 'luteal';
}

function getCyclePhaseInfo(phase) {
  const info = {
    menstrual: {
      emoji: '🌙', label: 'Menstrual Phase',
      banner: 'Your body is working hard — rest is your superpower right now.',
      insight: 'Estrogen and progesterone are at their lowest. Iron-rich foods like spinach, red meat, and lentils help replenish what your body is losing. Cravings for chocolate? That\'s your body asking for magnesium. Honour your need for rest.',
      tips: ['Eat iron-rich foods: red meat, spinach, lentils', 'Magnesium helps with cramps: dark chocolate, nuts, seeds', 'Light movement like walking or yoga feels best', 'Stay hydrated — your body loses fluids'],
      color: 'menstrual'
    },
    follicular: {
      emoji: '🌱', label: 'Follicular Phase',
      banner: 'Energy is building — a great time to set new goals!',
      insight: 'Estrogen is rising and so is your motivation. Your metabolism is slightly lower, so you may feel less hungry than usual. This is the best phase for starting new fitness challenges, trying new recipes, or tackling a big goal.',
      tips: ['Try lighter, fresh foods — salads, lean proteins, smoothies', 'Great time for higher-intensity workouts', 'Your mood and creativity are naturally higher', 'Good time to start new healthy habits'],
      color: 'follicular'
    },
    ovulation: {
      emoji: '✨', label: 'Ovulation Phase',
      banner: 'Peak energy! You\'re at your strongest today.',
      insight: 'Estrogen peaks and testosterone surges briefly. You have the most physical and mental energy right now. Your metabolism is at its highest — your body burns slightly more calories. A great day to push your workout or crush a big task.',
      tips: ['Your metabolism is highest — it\'s okay to eat a bit more', 'Perfect time for heavy lifting or intense cardio', 'You may notice higher confidence and social energy', 'Stay hydrated — your body temperature rises slightly'],
      color: 'ovulation'
    },
    luteal: {
      emoji: '🌸', label: 'Luteal Phase',
      banner: 'Your body needs a little extra care right now.',
      insight: 'Progesterone rises and your body burns 100–300 more calories per day than usual — so increased appetite is completely normal and not a sign of weakness. PMS symptoms are real and caused by hormone shifts. Complex carbs and magnesium-rich foods help smooth this phase.',
      tips: ['You burn 100–300 extra cals/day — a slightly higher intake is fine', 'Complex carbs help stabilise mood: oats, sweet potato, brown rice', 'Magnesium eases PMS: dark chocolate, pumpkin seeds, almonds', 'Reduce caffeine and alcohol if symptoms feel intense'],
      color: 'luteal'
    }
  };
  return info[phase] || info.follicular;
}

// ── SLEEP ANALYSIS ─────────────────────────────────────────────
function sleepImpact(hours, quality) {
  const h = parseFloat(hours);
  let msg = '';
  if (h < 5) {
    msg = `Only ${h} hours is tough on your body — cortisol spikes, hunger hormones (ghrelin) surge, and your brain's willpower centre weakens. You may crave high-calorie foods today. Try to sneak in a nap if you can.`;
  } else if (h < 6.5) {
    msg = `${h} hours is below ideal. Sleep debt increases stress hormones and makes fat loss harder. Your appetite may feel harder to manage today. Even a short nap can help restore some function.`;
  } else if (h <= 8) {
    msg = `${h} hours — solid! Your hunger hormones (leptin and ghrelin) are balanced, which means your appetite signals will be clearer and more trustworthy today. This is the sweet spot.`;
  } else if (h <= 9) {
    msg = `${h} hours of sleep — excellent! Deep sleep is when growth hormone is released, muscles repair, and memories consolidate. Your body is well-recovered and ready to go.`;
  } else {
    msg = `${h} hours is a lot! If this is a one-off recovery night, your body probably needed it. Consistently sleeping over 9 hours can sometimes signal fatigue or other factors worth noting.`;
  }
  const qualityNotes = {
    poor:  ' Your quality was poor — even with enough hours, broken or restless sleep reduces the restorative deep-sleep stages.',
    okay:  ' Quality was okay — some good rest in there. Limiting screens before bed and keeping a consistent schedule can help.',
    good:  ' Quality was good — your body got solid, restorative sleep.',
    great: ' Quality was great — you\'re fully restored. This is when the magic happens!'
  };
  return msg + (qualityNotes[quality] || '');
}

function qualityEmoji(quality) {
  return { poor:'😴', okay:'😐', good:'😊', great:'✨' }[quality] || '😊';
}

// ── CALORIE & MACRO CALCULATIONS ──────────────────────────────
function dayTotals(ds) {
  const meals = state.logs[ds]?.meals || [];
  return {
    calories: meals.reduce((s,m)=>s+(m.calories||0),0),
    protein:  meals.reduce((s,m)=>s+(m.protein||0),0),
    carbs:    meals.reduce((s,m)=>s+(m.carbs||0),0),
    fat:      meals.reduce((s,m)=>s+(m.fat||0),0),
    meals
  };
}

function streak() {
  let n = 0;
  for (let i=0; i<365; i++) {
    const d = new Date(); d.setDate(d.getDate()-i);
    const ds = d.toISOString().split('T')[0];
    if ((state.logs[ds]?.meals||[]).length > 0) n++;
    else break;
  }
  return n;
}

function consistencyScore(days) {
  const goal = state.profile.calorieGoal;
  const logged = days.filter(d=>(state.logs[d]?.meals||[]).length>0);
  if (logged.length < 2) return null;
  const cals = logged.map(d=>dayTotals(d).calories);
  const avgDev = cals.reduce((s,c)=>s+Math.abs(c-goal)/goal,0)/cals.length;
  return Math.max(0, Math.round(100 - avgDev*100));
}

function bodyImpact(deficit) {
  if (deficit > 750) return { emoji:'⚠️', title:'Very Large Deficit', color:'#F59E0B',
    msg:`You ate ${deficit} calories under your goal. While fat burning is happening, deficits this large can cause muscle loss, intense fatigue, and slow your metabolism. Not sustainable long term.` };
  if (deficit > 300) return { emoji:'🔥', title:'Solid Fat-Burning Zone', color:'#10B981',
    msg:`You ate ${deficit} calories under your goal — a healthy, sustainable deficit. Your body is efficiently using stored fat for energy without stressing your metabolism. Keep it up!` };
  if (deficit > 50) return { emoji:'✅', title:'Slight Deficit', color:'#10B981',
    msg:`You ate ${deficit} calories under your goal. Slow, steady progress — this is ideal for preserving muscle while gradually reducing body fat.` };
  if (deficit >= -100) return { emoji:'🎯', title:'Right On Target', color:'#3B82F6',
    msg:`You hit your calorie goal almost perfectly. Your body is in maintenance mode — ideal for muscle building (if training) or sustaining your current weight.` };
  if (deficit > -400) return { emoji:'📈', title:'Moderate Surplus', color:'#F59E0B',
    msg:`You ate ${Math.abs(deficit)} calories over your goal. Some will fuel muscle recovery if you trained today, but most will be stored as fat. One day is no big deal — just notice the pattern.` };
  return { emoji:'🚨', title:'Large Surplus', color:'#EF4444',
    msg:`You ate ${Math.abs(deficit)} calories over your goal. Your body is storing significant energy as fat today. One day won't derail you, but repeated large surpluses add up quickly. Be kind to yourself and refocus tomorrow.` };
}

function weeklyData(days) {
  const goal = state.profile.calorieGoal;
  const logged = days.filter(d=>(state.logs[d]?.meals||[]).length>0);
  if (logged.length === 0) return null;
  const cals = logged.map(d=>dayTotals(d).calories);
  const total = cals.reduce((s,c)=>s+c,0);
  const avg   = total / cals.length;
  const net   = total - (goal * logged.length);
  return {
    logged: logged.length,
    avg: Math.round(avg),
    net: Math.round(net),
    fatGrams: Math.round(net/7.7),
    score: consistencyScore(days)
  };
}

function personalInsights() {
  const past7 = getPastDays(7);
  const goal = state.profile.calorieGoal;
  const proteinGoal = state.profile.proteinGoal;
  const logged = past7.filter(d=>(state.logs[d]?.meals||[]).length>0);
  const insights = [];

  if (logged.length === 0) {
    insights.push({ type:'neutral', icon:'📝', title:'Start Logging',
      msg:'Log your meals for at least 3 days to unlock personalised insights about your body and patterns.' });
    return insights;
  }

  const score = consistencyScore(past7);
  if (score !== null) {
    if (score >= 80) insights.push({ type:'positive', icon:'🏆', title:'Excellent Consistency!',
      msg:`Your consistency score is ${score}/100 this week. Predictable intake optimises your metabolism and keeps energy stable throughout the day.` });
    else if (score >= 60) insights.push({ type:'neutral', icon:'📊', title:'Good Consistency',
      msg:`Consistency score: ${score}/100. You're doing well! Try to stay within 10% of your calorie goal each day for even better results.` });
    else insights.push({ type:'warning', icon:'⚡', title:'Inconsistent Pattern Detected',
      msg:`Consistency score: ${score}/100 this week. Large daily swings tell your body it's in feast-or-famine mode — on low days your metabolism slows, on high days the surplus is stored as fat. A consistent slight surplus is easier on your body than this pattern.` });
  }

  const tots = logged.map(d=>dayTotals(d));
  const avgProt = tots.reduce((s,t)=>s+t.protein,0)/tots.length;
  if (avgProt < proteinGoal*0.7) insights.push({ type:'warning', icon:'💪', title:'Low Protein Alert',
    msg:`Averaging ${Math.round(avgProt)}g protein vs your ${proteinGoal}g goal. In a calorie deficit, low protein means your body breaks down muscle for energy. Try eggs, chicken, Greek yogurt, cottage cheese, or a protein shake.` });
  else if (avgProt >= proteinGoal*0.9) insights.push({ type:'positive', icon:'💪', title:'Great Protein Intake!',
    msg:`Averaging ${Math.round(avgProt)}g protein — right on target! High protein keeps you full, preserves muscle, and burns the most calories just to digest it.` });

  if (logged.length >= 4) {
    const half = Math.floor(logged.length/2);
    const firstAvg  = logged.slice(0,half).map(d=>dayTotals(d).calories).reduce((s,c)=>s+c,0)/half;
    const secondAvg = logged.slice(half).map(d=>dayTotals(d).calories).reduce((s,c)=>s+c,0)/(logged.length-half);
    const diff = secondAvg - firstAvg;
    if (diff < -150) insights.push({ type:'positive', icon:'📉', title:'Improving Trend',
      msg:`You're eating ${Math.abs(Math.round(diff))} fewer calories on average recently. Great momentum — you're building consistency!` });
    else if (diff > 150) insights.push({ type:'warning', icon:'📈', title:'Rising Calorie Trend',
      msg:`You're eating ${Math.round(diff)} more calories on average recently. Worth keeping an eye on to stay aligned with your goal.` });
  }

  // Sleep insight
  const sleepDays = past7.filter(d=>state.logs[d]?.sleep?.hours);
  if (sleepDays.length >= 3) {
    const avgSleep = sleepDays.reduce((s,d)=>s+(state.logs[d].sleep.hours||0),0)/sleepDays.length;
    if (avgSleep < 6.5) insights.push({ type:'warning', icon:'😴', title:'Low Average Sleep',
      msg:`You're averaging ${avgSleep.toFixed(1)} hours of sleep this week. Chronic sleep deprivation increases hunger hormones by up to 24% and makes fat loss significantly harder. Prioritising sleep is one of the highest-leverage health changes you can make.` });
    else if (avgSleep >= 7.5) insights.push({ type:'positive', icon:'😊', title:'Great Sleep Habits!',
      msg:`Averaging ${avgSleep.toFixed(1)} hours — excellent! Your hunger hormones are well-regulated, your muscles recover faster, and your willpower stays strong. Sleep is your secret weapon.` });
  }

  const s = streak();
  if (s >= 5) insights.push({ type:'positive', icon:'🔥', title:`${s}-Day Logging Streak!`,
    msg:`You've logged your meals ${s} days in a row. Consistent tracking is the single strongest predictor of reaching nutrition goals. You're building a real habit!` });

  return insights;
}

// ── NAVIGATION ─────────────────────────────────────────────────
let currentPage = 'today';
function showPage(page) {
  currentPage = page;
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n=>n.classList.remove('active'));
  document.getElementById(`page-${page}`)?.classList.add('active');
  document.querySelector(`[data-page="${page}"]`)?.classList.add('active');
  if (page==='today')    renderToday();
  if (page==='history')  renderHistory();
  if (page==='insights') renderInsights();
  if (page==='profile')  renderProfile();
}

// ── SVG MACRO RING ─────────────────────────────────────────────
function macroRing(label, current, goal, color) {
  const R = 40, C = 2*Math.PI*R;
  const pct = goal>0 ? Math.min(current/goal,1) : 0;
  const offset = C*(1-pct);
  const isOver = current>goal && goal>0;
  const col = isOver ? '#EF4444' : color;
  return `
    <div class="macro-ring">
      <svg viewBox="0 0 100 100" width="84" height="84">
        <circle cx="50" cy="50" r="${R}" fill="none" stroke="#EAE4DC" stroke-width="8"/>
        <circle cx="50" cy="50" r="${R}" fill="none" stroke="${col}" stroke-width="8"
          stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${offset}"
          transform="rotate(-90 50 50)"/>
        <text x="50" y="47" text-anchor="middle" font-size="14" font-weight="800" fill="#2C2420">${current}g</text>
        <text x="50" y="60" text-anchor="middle" font-size="10" fill="#9C8F88">${Math.round(pct*100)}%</text>
      </svg>
      <div class="macro-label">${label}</div>
      <div class="macro-goal">Goal: ${goal}g</div>
    </div>`;
}

// ── Meal type definitions ──────────────────────────────────────
const MEAL_TYPES = [
  { key: 'breakfast', label: 'Breakfast', icon: '🌅' },
  { key: 'lunch',     label: 'Lunch',     icon: '☀️'  },
  { key: 'dinner',    label: 'Dinner',    icon: '🌙'  },
  { key: 'snacks',    label: 'Snacks',    icon: '🍎'  },
];

// ══════════════════════════════════════════════════════════════
//  TODAY CHECKLIST
// ══════════════════════════════════════════════════════════════
function buildTodayChecklist(ds) {
  const tot    = dayTotals(ds);
  const p      = state.profile;
  const log    = state.logs[ds] || {};
  const past7  = getPastDays(7);
  const checks = log.actionChecks || {};

  // ── Smart suggestions only — generated from previous day patterns
  const smartItems = [];

  // Low protein trend
  const proteinDays = past7.slice(0,-1).filter(d => (state.logs[d]?.meals||[]).length > 0);
  if (proteinDays.length >= 2) {
    const avgProt = proteinDays.reduce((s,d) => s + dayTotals(d).protein, 0) / proteinDays.length;
    if (avgProt < p.proteinGoal * 0.8) {
      smartItems.push({
        key: 'boost-protein',
        label: 'Add a protein source to every meal',
        detail: `Avg ${Math.round(avgProt)}g recently — goal is ${p.proteinGoal}g`,
        done: checks['boost-protein'] || tot.protein >= p.proteinGoal
      });
    }
  }

  // Over-eating trend
  const overDays = past7.slice(0,-1).filter(d => {
    const t = dayTotals(d);
    return t.meals.length > 0 && t.calories > p.calorieGoal * 1.12;
  });
  if (overDays.length >= 2) {
    smartItems.push({
      key: 'mindful-portions',
      label: 'Keep portions in check today',
      detail: `Over goal ${overDays.length} of last 6 days`,
      done: checks['mindful-portions'] || (tot.calories > 0 && tot.calories <= p.calorieGoal)
    });
  }

  // Low sleep trend
  const sleepDays = past7.filter(d => state.logs[d]?.sleep?.hours);
  if (sleepDays.length >= 3) {
    const avgSleep = sleepDays.reduce((s,d) => s + state.logs[d].sleep.hours, 0) / sleepDays.length;
    if (avgSleep < 7) {
      smartItems.push({
        key: 'early-bedtime',
        label: 'Aim for 7+ hours sleep tonight',
        detail: `Avg ${avgSleep.toFixed(1)}h recently — try an earlier bedtime`,
        done: checks['early-bedtime'] || (log.sleep?.hours >= 7)
      });
    }
  }

  // Cycle-phase specific suggestion
  if (p.trackCycle && state.cycle?.lastPeriodStart) {
    const dayNum = getDayOfCycle();
    if (dayNum) {
      const phase = getCyclePhase(dayNum, state.cycle.cycleLength);
      const suggestions = {
        menstrual:  { key:'phase-iron',   label:'Include an iron-rich food today',      detail:'Spinach, lentils, or red meat help restore iron during your period' },
        follicular: { key:'phase-energy', label:'Take advantage of your energy peak',   detail:'Follicular phase — metabolism is efficient, great day for a workout' },
        ovulation:  { key:'phase-hydrate',label:'Stay extra hydrated today',            detail:'Body temp rises slightly at ovulation — hydration keeps energy stable' },
        luteal:     { key:'phase-carbs',  label:'Choose complex carbs over simple ones',detail:'Stabilises mood and reduces cravings in the luteal phase' },
      };
      const s = suggestions[phase];
      if (s) {
        smartItems.push({ ...s, done: checks[s.key] });
      }
    }
  }

  // Under-eating trend (below 80% of goal for 2+ days)
  const underDays = past7.slice(0,-1).filter(d => {
    const t = dayTotals(d);
    return t.meals.length > 0 && t.calories < p.calorieGoal * 0.8;
  });
  if (underDays.length >= 2) {
    smartItems.push({
      key: 'hit-goal',
      label: 'Hit your full calorie goal today',
      detail: `Under 80% of goal for ${underDays.length} recent days — undereating can slow metabolism`,
      done: checks['hit-goal'] || (tot.calories >= p.calorieGoal * 0.85)
    });
  }

  if (smartItems.length === 0) return '';

  const doneCount  = smartItems.filter(i => i.done).length;
  const totalCount = smartItems.length;
  const pct        = Math.round(doneCount / totalCount * 100);
  const allDone    = doneCount === totalCount;

  const renderItem = item => `
    <div class="checklist-item ${item.done ? 'done' : ''}" ${!item.done ? `onclick="toggleActionCheck('${ds}','${item.key}')"` : ''}>
      <div class="checklist-check ${item.done ? 'checked' : ''}">
        ${item.done ? '✓' : ''}
      </div>
      <div class="checklist-text">
        <div class="checklist-label">${item.label}</div>
        ${item.detail && !item.done ? `<div class="checklist-detail">${item.detail}</div>` : ''}
      </div>
      ${!item.done ? '<div class="checklist-tap">tap to mark</div>' : ''}
    </div>`;

  return `
    <div class="section-header" style="margin-bottom:8px">
      <h2>Today's Focus</h2>
      <div class="checklist-progress-label">${doneCount}/${totalCount} ${allDone ? '🎉' : ''}</div>
    </div>
    <div class="card checklist-card">
      <div class="checklist-bar-track">
        <div class="checklist-bar-fill${allDone?' complete':''}" style="width:${pct}%"></div>
      </div>
      ${allDone ? '<div class="checklist-all-done">All done today — you\'re on a roll! 🌟</div>' : ''}
      <div class="checklist-group">
        ${smartItems.map(renderItem).join('')}
      </div>
    </div>`;
}

function toggleActionCheck(ds, key) {
  if (!state.logs[ds]) state.logs[ds] = {};
  if (!state.logs[ds].actionChecks) state.logs[ds].actionChecks = {};
  state.logs[ds].actionChecks[key] = !state.logs[ds].actionChecks[key];
  saveState();
  renderToday();
}

// ══════════════════════════════════════════════════════════════
//  RENDER: TODAY
// ══════════════════════════════════════════════════════════════
function renderToday() {
  const ds  = todayStr();
  const tot = dayTotals(ds);
  const p   = state.profile;
  const rem = p.calorieGoal - tot.calories;
  const s   = streak();
  const todaySleep  = state.logs[ds]?.sleep;
  const todayPeriod = state.logs[ds]?.period;

  // ── Top-right sleep / cycle action buttons
  const sleepLabel = todaySleep ? `${todaySleep.hours}h Sleep` : '+ Sleep';
  const sleepActionBtn = `
    <button class="header-action-btn sleep-action ${todaySleep?'logged':''}" onclick="openLogSleep('${ds}')">
      ${sleepLabel}
    </button>`;
  const cycleActionBtn = p.trackCycle ? `
    <button class="header-action-btn period-action ${todayPeriod?'logged':''}" onclick="openLogPeriod('${ds}')">
      ${todayPeriod ? 'Cycle' : '+ Cycle'}
    </button>` : '';

  // ── Cycle phase banner
  let phaseBanner = '';
  if (p.trackCycle && state.cycle?.lastPeriodStart) {
    const dayNum = getDayOfCycle();
    if (dayNum) {
      const phase = getCyclePhase(dayNum, state.cycle.cycleLength);
      const info  = getCyclePhaseInfo(phase);
      phaseBanner = `
        <div class="phase-banner ${info.color}">
          <div class="phase-banner-emoji">${info.emoji}</div>
          <div>
            <div class="phase-banner-title">${info.label} · Day ${dayNum}</div>
            <div class="phase-banner-msg">${info.banner}</div>
          </div>
        </div>`;
    }
  }

  // ── Meal sections: Breakfast / Lunch / Dinner / Snacks
  const allMeals = state.logs[ds]?.meals || [];
  const mealSectionsHtml = MEAL_TYPES.map(mt => {
    const items = allMeals
      .map((m, i) => ({...m, idx: i}))
      .filter(m => (m.type || 'breakfast') === mt.key);
    const sectionCals = items.reduce((s,m)=>s+(m.calories||0),0);
    const itemsHtml = items.length === 0
      ? `<div class="meal-section-empty">Nothing logged yet</div>`
      : items.map(m => `
          <div class="meal-card card">
            <div class="meal-info">
              <div class="meal-name">${esc(m.name||mt.label)}</div>
              <div class="meal-macros">
                <span class="macro-badge protein">${m.protein||0}g P</span>
                <span class="macro-badge carbs">${m.carbs||0}g C</span>
                <span class="macro-badge fat">${m.fat||0}g F</span>
              </div>
            </div>
            <div class="meal-right">
              <div class="meal-calories">${m.calories||0}</div>
              <div class="meal-cal-label">kcal</div>
              <button class="btn-delete" onclick="deleteMeal('${ds}',${m.idx})">×</button>
            </div>
          </div>`).join('');
    return `
      <div class="meal-section">
        <div class="meal-section-header">
          <div class="meal-section-title">
            ${mt.label}
            ${sectionCals > 0 ? `<span class="meal-section-cals">${sectionCals} kcal</span>` : ''}
          </div>
          <button class="btn-add" onclick="openLogMeal('${ds}','${mt.key}')">Add</button>
        </div>
        ${itemsHtml}
      </div>`;
  }).join('');

  // ── Sleep card
  let sleepCard = '';
  if (todaySleep) {
    const msg = sleepImpact(todaySleep.hours, todaySleep.quality);
    sleepCard = `
      <div class="section-header" style="margin-top:4px">
        <h2>Last Night's Sleep</h2>
        <button class="btn-delete" onclick="deleteSleep('${ds}')" title="Remove">×</button>
      </div>
      <div class="card sleep-card">
        <div class="sleep-summary">
          <div class="sleep-hours-big">${todaySleep.hours}h</div>
          <div class="sleep-quality-badge">${qualityEmoji(todaySleep.quality)} ${todaySleep.quality.charAt(0).toUpperCase()+todaySleep.quality.slice(1)}</div>
        </div>
        <div class="sleep-impact">${msg}</div>
      </div>`;
  }

  document.getElementById('page-today').innerHTML = `
    <div class="today-header">
      <div>
        <div class="greeting">${greeting()}${p.name ? ', '+esc(p.name) : ''}.</div>
        <div class="today-date">${formatLong(ds)}${s>0 ? ` · 🔥 ${s} day${s!==1?'s':''}` : ''}</div>
      </div>
      <div class="today-header-actions">
        ${sleepActionBtn}${cycleActionBtn}
      </div>
    </div>

    ${phaseBanner}

    <div class="calorie-card card">
      <div class="calorie-main">
        <div class="calorie-number ${rem<0?'over':''}">${Math.abs(rem)}</div>
        <div class="calorie-label">${rem<0 ? 'calories over your goal' : 'calories remaining today'}</div>
      </div>
      <div class="calorie-row">
        <div class="calorie-stat">
          <div class="calorie-stat-value">${tot.calories}</div>
          <div class="calorie-stat-label">Eaten</div>
        </div>
        <div class="calorie-divider">−</div>
        <div class="calorie-stat">
          <div class="calorie-stat-value">${p.calorieGoal}</div>
          <div class="calorie-stat-label">Goal</div>
        </div>
      </div>
      <div class="cal-bar-track">
        <div class="cal-bar-fill ${rem<0?'over':''}" style="width:${Math.min(tot.calories/p.calorieGoal*100,100)}%"></div>
      </div>
    </div>

    <div class="macros-grid">
      ${macroRing('Protein', tot.protein, p.proteinGoal, '#7B8FA1')}
      ${macroRing('Carbs',   tot.carbs,   p.carbGoal,    '#C4956A')}
      ${macroRing('Fat',     tot.fat,     p.fatGoal,     '#B87D8A')}
    </div>

    <div class="meal-log-container">
      <div class="meal-log-header"><h2>Meal Log</h2></div>
      <div class="meal-log-card">
        ${mealSectionsHtml}
      </div>
    </div>
    ${buildTodayChecklist(ds)}
    ${sleepCard}`;
}

// ══════════════════════════════════════════════════════════════
//  RENDER: HISTORY
// ══════════════════════════════════════════════════════════════
function renderHistory() {
  const today  = new Date();
  const year   = today.getFullYear();
  const month  = today.getMonth();
  const ds_today  = todayStr();
  const daysInMonth = new Date(year,month+1,0).getDate();
  const firstDay    = new Date(year,month,1).getDay();
  const monthName   = today.toLocaleDateString('en-US',{month:'long',year:'numeric'});

  const dayHeaders = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
    .map(d=>`<div class="cal-day-header">${d}</div>`).join('');

  let cells = Array(firstDay).fill('<div class="cal-cell empty"></div>').join('');
  for (let d=1; d<=daysInMonth; d++) {
    const ds = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const tot     = dayTotals(ds);
    const hasLog  = tot.meals.length > 0;
    const hasSleep = !!state.logs[ds]?.sleep?.hours;
    const hasPeriod = state.logs[ds]?.period?.onPeriod;
    const isToday = ds === ds_today;

    let statusClass = '', dots = '';
    if (hasLog) {
      const r = tot.calories / state.profile.calorieGoal;
      statusClass = r>=0.85&&r<=1.15 ? 'on-target' : r>=0.7&&r<=1.3 ? 'close' : 'off-track';
      dots += `<div class="cal-dot ${statusClass}"></div>`;
    }
    if (hasSleep)  dots += `<div class="cal-dot sleep-dot"></div>`;
    if (hasPeriod) dots += `<div class="cal-dot period-dot"></div>`;

    cells += `<div class="cal-cell${hasLog?' has-log '+statusClass:''}${isToday?' today':''}" onclick="showDayDetail('${ds}')">
      <span class="cal-num">${d}</span>
      ${dots ? `<div class="cal-dots-row">${dots}</div>` : ''}
    </div>`;
  }

  const recentDays = getPastDays(21).reverse()
    .filter(d=>state.logs[d] && (
      (state.logs[d].meals||[]).length > 0 ||
      state.logs[d].sleep ||
      state.logs[d].period
    ));

  document.getElementById('page-history').innerHTML = `
    <div class="page-header"><h1>History</h1></div>

    <div class="card">
      <div class="month-header">${monthName}</div>
      <div class="calendar-legend">
        <span class="legend-item"><span class="legend-dot on-target"></span> On target</span>
        <span class="legend-item"><span class="legend-dot close"></span> Close</span>
        <span class="legend-item"><span class="legend-dot off-track"></span> Off track</span>
        <span class="legend-item"><span class="legend-dot sleep-dot-legend"></span> Sleep</span>
        ${state.profile.trackCycle ? `<span class="legend-item"><span class="legend-dot period-dot-legend"></span> Period</span>` : ''}
      </div>
      <div class="calendar-grid">${dayHeaders}${cells}</div>
    </div>

    <div class="section-header" style="margin-top:20px;margin-bottom:10px;"><h2>Recent Days</h2></div>

    ${recentDays.length===0 ? `
      <div class="empty-state">
        <div class="empty-icon">📅</div>
        <div class="empty-text">No history yet</div>
        <div class="empty-subtext">Your logged days will appear here</div>
      </div>` :
      recentDays.map(ds=>{
        const tot  = dayTotals(ds);
        const diff = tot.calories - state.profile.calorieGoal;
        const hasMeals  = tot.meals.length > 0;
        const hasSleep  = !!state.logs[ds]?.sleep?.hours;
        const hasPeriod = state.logs[ds]?.period?.onPeriod;
        const subParts  = [];
        if (hasMeals)  subParts.push(`${tot.meals.length} meal${tot.meals.length!==1?'s':''}`);
        if (hasSleep)  subParts.push(`😴 ${state.logs[ds].sleep.hours}h`);
        if (hasPeriod) subParts.push('🌸 Period');
        return `
          <div class="card history-day-card" onclick="showDayDetail('${ds}')">
            <div class="history-day-info">
              <div class="history-day-date">${ds===ds_today?'Today':formatShort(ds)}</div>
              <div class="history-day-sub">${subParts.join(' · ')}</div>
            </div>
            ${hasMeals ? `
            <div class="history-day-macros">
              <span class="macro-badge protein">${tot.protein}g P</span>
            </div>
            <div class="history-day-cals">
              <div class="history-cals-num">${tot.calories}</div>
              <div class="history-cals-diff ${diff>0?'over':'under'}">${diff>0?'+':''}${diff}</div>
            </div>` : ''}
          </div>`;
      }).join('')
    }`;
}

// ══════════════════════════════════════════════════════════════
//  RENDER: INSIGHTS  (Daily | Weekly | Monthly | 3 Months)
// ══════════════════════════════════════════════════════════════
let currentInsightTab = 'daily';

function renderInsights() {
  document.getElementById('page-insights').innerHTML = `
    <div class="page-header"><h1>Insights</h1></div>
    <div class="insight-tabs">
      <button class="insight-tab${currentInsightTab==='daily'?' active':''}"   onclick="switchInsightTab('daily')">Daily</button>
      <button class="insight-tab${currentInsightTab==='weekly'?' active':''}"  onclick="switchInsightTab('weekly')">Weekly</button>
      <button class="insight-tab${currentInsightTab==='monthly'?' active':''}" onclick="switchInsightTab('monthly')">Monthly</button>
      <button class="insight-tab${currentInsightTab==='3months'?' active':''}" onclick="switchInsightTab('3months')">3 Months</button>
    </div>
    <div id="insight-content"></div>`;
  renderInsightContent();
}

function switchInsightTab(tab) {
  currentInsightTab = tab;
  document.querySelectorAll('.insight-tab').forEach(b => {
    b.classList.toggle('active', b.textContent.trim().toLowerCase().replace(' ','') === tab || b.getAttribute('onclick').includes("'"+tab+"'"));
  });
  renderInsightContent();
}

function renderInsightContent() {
  const el = document.getElementById('insight-content');
  if (!el) return;
  if (currentInsightTab === 'daily')   el.innerHTML = buildDailyInsights();
  if (currentInsightTab === 'weekly')  el.innerHTML = buildWeeklyInsights();
  if (currentInsightTab === 'monthly') el.innerHTML = buildMonthlyInsights();
  if (currentInsightTab === '3months') el.innerHTML = buildThreeMonthInsights();
}

// ── Helper: aggregate data for a given month ──────────────────
function getMonthData(year, month) {
  // month is 0-based
  const daysInMonth = new Date(year, month+1, 0).getDate();
  let totalCals = 0, loggedDays = 0, totalSleepHours = 0, sleepDays = 0;
  let totalProtein = 0, totalCarbs = 0, totalFat = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const tot = dayTotals(ds);
    if (tot.meals.length > 0) {
      totalCals    += tot.calories;
      totalProtein += tot.protein;
      totalCarbs   += tot.carbs;
      totalFat     += tot.fat;
      loggedDays++;
    }
    if (state.logs[ds]?.sleep?.hours) {
      totalSleepHours += state.logs[ds].sleep.hours;
      sleepDays++;
    }
  }
  const goal = state.profile.calorieGoal;
  const avgCals    = loggedDays > 0 ? Math.round(totalCals / loggedDays) : 0;
  const avgProtein = loggedDays > 0 ? Math.round(totalProtein / loggedDays) : 0;
  const avgSleep   = sleepDays  > 0 ? (totalSleepHours / sleepDays).toFixed(1) : null;
  const netBalance = loggedDays > 0 ? Math.round(totalCals - goal * loggedDays) : 0;
  let consistency = null;
  if (loggedDays >= 3) {
    const days = [];
    for (let d = 1; d <= daysInMonth; d++) {
      days.push(`${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`);
    }
    consistency = consistencyScore(days);
  }
  return { avgCals, avgProtein, avgSleep, netBalance, loggedDays, daysInMonth, consistency };
}

// ── DAILY INSIGHTS ────────────────────────────────────────────
function buildDailyInsights() {
  const ds     = todayStr();
  const tot    = dayTotals(ds);
  const goal   = state.profile.calorieGoal;
  const deficit = goal - tot.calories;
  const past7   = getPastDays(7);

  // What's happening today
  let nutritionBlock;
  if (tot.meals.length > 0) {
    const imp = bodyImpact(deficit);
    nutritionBlock = `
      <div class="card impact-card" style="border-left-color:${imp.color}">
        <div class="impact-header">
          <span class="impact-emoji">${imp.emoji}</span>
          <span class="impact-title">${imp.title}</span>
        </div>
        <p class="impact-message">${imp.msg}</p>
        <div class="impact-science">
          <div>
            <div class="science-label">Today's Balance</div>
            <div class="science-value ${deficit>=0?'pos':'neg'}">${deficit>=0?'−':'+'}${Math.abs(deficit)} kcal</div>
          </div>
          ${Math.abs(deficit)>0?`<div>
            <div class="science-label">Est. Fat ${deficit>=0?'Burned':'Stored'}</div>
            <div class="science-value">${(Math.abs(deficit)/7700*1000).toFixed(1)}g</div>
          </div>`:''}
        </div>
      </div>`;
  } else {
    nutritionBlock = `
      <div class="card impact-card">
        <div class="impact-header"><span class="impact-emoji">📝</span><span class="impact-title">No meals logged yet</span></div>
        <p class="impact-message">Log today's meals to see what's happening in your body right now.</p>
      </div>`;
  }

  // Sleep
  let sleepBlock = '';
  const recentSleep = past7.find(d => state.logs[d]?.sleep?.hours);
  if (recentSleep) {
    const sl = state.logs[recentSleep].sleep;
    const msg = sleepImpact(sl.hours, sl.quality);
    const lbl = recentSleep === ds ? 'Last Night' : `Sleep — ${formatShort(recentSleep)}`;
    sleepBlock = `
      <div class="section-title">Sleep Impact</div>
      <div class="card impact-card" style="border-left-color:var(--sleep)">
        <div class="impact-header">
          <span class="impact-emoji">${qualityEmoji(sl.quality)}</span>
          <span class="impact-title">${sl.hours}h · ${lbl}</span>
        </div>
        <p class="impact-message">${msg}</p>
      </div>`;
  }

  // Cycle phase
  let cycleBlock = '';
  if (state.profile.trackCycle && state.cycle?.lastPeriodStart) {
    const dayNum = getDayOfCycle();
    if (dayNum) {
      const phase = getCyclePhase(dayNum, state.cycle.cycleLength);
      const info  = getCyclePhaseInfo(phase);
      cycleBlock = `
        <div class="section-title">Your Cycle · Day ${dayNum}</div>
        <div class="card impact-card" style="border-left-color:var(--period)">
          <div class="impact-header">
            <span class="impact-emoji">${info.emoji}</span>
            <span class="impact-title">${info.label}</span>
          </div>
          <p class="impact-message">${info.insight}</p>
        </div>`;
    }
  }

  // Action plan
  const actions = [];
  if (tot.meals.length > 0) {
    if (deficit > 200) {
      actions.push({ icon: '🥗', title: 'Hit your calorie goal', tip: `You still have ${deficit} kcal left. Have a balanced snack or add more to your next meal — skipping calories makes tomorrow harder.` });
    } else if (deficit < -200) {
      actions.push({ icon: '💧', title: 'Stay hydrated', tip: `You\'re over your goal today. Drink water and keep dinner lighter to balance it out.` });
    } else {
      actions.push({ icon: '✅', title: 'On track!', tip: 'Great balance today. Keep it up with a consistent dinner.' });
    }
    const proteinLeft = state.profile.proteinGoal - tot.protein;
    if (proteinLeft > 30) {
      actions.push({ icon: '🥩', title: `Protein: ${proteinLeft}g still to go`, tip: 'Add a protein-rich snack or make your next meal high-protein. Hitting your protein target is the #1 lever for muscle retention and satiety.' });
    }
  } else {
    actions.push({ icon: '🌅', title: 'Start logging', tip: 'Log your meals to unlock your full daily insights and action plan.' });
  }
  if (!recentSleep) {
    actions.push({ icon: '😴', title: 'Log your sleep', tip: 'Tap the 😴 Sleep button at the top of Today to track last night — sleep data unlocks recovery and hunger hormone insights.' });
  } else if (state.logs[recentSleep].sleep.hours < 7) {
    actions.push({ icon: '🛏️', title: 'Prioritise sleep tonight', tip: `You got ${state.logs[recentSleep].sleep.hours}h last night. Aim for 7–9h: poor sleep raises ghrelin (hunger hormone) by up to 24%.` });
  }
  if (state.profile.trackCycle && state.cycle?.lastPeriodStart) {
    const dayNum = getDayOfCycle();
    if (dayNum) {
      const phase = getCyclePhase(dayNum, state.cycle.cycleLength);
      const info  = getCyclePhaseInfo(phase);
      if (info.tips?.length) {
        actions.push({ icon: info.emoji, title: `${info.label} tip`, tip: info.tips[0] });
      }
    }
  }

  const actionsHtml = actions.map(a => `
    <div class="action-card">
      <div class="action-card-title">${a.icon} ${a.title}</div>
      <p class="impact-message" style="margin:0;font-size:13px">${a.tip}</p>
    </div>`).join('');

  return `
    <div class="section-title">Today's Body Impact</div>
    ${nutritionBlock}
    ${sleepBlock}
    ${cycleBlock}
    <div class="section-title">Today's Action Plan</div>
    ${actionsHtml}`;
}

// ── WEEKLY INSIGHTS ───────────────────────────────────────────
function buildWeeklyInsights() {
  const past7  = getPastDays(7);
  const prev7  = Array.from({length:7}, (_,i) => {
    const d = new Date(); d.setDate(d.getDate() - 14 + i);
    return d.toISOString().split('T')[0];
  });
  const wk     = weeklyData(past7);
  const wkPrev = weeklyData(prev7);
  const goal   = state.profile.calorieGoal;
  const scoreColor = wk?.score >= 80 ? '#8C7B6B' : wk?.score >= 60 ? '#C4956A' : '#C47A7A';

  // Day-by-day bar chart
  const maxCals = Math.max(goal * 1.3, ...past7.map(d => dayTotals(d).calories || 0));
  const dayRowsHtml = past7.map(d => {
    const tot  = dayTotals(d);
    const cals = tot.calories;
    const hasMeals = tot.meals.length > 0;
    const pct  = hasMeals ? Math.min(cals / maxCals * 100, 100) : 0;
    const over = cals > goal * 1.1;
    const diff = cals - goal;
    const dayLabel = new Date(d+'T12:00:00').toLocaleDateString('en-US', {weekday:'short'}).slice(0,2);
    return `
      <div class="week-row">
        <div class="week-row-day">${dayLabel}</div>
        <div class="week-row-bar-track"><div class="week-row-bar${over?' over':''}" style="width:${pct}%"></div></div>
        <div class="week-row-cal">${hasMeals ? cals : '—'}</div>
        <div class="week-row-diff ${hasMeals?(over?'over':'under'):'none'}">${hasMeals?(diff>0?'+':'')+diff:''}</div>
      </div>`;
  }).join('');

  // Sleep this week
  const sleepDays = past7.filter(d => state.logs[d]?.sleep?.hours);
  const avgSleep  = sleepDays.length > 0
    ? (sleepDays.reduce((s,d) => s + state.logs[d].sleep.hours, 0) / sleepDays.length).toFixed(1)
    : null;

  const sleepBlock = avgSleep ? `
    <div class="section-title">Sleep This Week</div>
    <div class="card">
      <div class="card-title">😴 Avg ${avgSleep}h/night · ${sleepDays.length} of 7 nights logged</div>
      <p class="impact-message">${
        parseFloat(avgSleep) >= 7.5
          ? 'Excellent sleep week! Your hunger hormones are well-regulated and your muscles are recovering optimally.'
          : parseFloat(avgSleep) >= 6.5
          ? 'Decent sleep this week. Even 30 more minutes per night can meaningfully improve energy and reduce cravings.'
          : 'Low sleep week. Chronic under-sleep raises hunger hormones by 24% and makes fat loss significantly harder. Sleep is a priority, not a luxury.'
      }</p>
    </div>` : '';

  // Personalised insights
  const pins = personalInsights();
  const pinsHtml = pins.length > 0 ? `
    <div class="section-title">Your Personalised Insights</div>
    ${pins.map(i=>`
      <div class="card insight-card ${i.type}">
        <div class="insight-header">
          <span class="insight-icon">${i.icon}</span>
          <span class="insight-title">${i.title}</span>
        </div>
        <p class="insight-message">${i.msg}</p>
      </div>`).join('')}` : '';

  // Week-over-week comparison
  let vsLastWeek = '';
  if (wkPrev && wkPrev.logged >= 2 && wk && wk.logged >= 2) {
    const diff = wk.avg - wkPrev.avg;
    vsLastWeek = `
      <div class="stats-row">
        <div class="stat-pill">
          <div class="stat-pill-val">${wkPrev.avg}</div>
          <div class="stat-pill-label">Last Week Avg</div>
        </div>
        <div class="stat-pill">
          <div class="stat-pill-val" style="color:${diff>100?'#C47A7A':diff<-100?'#8C7B6B':'#C4956A'}">${diff>0?'+':''}${diff}</div>
          <div class="stat-pill-label">vs Last Week</div>
        </div>
        <div class="stat-pill">
          <div class="stat-pill-val" style="color:${scoreColor}">${wk.score ?? '—'}</div>
          <div class="stat-pill-label">Consistency/100</div>
        </div>
      </div>`;
  }

  // Weekly action tips
  const tips = [];
  if (wk) {
    if (wk.score !== null && wk.score < 70) {
      tips.push({ icon: '📊', title: 'Build consistency first', body: 'Your calorie intake is varying a lot day-to-day. Your body adapts better to steady inputs. Try meal prepping 2–3 days ahead to stabilise.' });
    }
    if (wk.logged < 5) {
      tips.push({ icon: '📝', title: 'Log more days', body: `You've logged ${wk.logged}/7 days this week. Data gaps make it hard to spot patterns. Even rough estimates count.` });
    }
    if (wk.net > 1000) {
      tips.push({ icon: '📉', title: 'Trim weekly surplus', body: `Your weekly surplus is ${wk.net} kcal — roughly ${(wk.net/7700*1000).toFixed(0)}g fat stored. Shaving 100–150 kcal/day makes a big difference over time.` });
    } else if (wk.net < -3000) {
      tips.push({ icon: '⚡', title: 'Avoid extreme deficits', body: `You\'re running a ${Math.abs(wk.net)} kcal weekly deficit. Deep deficits raise cortisol and can cause muscle loss. A 3,500 kcal/week deficit is the healthy max.` });
    }
  }
  if (avgSleep && parseFloat(avgSleep) < 7) {
    tips.push({ icon: '🛏️', title: 'Sleep is your secret weapon', body: 'Aim to add 30 min to your nightly sleep this week. Set a consistent bedtime, avoid screens 1h before, and keep your room cool.' });
  }
  if (tips.length === 0) {
    tips.push({ icon: '🌟', title: 'Keep it up!', body: 'Your week looks solid. Focus on showing up consistently — the results compound over time.' });
  }

  const tipsHtml = tips.map(t => `
    <div class="action-card">
      <div class="action-card-title">${t.icon} ${t.title}</div>
      <p class="impact-message" style="margin:0;font-size:13px">${t.body}</p>
    </div>`).join('');

  if (!wk || wk.logged === 0) {
    return `<div class="empty-state"><div class="empty-icon">📊</div><div class="empty-text">Not enough data yet</div><div class="empty-subtext">Log meals for a few days to unlock weekly insights.</div></div>`;
  }

  return `
    <div class="section-title">This Week's Overview</div>
    <div class="card">
      <div class="card-title">📅 7-Day Breakdown</div>
      <div class="week-breakdown">${dayRowsHtml}</div>
    </div>
    <div class="card">
      <div class="week-stats-grid">
        <div class="week-stat"><div class="week-stat-value">${wk.avg}</div><div class="week-stat-label">Avg Daily kcal</div></div>
        <div class="week-stat"><div class="week-stat-value ${wk.net>0?'neg':'pos'}">${wk.net>0?'+':''}${wk.net}</div><div class="week-stat-label">Weekly Balance</div></div>
        <div class="week-stat"><div class="week-stat-value" style="color:${wk.fatGrams>0?'#C47A7A':'#8C7B6B'}">${wk.fatGrams>0?'+':''}${wk.fatGrams}g</div><div class="week-stat-label">Est. Fat ${wk.fatGrams>0?'Gained':'Lost'}</div></div>
        <div class="week-stat"><div class="week-stat-value" style="color:${scoreColor}">${wk.score !== null ? wk.score+'/100' : '—'}</div><div class="week-stat-label">Consistency</div></div>
      </div>
      ${wk.score !== null && wk.score < 60 ? `<div class="inconsistency-box"><strong>⚠️ What inconsistency does to your body:</strong> Swinging between undereating and overeating spikes cortisol and makes fat loss harder. Steady beats dramatic every time.</div>` : ''}
      <div class="days-logged-note">Based on ${wk.logged} of 7 days logged</div>
    </div>
    ${vsLastWeek}
    ${sleepBlock}
    ${pinsHtml}
    <div class="section-title">This Week's Focus</div>
    ${tipsHtml}`;
}

// ── MONTHLY INSIGHTS ──────────────────────────────────────────
function buildMonthlyInsights() {
  const now   = new Date();
  const year  = now.getFullYear();
  const month = now.getMonth();
  const mData = getMonthData(year, month);
  const monthName = now.toLocaleDateString('en-US', {month:'long', year:'numeric'});

  if (mData.loggedDays < 3) {
    return `<div class="empty-state"><div class="empty-icon">📆</div><div class="empty-text">Not enough data yet</div><div class="empty-subtext">Log meals for at least 3 days this month to unlock monthly insights.</div></div>`;
  }

  const goal      = state.profile.calorieGoal;
  const scoreColor = mData.consistency >= 80 ? '#8C7B6B' : mData.consistency >= 60 ? '#C4956A' : '#C47A7A';
  const netSign   = mData.netBalance > 0 ? '+' : '';
  const fatGrams  = Math.round(Math.abs(mData.netBalance) / 7700 * 1000);

  // Week-by-week breakdown for this month
  const weeksHtml = (() => {
    const rows = [];
    for (let week = 0; week < 5; week++) {
      const startDay = week * 7 + 1;
      if (startDay > mData.daysInMonth) break;
      const endDay = Math.min(startDay + 6, mData.daysInMonth);
      let wCals = 0, wLogged = 0;
      for (let d = startDay; d <= endDay; d++) {
        const ds = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        const tot = dayTotals(ds);
        if (tot.meals.length > 0) { wCals += tot.calories; wLogged++; }
      }
      if (wLogged === 0) continue;
      const wAvg = Math.round(wCals / wLogged);
      const diff = wAvg - goal;
      rows.push(`
        <div class="week-row">
          <div class="week-row-day" style="width:52px;font-size:11px">W${week+1}</div>
          <div class="week-row-bar-track"><div class="week-row-bar${diff>200?' over':''}" style="width:${Math.min(wAvg/goal*80,100)}%"></div></div>
          <div class="week-row-cal">${wAvg}</div>
          <div class="week-row-diff ${diff>0?'over':'under'}">${diff>0?'+':''}${diff}</div>
        </div>`);
    }
    return rows.join('');
  })();

  // Sleep summary
  const sleepBlock = mData.avgSleep ? `
    <div class="section-title">Sleep This Month</div>
    <div class="card">
      <div class="card-title">😴 Avg ${mData.avgSleep}h/night</div>
      <p class="impact-message">${
        parseFloat(mData.avgSleep) >= 7.5
          ? 'Outstanding! Consistent quality sleep is compounding your health results every single night.'
          : parseFloat(mData.avgSleep) >= 6.5
          ? 'Decent average. Small improvements to bedtime consistency could lift this meaningfully.'
          : 'This month\'s sleep average is below optimal. Prioritising even 30 more minutes/night would reduce hunger hormones and improve fat loss.'
      }</p>
    </div>` : '';

  // Monthly action tips
  const tips = [];
  if (mData.consistency !== null && mData.consistency < 70) {
    tips.push({ icon: '🎯', title: 'Focus on consistency', body: `Your consistency score this month is ${mData.consistency}/100. The biggest gains come from showing up daily, not from being perfect on some days. Try setting a daily reminder to log meals.` });
  }
  if (mData.netBalance > 3500) {
    tips.push({ icon: '📉', title: 'Trim your monthly surplus', body: `You're running a ~${netSign}${mData.netBalance} kcal monthly surplus. That's roughly ${fatGrams}g of fat gained. Shaving just 100–150 kcal/day reverses this.` });
  } else if (mData.netBalance < -7000) {
    tips.push({ icon: '⚖️', title: 'Increase calories slightly', body: `Your monthly deficit is very deep (${Math.abs(mData.netBalance)} kcal). This can trigger metabolic adaptation and muscle loss. Consider adding 100–200 kcal/day.` });
  } else if (Math.abs(mData.netBalance) <= 2000) {
    tips.push({ icon: '🌟', title: 'Great balance this month!', body: 'You\'re close to your calorie goal on average. Keep this up and results will compound.' });
  }
  if (mData.loggedDays < mData.daysInMonth * 0.6) {
    tips.push({ icon: '📝', title: 'Log more consistently', body: `You've logged ${mData.loggedDays}/${mData.daysInMonth} days this month. Aim for 5+ days/week — the data you capture makes your insights much more actionable.` });
  }
  if (mData.avgProtein < state.profile.proteinGoal * 0.8) {
    tips.push({ icon: '🥩', title: 'Boost your protein intake', body: `Your average protein this month (${mData.avgProtein}g/day) is below your goal. Protein is the most satiating macro and protects muscle. Try adding a protein-rich food to every meal.` });
  }

  const tipsHtml = tips.map(t => `
    <div class="action-card">
      <div class="action-card-title">${t.icon} ${t.title}</div>
      <p class="impact-message" style="margin:0;font-size:13px">${t.body}</p>
    </div>`).join('');

  return `
    <div class="section-title">${monthName}</div>
    <div class="month-compare-grid">
      <div class="month-compare-card">
        <div class="month-compare-label">Avg Daily Calories</div>
        <div class="month-compare-value">${mData.avgCals}</div>
        <div class="month-compare-sub">Goal: ${goal}</div>
      </div>
      <div class="month-compare-card">
        <div class="month-compare-label">Days Logged</div>
        <div class="month-compare-value">${mData.loggedDays}/${mData.daysInMonth}</div>
        <div class="month-compare-sub">${Math.round(mData.loggedDays/mData.daysInMonth*100)}% tracked</div>
      </div>
      <div class="month-compare-card">
        <div class="month-compare-label">Monthly Balance</div>
        <div class="month-compare-value" style="color:${mData.netBalance>0?'#EF4444':'#10B981'}">${netSign}${mData.netBalance}</div>
        <div class="month-compare-sub">kcal net</div>
      </div>
      <div class="month-compare-card">
        <div class="month-compare-label">Consistency</div>
        <div class="month-compare-value" style="color:${scoreColor}">${mData.consistency ?? '—'}</div>
        <div class="month-compare-sub">out of 100</div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">📊 Week by Week</div>
      <div class="week-breakdown">${weeksHtml}</div>
    </div>

    ${sleepBlock}

    <div class="section-title">Monthly Focus</div>
    ${tipsHtml}`;
}

// ── 3-MONTH INSIGHTS ──────────────────────────────────────────
function buildThreeMonthInsights() {
  const now    = new Date();
  const months = [2,1,0].map(offset => {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    return { year: d.getFullYear(), month: d.getMonth(),
             name: d.toLocaleDateString('en-US', {month:'short', year:'2-digit'}) };
  });

  const data = months.map(m => ({ ...m, ...getMonthData(m.year, m.month) }));
  const hasData = data.some(d => d.loggedDays >= 3);

  if (!hasData) {
    return `<div class="empty-state"><div class="empty-icon">📈</div><div class="empty-text">Not enough data yet</div><div class="empty-subtext">Log meals across 3 months to unlock your long-term trends.</div></div>`;
  }

  const goal      = state.profile.calorieGoal;

  // Comparison grid header + rows
  const compareHeaderHtml = `
    <div class="trend-row">
      <div class="trend-label" style="color:var(--muted);font-size:12px">Metric</div>
      <div class="trend-months">
        ${data.map(d=>`<div class="trend-month-val" style="font-weight:800;color:var(--text)">${d.name}</div>`).join('')}
      </div>
    </div>`;

  const metrics = [
    { label: 'Avg Calories', vals: data.map(d => d.avgCals > 0 ? d.avgCals+'kcal' : '—'), higherWorse: false },
    { label: 'Days Logged',  vals: data.map(d => d.loggedDays > 0 ? d.loggedDays+'/'+d.daysInMonth : '—'), higherWorse: false },
    { label: 'Consistency',  vals: data.map(d => d.consistency !== null ? d.consistency+'/100' : '—'), higherWorse: false },
    { label: 'Avg Sleep',    vals: data.map(d => d.avgSleep ? d.avgSleep+'h' : '—'), higherWorse: false },
    { label: 'Avg Protein',  vals: data.map(d => d.avgProtein > 0 ? d.avgProtein+'g' : '—'), higherWorse: false },
  ];

  const trendRowsHtml = metrics.map(m => {
    const numericVals = data.map(d => {
      const raw = m.vals[data.indexOf(d)];
      return raw === '—' ? null : parseFloat(raw);
    });
    const valid = numericVals.filter(v => v !== null);
    const best  = valid.length > 0 ? (m.higherWorse ? Math.min(...valid) : Math.max(...valid)) : null;
    return `
      <div class="trend-row">
        <div class="trend-label">${m.label}</div>
        <div class="trend-months">
          ${m.vals.map((v,i) => {
            const n = numericVals[i];
            const isBest = n !== null && n === best && valid.length > 1;
            return `<div class="trend-month-val${isBest?' best':''}">${v}</div>`;
          }).join('')}
        </div>
      </div>`;
  }).join('');

  // Trend analysis
  const recentData  = data[2]; // most recent month
  const earliestData = data[0];
  const trends = [];

  if (recentData.loggedDays >= 3 && earliestData.loggedDays >= 3) {
    const calTrend = recentData.avgCals - earliestData.avgCals;
    if (Math.abs(calTrend) > 100) {
      trends.push({
        icon: calTrend < 0 ? '📉' : '📈',
        title: `Calories ${calTrend < 0 ? 'trending down' : 'trending up'} ${Math.abs(calTrend)} kcal/day`,
        body: calTrend < 0
          ? 'Your average daily calories have decreased over 3 months — great progress if your goal is fat loss.'
          : 'Your calories are trending upward. If you\'re building muscle that\'s great; if fat loss is the goal, it\'s time to tighten up.'
      });
    }
    if (recentData.consistency !== null && earliestData.consistency !== null) {
      const cDiff = recentData.consistency - earliestData.consistency;
      if (Math.abs(cDiff) >= 10) {
        trends.push({
          icon: cDiff > 0 ? '🎯' : '⚠️',
          title: `Consistency ${cDiff > 0 ? 'improving' : 'dropping'} (${cDiff > 0 ? '+' : ''}${cDiff} points)`,
          body: cDiff > 0
            ? 'Your tracking consistency is building — this is one of the strongest predictors of long-term success.'
            : 'Your consistency has dipped recently. Reconnect with your why, and try simplifying your logging routine.'
        });
      }
    }
    if (recentData.avgSleep && earliestData.avgSleep) {
      const sDiff = (parseFloat(recentData.avgSleep) - parseFloat(earliestData.avgSleep)).toFixed(1);
      if (Math.abs(sDiff) >= 0.3) {
        trends.push({
          icon: sDiff > 0 ? '😴✨' : '😴⚠️',
          title: `Sleep ${sDiff > 0 ? 'improving' : 'declining'} (${sDiff > 0 ? '+' : ''}${sDiff}h/night)`,
          body: sDiff > 0
            ? 'More sleep = better hunger regulation, faster recovery, and stronger willpower. Keep it up!'
            : 'Your sleep average is sliding. Even partial sleep debt accumulates — prioritise this before anything else.'
        });
      }
    }
  }
  if (trends.length === 0) {
    trends.push({ icon: '📊', title: 'Keep building your data', body: 'Log consistently for 3 full months to unlock detailed trend analysis and see how your body is changing over time.' });
  }

  const trendsHtml = trends.map(t => `
    <div class="action-card">
      <div class="action-card-title">${t.icon} ${t.title}</div>
      <p class="impact-message" style="margin:0;font-size:13px">${t.body}</p>
    </div>`).join('');

  // Progress strategy tips
  const strategyTips = [];
  const bestConsistency = Math.max(...data.filter(d=>d.consistency!==null).map(d=>d.consistency));
  if (bestConsistency < 75) {
    strategyTips.push({ icon: '🏗️', title: 'Build your foundation', body: 'Consistency under 75/100 means the priority is building the habit, not optimising calories. Log every day for 2 weeks straight — that alone will transform your results.' });
  } else if (bestConsistency >= 85) {
    strategyTips.push({ icon: '🚀', title: 'Ready to optimise', body: 'Your consistency is excellent. Now you can make precision adjustments — fine-tune your calorie target, periodise your protein, or experiment with meal timing.' });
  }
  const allLogged = data.reduce((s,d) => s + d.loggedDays, 0);
  const allDays   = data.reduce((s,d) => s + d.daysInMonth, 0);
  if (allLogged < allDays * 0.5) {
    strategyTips.push({ icon: '📱', title: 'Log daily, even roughly', body: 'You\'ve tracked less than half of available days. Even rough estimates (e.g. "chicken salad, ~600 kcal") give you 80% of the insight for 20% of the effort.' });
  }
  if (strategyTips.length === 0) {
    strategyTips.push({ icon: '🌱', title: 'Compound your progress', body: 'Small, consistent actions compound powerfully over 3 months. Your data shows you\'re building real momentum — keep logging and trust the process.' });
  }

  const strategyHtml = strategyTips.map(t => `
    <div class="action-card">
      <div class="action-card-title">${t.icon} ${t.title}</div>
      <p class="impact-message" style="margin:0;font-size:13px">${t.body}</p>
    </div>`).join('');

  return `
    <div class="section-title">3-Month Comparison</div>
    <div class="card">
      <div class="trend-section">
        ${compareHeaderHtml}
        ${trendRowsHtml}
      </div>
    </div>

    <div class="section-title">What's Trending</div>
    ${trendsHtml}

    <div class="section-title">Progress Strategy</div>
    ${strategyHtml}`;
}

// ══════════════════════════════════════════════════════════════
//  RENDER: PROFILE
// ══════════════════════════════════════════════════════════════
function renderProfile() {
  const p = state.profile;
  const c = state.cycle;

  // Calculate estimated TDEE from stored data if available
  let tdeePreview = '';
  if (p.weightKg && p.heightCm && p.age) {
    const bmr  = calcBMR(p.weightKg, p.heightCm, p.age, p.sex);
    const tdee = calcTDEE(bmr, p.activity);
    const recommended = calcCalorieGoal(tdee, p.goal);
    tdeePreview = `
      <div class="tdee-preview">
        Based on your stats: <strong>BMR ${Math.round(bmr)} kcal</strong> · <strong>TDEE ${Math.round(tdee)} kcal</strong><br>
        Recommended for your goal: <strong>${recommended} kcal/day</strong>
      </div>
      <button class="btn-recalc" onclick="recalcFromStats()">↺ Recalculate from my stats</button>`;
  }

  const actOptions = [
    {val:'sedentary', label:'Sedentary'},
    {val:'light',     label:'Lightly Active'},
    {val:'moderate',  label:'Moderately Active'},
    {val:'active',    label:'Very Active'}
  ];
  const goalOptions = [
    {val:'loss',      label:'🔻 Lose Weight'},
    {val:'maintain',  label:'➡️ Maintain'},
    {val:'gain',      label:'💪 Build Muscle'},
    {val:'health',    label:'❤️ Feel Healthier'}
  ];

  document.getElementById('page-profile').innerHTML = `
    <div class="page-header"><h1>My Profile</h1></div>

    <div class="profile-section">
      <div class="profile-section-title">Health Info</div>
      <div class="card">
        <div class="form-group">
          <label>Your Name (optional)</label>
          <input type="text" id="prf-name" value="${esc(p.name||'')}" placeholder="e.g., Alex">
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Age</label>
            <input type="number" id="prf-age" value="${p.age||''}" placeholder="28" min="13" max="120">
          </div>
          <div class="form-group">
            <label>Sex</label>
            <select id="prf-sex">
              <option value="female" ${p.sex==='female'?'selected':''}>Female</option>
              <option value="male"   ${p.sex==='male'  ?'selected':''}>Male</option>
              <option value="other"  ${p.sex==='other' ?'selected':''}>Other</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Weight (kg)</label>
            <input type="number" id="prf-weight" value="${p.weightKg ? Math.round(p.weightKg*10)/10 : ''}" placeholder="65" step="0.1">
          </div>
          <div class="form-group">
            <label>Height (cm)</label>
            <input type="number" id="prf-height" value="${p.heightCm ? Math.round(p.heightCm) : ''}" placeholder="165">
          </div>
        </div>
        <div class="form-group">
          <label>Activity Level</label>
          <select id="prf-activity">
            ${actOptions.map(a=>`<option value="${a.val}" ${p.activity===a.val?'selected':''}>${a.label}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>My Goal</label>
          <select id="prf-goal">
            ${goalOptions.map(g=>`<option value="${g.val}" ${p.goal===g.val?'selected':''}>${g.label}</option>`).join('')}
          </select>
        </div>
        <button class="btn-primary" onclick="saveProfile()">Save Health Info</button>
      </div>
    </div>

    <div class="profile-section">
      <div class="profile-section-title">Daily Goals</div>
      <div class="card">
        ${tdeePreview}
        <div class="form-group">
          <label>Daily Calorie Goal</label>
          <div class="input-with-unit">
            <input type="number" id="prf-cals" value="${p.calorieGoal}" min="500" max="10000" step="50" oninput="updateMacroCheck()">
            <span class="unit">kcal</span>
          </div>
          <div class="field-hint">Weight loss: 1200–1800 · Maintenance: 1800–2400 · Muscle gain: 2500+</div>
        </div>
        <div class="macro-goals-header">
          <span>Macro Goals</span>
          <button class="btn-auto-calc" onclick="autoCalcMacros()">Auto-calculate</button>
        </div>
        <div class="form-group">
          <label><span class="macro-dot protein"></span> Protein</label>
          <div class="input-with-unit">
            <input type="number" id="prf-protein" value="${p.proteinGoal}" min="0" max="500" step="5" oninput="updateMacroCheck()">
            <span class="unit">g/day</span>
          </div>
          <div class="field-hint">Aim for 0.7–1g per pound of body weight</div>
        </div>
        <div class="form-group">
          <label><span class="macro-dot carbs"></span> Carbohydrates</label>
          <div class="input-with-unit">
            <input type="number" id="prf-carbs" value="${p.carbGoal}" min="0" max="1000" step="5" oninput="updateMacroCheck()">
            <span class="unit">g/day</span>
          </div>
        </div>
        <div class="form-group">
          <label><span class="macro-dot fat"></span> Fat</label>
          <div class="input-with-unit">
            <input type="number" id="prf-fat" value="${p.fatGoal}" min="0" max="500" step="5" oninput="updateMacroCheck()">
            <span class="unit">g/day</span>
          </div>
        </div>
        <div id="macro-check" class="macro-check"></div>
        <button class="btn-primary" onclick="saveGoals()">Save Goals</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:12px;">
      <div class="card-title">Why These Numbers?</div>
      <div class="explainer">
        <div class="explainer-item"><span class="explainer-emoji">🥩</span><div><strong>Protein (4 cal/g)</strong><br>Builds and preserves muscle, keeps you full longest, and burns the most calories just to digest.</div></div>
        <div class="explainer-item"><span class="explainer-emoji">🍞</span><div><strong>Carbs (4 cal/g)</strong><br>Your body's preferred fuel source. Powers workouts and brain function.</div></div>
        <div class="explainer-item"><span class="explainer-emoji">🥑</span><div><strong>Fat (9 cal/g)</strong><br>Essential for hormones, brain health, and absorbing vitamins A, D, E and K.</div></div>
      </div>
    </div>

    ${p.trackCycle ? `
    <div class="profile-section">
      <div class="profile-section-title">Cycle Tracking</div>
      <div class="card">
        <div class="form-group">
          <label>Last Period Start Date</label>
          <input type="date" id="prf-period-start" value="${c?.lastPeriodStart||''}"
            max="${todayStr()}">
        </div>
        <div class="form-group">
          <label>Average Cycle Length</label>
          <div class="input-with-unit">
            <input type="number" id="prf-cycle-len" value="${c?.cycleLength||28}" min="21" max="40">
            <span class="unit">days</span>
          </div>
          <div class="field-hint">Most cycles are 21–35 days. The average is 28.</div>
        </div>
        <button class="btn-primary" onclick="saveCycleSettings()">Save Cycle Settings</button>
      </div>
    </div>` : ''}

    <div class="card" style="margin-bottom:12px;">
      <div class="card-title">Your Data</div>
      <button class="btn-danger" onclick="confirmClear()">Clear All My Data</button>
    </div>`;

  updateMacroCheck();
}

function updateMacroCheck() {
  const cals    = parseInt(document.getElementById('prf-cals')?.value)||0;
  const protein = parseInt(document.getElementById('prf-protein')?.value)||0;
  const carbs   = parseInt(document.getElementById('prf-carbs')?.value)||0;
  const fat     = parseInt(document.getElementById('prf-fat')?.value)||0;
  const macroCals = protein*4 + carbs*4 + fat*9;
  const diff = macroCals - cals;
  const el = document.getElementById('macro-check');
  if (!el || cals===0) { if(el) el.innerHTML=''; return; }
  el.innerHTML = Math.abs(diff)<=50
    ? `<span class="check-ok">✅ Macros add up to ${macroCals} kcal — matches your goal!</span>`
    : `<span class="check-warn">⚠️ Macros = ${macroCals} kcal (${diff>0?'+':''}${diff} vs your ${cals} kcal goal)</span>`;
}

function autoCalcMacros() {
  const cals = parseInt(document.getElementById('prf-cals')?.value)||2000;
  document.getElementById('prf-protein').value = Math.round(cals*0.30/4);
  document.getElementById('prf-carbs').value   = Math.round(cals*0.40/4);
  document.getElementById('prf-fat').value     = Math.round(cals*0.30/9);
  updateMacroCheck();
}

function recalcFromStats() {
  const age    = parseInt(document.getElementById('prf-age')?.value)||state.profile.age;
  const weight = parseFloat(document.getElementById('prf-weight')?.value)||state.profile.weightKg;
  const height = parseFloat(document.getElementById('prf-height')?.value)||state.profile.heightCm;
  const sex    = document.getElementById('prf-sex')?.value || state.profile.sex;
  const act    = document.getElementById('prf-activity')?.value || state.profile.activity;
  const goal   = document.getElementById('prf-goal')?.value || state.profile.goal;
  if (!age || !weight || !height) { showToast('Please fill in age, weight, and height first', 'error'); return; }
  const bmr  = calcBMR(weight, height, age, sex);
  const tdee = calcTDEE(bmr, act);
  const recommended = calcCalorieGoal(tdee, goal);
  document.getElementById('prf-cals').value = recommended;
  const macros = calcMacroGoals(recommended, weight, goal);
  document.getElementById('prf-protein').value = macros.protein;
  document.getElementById('prf-carbs').value   = macros.carbs;
  document.getElementById('prf-fat').value     = macros.fat;
  updateMacroCheck();
  showToast('Recalculated from your stats ✅');
}

function saveProfile() {
  state.profile = {
    ...state.profile,
    name:      document.getElementById('prf-name').value.trim(),
    age:       parseInt(document.getElementById('prf-age').value)||state.profile.age,
    sex:       document.getElementById('prf-sex').value,
    weightKg:  parseFloat(document.getElementById('prf-weight').value)||state.profile.weightKg,
    heightCm:  parseFloat(document.getElementById('prf-height').value)||state.profile.heightCm,
    activity:  document.getElementById('prf-activity').value,
    goal:      document.getElementById('prf-goal').value,
  };
  saveState();
  showToast('Profile saved ✅');
  if (currentPage==='today') renderToday();
}

function saveGoals() {
  state.profile = {
    ...state.profile,
    calorieGoal: parseInt(document.getElementById('prf-cals').value)||2000,
    proteinGoal: parseInt(document.getElementById('prf-protein').value)||150,
    carbGoal:    parseInt(document.getElementById('prf-carbs').value)||200,
    fatGoal:     parseInt(document.getElementById('prf-fat').value)||65,
  };
  saveState();
  showToast('Goals saved ✅');
  if (currentPage==='today') renderToday();
}

function saveCycleSettings() {
  const start = document.getElementById('prf-period-start')?.value;
  const len   = parseInt(document.getElementById('prf-cycle-len')?.value)||28;
  if (!state.cycle) state.cycle = {};
  if (start) state.cycle.lastPeriodStart = start;
  state.cycle.cycleLength = len;
  saveState();
  showToast('Cycle settings saved 🌸');
  if (currentPage==='today') renderToday();
}

function confirmClear() {
  if (confirm('Delete all your data? This cannot be undone.')) {
    state = { profile: null, cycle: null, logs: {} };
    saveState();
    init();
  }
}

// ══════════════════════════════════════════════════════════════
//  MEAL LOGGING
// ══════════════════════════════════════════════════════════════
let loggingDate    = null;
let selectedMealType = 'breakfast';

function openLogMeal(ds, type) {
  loggingDate = ds || todayStr();
  // Auto-select meal type based on time of day if none provided
  if (!type) {
    const h = new Date().getHours();
    type = h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 20 ? 'dinner' : 'snacks';
  }
  selectMealType(type);
  ['meal-name','meal-calories','meal-protein','meal-carbs','meal-fat'].forEach(id=>{
    document.getElementById(id).value = '';
  });
  document.getElementById('modal-meal').classList.add('open');
  document.getElementById('meal-name').focus();
}

function selectMealType(type) {
  selectedMealType = type;
  document.querySelectorAll('.meal-type-btn').forEach(b=>{
    b.classList.toggle('active', b.dataset.type === type);
  });
}

function autoCalcCalories() {
  const p = parseFloat(document.getElementById('meal-protein').value)||0;
  const c = parseFloat(document.getElementById('meal-carbs').value)||0;
  const f = parseFloat(document.getElementById('meal-fat').value)||0;
  const calc = Math.round(p*4 + c*4 + f*9);
  if (calc > 0) document.getElementById('meal-calories').value = calc;
}

function saveMeal() {
  const name     = document.getElementById('meal-name').value.trim() || 'Meal';
  const calories = parseInt(document.getElementById('meal-calories').value)||0;
  const protein  = parseFloat(document.getElementById('meal-protein').value)||0;
  const carbs    = parseFloat(document.getElementById('meal-carbs').value)||0;
  const fat      = parseFloat(document.getElementById('meal-fat').value)||0;

  if (calories===0 && protein===0 && carbs===0 && fat===0) {
    showToast('Please enter at least calories or macros', 'error'); return;
  }

  if (!state.logs[loggingDate]) state.logs[loggingDate] = {};
  if (!state.logs[loggingDate].meals) state.logs[loggingDate].meals = [];
  state.logs[loggingDate].meals.push({ name, type: selectedMealType, calories, protein, carbs, fat });
  saveState();
  closeModal('modal-meal');
  showToast('Meal logged! 🎉');
  if (currentPage==='today')   renderToday();
  if (currentPage==='history') renderHistory();
}

function deleteMeal(ds, idx) {
  state.logs[ds]?.meals?.splice(idx, 1);
  saveState();
  showToast('Meal removed');
  if (currentPage==='today')   renderToday();
  if (currentPage==='history') renderHistory();
}

// ══════════════════════════════════════════════════════════════
//  SLEEP LOGGING
// ══════════════════════════════════════════════════════════════
let selectedQuality = null;
let sleepLoggingDate = null;

function openLogSleep(ds) {
  sleepLoggingDate = ds || todayStr();
  selectedQuality  = state.logs[sleepLoggingDate]?.sleep?.quality || null;
  const existingHours = state.logs[sleepLoggingDate]?.sleep?.hours || '';
  document.getElementById('sleep-hours').value = existingHours;
  document.querySelectorAll('.quality-btn').forEach(b=>{
    b.classList.toggle('active', b.dataset.quality === selectedQuality);
  });
  document.getElementById('modal-sleep').classList.add('open');
  document.getElementById('sleep-hours').focus();
}

function selectQuality(q) {
  selectedQuality = q;
  document.querySelectorAll('.quality-btn').forEach(b=>{
    b.classList.toggle('active', b.dataset.quality === q);
  });
}

function saveSleep() {
  const hours = parseFloat(document.getElementById('sleep-hours').value);
  if (!hours || hours <= 0) { showToast('Please enter hours slept', 'error'); return; }
  if (!selectedQuality)     { showToast('Please pick a sleep quality', 'error'); return; }
  if (!state.logs[sleepLoggingDate]) state.logs[sleepLoggingDate] = {};
  state.logs[sleepLoggingDate].sleep = { hours, quality: selectedQuality };
  saveState();
  closeModal('modal-sleep');
  showToast('Sleep logged! 😴');
  if (currentPage==='today')   renderToday();
  if (currentPage==='history') renderHistory();
}

function deleteSleep(ds) {
  if (state.logs[ds]) delete state.logs[ds].sleep;
  saveState();
  showToast('Sleep log removed');
  if (currentPage==='today')   renderToday();
  if (currentPage==='history') renderHistory();
}

// ══════════════════════════════════════════════════════════════
//  PERIOD LOGGING
// ══════════════════════════════════════════════════════════════
let periodLoggingDate   = null;
let selectedFlow        = null;
let selectedSymptoms    = [];

function openLogPeriod(ds) {
  periodLoggingDate = ds || todayStr();
  const existing    = state.logs[periodLoggingDate]?.period;
  selectedFlow      = existing?.flow || null;
  selectedSymptoms  = existing?.symptoms ? [...existing.symptoms] : [];
  renderPeriodModalContent(periodLoggingDate);
  document.getElementById('modal-period').classList.add('open');
}

function renderPeriodModalContent(ds) {
  const existing   = state.logs[ds]?.period;
  const onPeriod   = existing?.onPeriod ?? null;
  const SYMPTOMS   = ['Cramps','Bloating','Mood swings','Fatigue','Headache','Back pain','Spotting'];

  const flowButtons = ['Spotting','Light','Medium','Heavy'].map(f=>
    `<button class="flow-btn ${selectedFlow===f.toLowerCase()?'active':''}"
      onclick="selectFlow('${f.toLowerCase()}')">${f}</button>`
  ).join('');

  const symptomChips = SYMPTOMS.map(sym=>
    `<button class="symptom-chip ${selectedSymptoms.includes(sym)?'active':''}"
      onclick="toggleSymptom('${sym}')">${sym}</button>`
  ).join('');

  document.getElementById('period-modal-content').innerHTML = `
    <div class="period-section modal-form">
      <div class="modal-form-group">
        <label>Are you on your period today?</label>
        <div class="option-picker" style="gap:8px">
          <button class="option-btn ${onPeriod===true?'active':''}" onclick="setPeriodStatus(true)">Yes 🌸</button>
          <button class="option-btn ${onPeriod===false?'active':''}" onclick="setPeriodStatus(false)">Not today</button>
        </div>
      </div>
      <div id="period-flow-section" style="${onPeriod?'':'display:none'}">
        <div class="modal-form-group">
          <label>Flow</label>
          <div class="flow-picker">${flowButtons}</div>
        </div>
        <div class="modal-form-group">
          <label>Symptoms (optional)</label>
          <div class="symptoms-grid">${symptomChips}</div>
        </div>
      </div>
      <div class="modal-actions">
        <button class="btn-cancel" onclick="closeModal('modal-period')">Cancel</button>
        <button class="btn-submit period-submit" onclick="savePeriod()">Save</button>
      </div>
    </div>`;
}

function setPeriodStatus(onPeriod) {
  document.querySelectorAll('#period-modal-content .option-btn').forEach((b,i)=>{
    b.classList.toggle('active', i===(onPeriod?0:1));
  });
  document.getElementById('period-flow-section').style.display = onPeriod ? '' : 'none';
  document.getElementById('period-modal-content').dataset.onPeriod = onPeriod;
}

function selectFlow(f) {
  selectedFlow = f;
  document.querySelectorAll('.flow-btn').forEach(b=>{
    b.classList.toggle('active', b.textContent.trim().toLowerCase()===f);
  });
}

function toggleSymptom(sym) {
  const i = selectedSymptoms.indexOf(sym);
  if (i === -1) selectedSymptoms.push(sym);
  else selectedSymptoms.splice(i, 1);
  document.querySelectorAll('.symptom-chip').forEach(c=>{
    c.classList.toggle('active', selectedSymptoms.includes(c.textContent.trim()));
  });
}

function savePeriod() {
  const container  = document.getElementById('period-modal-content');
  const onPeriodRaw = container.dataset.onPeriod;
  if (onPeriodRaw === undefined) { showToast('Please select yes or not today', 'error'); return; }
  const onPeriod = onPeriodRaw === 'true';
  if (!state.logs[periodLoggingDate]) state.logs[periodLoggingDate] = {};
  state.logs[periodLoggingDate].period = {
    onPeriod,
    flow:     onPeriod ? (selectedFlow || null) : null,
    symptoms: onPeriod ? selectedSymptoms : []
  };
  // Update cycle last period start if this is confirmed period day
  if (onPeriod) {
    if (!state.cycle) state.cycle = { cycleLength: 28 };
    // Only update if this date is before or equal to today and is new period start
    if (!state.cycle.lastPeriodStart || periodLoggingDate > state.cycle.lastPeriodStart) {
      state.cycle.lastPeriodStart = periodLoggingDate;
    }
  }
  saveState();
  closeModal('modal-period');
  showToast(onPeriod ? 'Period logged 🌸' : 'Logged ✅');
  if (currentPage==='today')   renderToday();
  if (currentPage==='history') renderHistory();
}

// ══════════════════════════════════════════════════════════════
//  DAY DETAIL MODAL
// ══════════════════════════════════════════════════════════════
function showDayDetail(ds) {
  const tot  = dayTotals(ds);
  const goal = state.profile.calorieGoal;
  const diff = tot.calories - goal;
  const imp  = tot.meals.length > 0 ? bodyImpact(goal - tot.calories) : null;
  const sl   = state.logs[ds]?.sleep;
  const per  = state.logs[ds]?.period;

  const sleepSection = sl ? `
    <div class="mini-impact" style="border-left:3px solid var(--sleep)">
      <strong>😴 ${sl.hours}h sleep — ${qualityEmoji(sl.quality)} ${sl.quality}</strong><br>
      ${sleepImpact(sl.hours, sl.quality)}
    </div>` : '';

  const periodSection = per ? `
    <div class="mini-impact" style="border-left:3px solid var(--period)">
      <strong>${per.onPeriod ? '🌸 Period day' : '✓ Not on period'}${per.flow ? ` · ${per.flow} flow` : ''}</strong>
      ${per.symptoms?.length ? `<br>Symptoms: ${per.symptoms.join(', ')}` : ''}
    </div>` : '';

  document.getElementById('modal-day-content').innerHTML = `
    <div class="day-detail-header">
      <h2>${formatLong(ds)}</h2>
      <button class="modal-close" onclick="closeModal('modal-day')">×</button>
    </div>
    ${tot.meals.length===0 && !sl && !per ? `
      <div class="empty-state">
        <div class="empty-icon">📋</div>
        <div class="empty-text">Nothing logged this day</div>
      </div>` : `
      ${tot.meals.length > 0 ? `
      <div class="day-summary">
        <div class="day-cal-total">${tot.calories} kcal</div>
        <div class="day-cal-diff ${diff>0?'over':'under'}">${diff>0?'+':''}${diff} vs goal</div>
      </div>
      ${imp?`<div class="mini-impact" style="border-left:3px solid ${imp.color}"><strong>${imp.emoji} ${imp.title}</strong><br>${imp.msg}</div>`:''}
      <div class="day-macros-row">
        <span class="macro-badge protein">${tot.protein}g P</span>
        <span class="macro-badge carbs">${tot.carbs}g C</span>
        <span class="macro-badge fat">${tot.fat}g F</span>
      </div>
      ${tot.meals.map(m=>`
        <div class="meal-card card">
          <div class="meal-info">
            <div class="meal-name">${esc(m.name)}</div>
            <div class="meal-macros">
              <span class="macro-badge protein">${m.protein||0}g P</span>
              <span class="macro-badge carbs">${m.carbs||0}g C</span>
              <span class="macro-badge fat">${m.fat||0}g F</span>
            </div>
          </div>
          <div class="meal-right">
            <div class="meal-calories">${m.calories||0}</div>
            <div class="meal-cal-label">kcal</div>
          </div>
        </div>`).join('')}
      ` : ''}
      ${sleepSection}
      ${periodSection}
    `}
    <button class="btn-primary" style="margin-top:14px" onclick="closeModal('modal-day');openLogMeal('${ds}')">+ Add Meal to This Day</button>`;

  document.getElementById('modal-day').classList.add('open');
}

// ══════════════════════════════════════════════════════════════
//  MODALS & TOAST
// ══════════════════════════════════════════════════════════════
function closeModal(id)  { document.getElementById(id).classList.remove('open'); }
function closeModalOnBackdrop(e, id) { if (e.target===e.currentTarget) closeModal(id); }

document.addEventListener('keydown', e=>{
  if (e.key==='Escape') document.querySelectorAll('.modal-overlay.open').forEach(m=>m.classList.remove('open'));
});

function showToast(msg, type='success') {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = `toast${type==='error'?' error':''}`;
  t.textContent = msg;
  document.body.appendChild(t);
  requestAnimationFrame(()=>requestAnimationFrame(()=>t.classList.add('show')));
  setTimeout(()=>{ t.classList.remove('show'); setTimeout(()=>t.remove(),300); }, 2800);
}

// ── Escape HTML to prevent XSS ─────────────────────────────
function esc(str) {
  return String(str||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ══════════════════════════════════════════════════════════════
//  SETUP WIZARD
// ══════════════════════════════════════════════════════════════
let setupStep = 0;
let setupData = {};

const TOTAL_STEPS_BASE = 3; // name/age/sex · body · goal (cycle added if female)

function totalSteps() {
  return (setupData.sex === 'female' || setupData.sex === 'other') ? 4 : 3;
}

function initSetup() {
  setupStep = 0;
  setupData = {};
  document.getElementById('setup-screen').classList.remove('hidden');
  document.getElementById('main-app').classList.add('hidden');
  renderSetupStep();
}

function renderSetupStep() {
  const el = document.getElementById('setup-content');
  const total = totalSteps();
  const dots  = Array.from({length:total},(_,i)=>
    `<div class="setup-dot ${i<setupStep?'done':i===setupStep?'active':''}"></div>`
  ).join('');

  let content = '';

  // ── Step 0: Name, age, sex
  if (setupStep === 0) {
    content = `
      <div class="setup-logo">🌸</div>
      <div class="setup-title">Bloom</div>
      <div class="setup-subtitle">Your personal health coach — warm guidance, not just numbers</div>
      <div class="setup-card">
        <div class="setup-progress">${dots}</div>
        <div class="setup-step-label">Step 1 of ${total} · The basics</div>
        <h2>Let's get to know you ✨</h2>
        <div class="setup-form-group">
          <label>Your Name (optional)</label>
          <input type="text" id="s-name" placeholder="e.g., Alex" autocomplete="given-name" value="${esc(setupData.name||'')}">
        </div>
        <div class="setup-form-group">
          <label>Your Age</label>
          <input type="number" id="s-age" placeholder="e.g., 28" min="13" max="120" value="${setupData.age||''}">
        </div>
        <div class="setup-form-group">
          <label>Biological Sex <span style="font-weight:400;text-transform:none">(affects calorie calculations)</span></label>
          <div class="option-picker">
            <button class="option-btn ${setupData.sex==='female'?'active':''}" onclick="setupSelectSex('female')">Female</button>
            <button class="option-btn ${setupData.sex==='male'  ?'active':''}" onclick="setupSelectSex('male')">Male</button>
            <button class="option-btn ${setupData.sex==='other' ?'active':''}" onclick="setupSelectSex('other')">Other</button>
          </div>
        </div>
        <div class="setup-nav">
          <button class="btn-setup-next" onclick="setupNext()">Continue →</button>
        </div>
      </div>`;

  // ── Step 1: Body stats
  } else if (setupStep === 1) {
    const isMetric = setupData.units === 'metric';
    content = `
      <div class="setup-logo">💪</div>
      <div class="setup-title">Your Body</div>
      <div class="setup-subtitle">This helps us calculate your exact calorie needs</div>
      <div class="setup-card">
        <div class="setup-progress">${dots}</div>
        <div class="setup-step-label">Step 2 of ${total} · Body stats</div>
        <h2>Tell us about your body 📏</h2>
        <div class="setup-form-group">
          <label>Units</label>
          <div class="unit-toggle">
            <button class="${!isMetric?'active':''}" onclick="setupToggleUnits('imperial')">Imperial (lbs, ft)</button>
            <button class="${isMetric?'active':''}"  onclick="setupToggleUnits('metric')">Metric (kg, cm)</button>
          </div>
        </div>
        <div class="setup-form-group">
          <label>Current Weight (${isMetric?'kg':'lbs'})</label>
          <input type="number" id="s-weight" placeholder="${isMetric?'e.g., 65':'e.g., 143'}"
            value="${setupData.weightDisplay||''}" step="${isMetric?'0.1':'1'}">
        </div>
        <div class="setup-form-group">
          <label>Height (${isMetric?'cm':'ft &amp; inches'})</label>
          ${isMetric ? `
            <input type="number" id="s-height-cm" placeholder="e.g., 165" value="${setupData.heightDisplay||''}">
          ` : `
            <div class="height-row">
              <div class="setup-form-group">
                <label>Feet</label>
                <input type="number" id="s-height-ft" placeholder="5" min="3" max="8" value="${setupData.heightFt||''}">
              </div>
              <div class="setup-form-group">
                <label>Inches</label>
                <input type="number" id="s-height-in" placeholder="5" min="0" max="11" value="${setupData.heightIn||''}">
              </div>
            </div>
          `}
        </div>
        <div class="setup-form-group">
          <label>Activity Level</label>
          <div class="activity-grid">
            <div class="activity-card ${setupData.activity==='sedentary'?'active':''}" onclick="setupSelectActivity('sedentary')">
              <div class="activity-card-icon">🪑</div>
              <div class="activity-card-label">Sedentary</div>
              <div class="activity-card-desc">Desk job, little exercise</div>
            </div>
            <div class="activity-card ${setupData.activity==='light'?'active':''}" onclick="setupSelectActivity('light')">
              <div class="activity-card-icon">🚶</div>
              <div class="activity-card-label">Light</div>
              <div class="activity-card-desc">Exercise 1–3x/week</div>
            </div>
            <div class="activity-card ${setupData.activity==='moderate'?'active':''}" onclick="setupSelectActivity('moderate')">
              <div class="activity-card-icon">🏃</div>
              <div class="activity-card-label">Moderate</div>
              <div class="activity-card-desc">Exercise 3–5x/week</div>
            </div>
            <div class="activity-card ${setupData.activity==='active'?'active':''}" onclick="setupSelectActivity('active')">
              <div class="activity-card-icon">🏋️</div>
              <div class="activity-card-label">Very Active</div>
              <div class="activity-card-desc">Intense 6–7x/week</div>
            </div>
          </div>
        </div>
        <div class="setup-nav">
          <button class="btn-setup-back" onclick="setupBack()">← Back</button>
          <button class="btn-setup-next" onclick="setupNext()">Continue →</button>
        </div>
      </div>`;

  // ── Step 2: Goal & calorie preview
  } else if (setupStep === 2) {
    let recommended = 2000;
    if (setupData.weightKg && setupData.heightCm && setupData.age) {
      const bmr  = calcBMR(setupData.weightKg, setupData.heightCm, setupData.age, setupData.sex);
      const tdee = calcTDEE(bmr, setupData.activity||'light');
      recommended = calcCalorieGoal(tdee, setupData.goal||'maintain');
    }
    setupData.recommendedCals = recommended;

    content = `
      <div class="setup-logo">🎯</div>
      <div class="setup-title">Your Goal</div>
      <div class="setup-subtitle">What are you working towards?</div>
      <div class="setup-card">
        <div class="setup-progress">${dots}</div>
        <div class="setup-step-label">Step 3 of ${total} · Your goal</div>
        <h2>What matters most to you? 🌟</h2>
        <div class="goal-grid">
          <div class="goal-card ${setupData.goal==='loss'?'active':''}" onclick="setupSelectGoal('loss')">
            <div class="goal-card-icon">🔻</div>
            <div><div class="goal-card-title">Lose Weight</div><div class="goal-card-desc">Create a healthy calorie deficit</div></div>
          </div>
          <div class="goal-card ${setupData.goal==='maintain'?'active':''}" onclick="setupSelectGoal('maintain')">
            <div class="goal-card-icon">➡️</div>
            <div><div class="goal-card-title">Maintain Weight</div><div class="goal-card-desc">Keep my current weight</div></div>
          </div>
          <div class="goal-card ${setupData.goal==='gain'?'active':''}" onclick="setupSelectGoal('gain')">
            <div class="goal-card-icon">💪</div>
            <div><div class="goal-card-title">Build Muscle</div><div class="goal-card-desc">Fuel gains with a small surplus</div></div>
          </div>
          <div class="goal-card ${setupData.goal==='health'?'active':''}" onclick="setupSelectGoal('health')">
            <div class="goal-card-icon">❤️</div>
            <div><div class="goal-card-title">Feel Healthier</div><div class="goal-card-desc">Balanced, sustainable nutrition</div></div>
          </div>
        </div>
        <div class="calorie-preview">
          <div class="calorie-preview-num" id="cal-preview-num">${recommended}</div>
          <div class="calorie-preview-label">kcal per day — your personalised goal</div>
          <div class="calorie-preview-edit">
            Want to adjust? Change it here:
            <input type="number" id="s-custom-cals" value="${recommended}" min="500" max="10000" step="50"
              oninput="setupData.customCals=parseInt(this.value)||${recommended}">
          </div>
        </div>
        <div class="setup-nav">
          <button class="btn-setup-back" onclick="setupBack()">← Back</button>
          <button class="btn-setup-next" onclick="setupNext()">${total > 3 ? 'Continue →' : "Let's go! 🌸"}</button>
        </div>
      </div>`;

  // ── Step 3: Cycle tracking (only if female/other)
  } else if (setupStep === 3) {
    content = `
      <div class="setup-logo">🌸</div>
      <div class="setup-title">Cycle Tracking</div>
      <div class="setup-subtitle">Optional — but super helpful for understanding your energy and hunger</div>
      <div class="setup-card">
        <div class="setup-progress">${dots}</div>
        <div class="setup-step-label">Step 4 of ${total} · Your cycle</div>
        <h2>Track your menstrual cycle? 🌙</h2>
        <p style="font-size:14px;color:#6B7280;line-height:1.6;margin-bottom:18px">
          Your cycle affects your energy, hunger, mood, and metabolism throughout the month.
          Bloom can explain what's happening and tailor its guidance to where you are in your cycle.
        </p>
        <div class="toggle-row">
          <label>Enable cycle tracking</label>
          <label class="toggle-switch">
            <input type="checkbox" id="s-track-cycle" ${setupData.trackCycle?'checked':''} onchange="setupData.trackCycle=this.checked;renderSetupStep()">
            <div class="toggle-track"></div>
          </label>
        </div>
        ${setupData.trackCycle ? `
        <div class="setup-form-group" style="margin-top:16px">
          <label>When did your last period start?</label>
          <input type="date" id="s-period-start" value="${setupData.lastPeriodStart||''}" max="${todayStr()}">
        </div>
        <div class="setup-form-group">
          <label>Average cycle length</label>
          <input type="number" id="s-cycle-len" value="${setupData.cycleLength||28}" min="21" max="40">
          <div class="setup-hint">Most cycles are 21–35 days. The average is 28.</div>
        </div>` : ''}
        <div class="setup-nav">
          <button class="btn-setup-back" onclick="setupBack()">← Back</button>
          <button class="btn-setup-next" onclick="setupNext()">Let's go! 🌸</button>
        </div>
      </div>`;
  }

  el.innerHTML = content;
}

function setupSelectSex(sex) {
  setupData.sex = sex;
  document.querySelectorAll('#setup-content .option-btn').forEach((b,i)=>{
    b.classList.toggle('active', ['female','male','other'][i]===sex);
  });
}

function setupToggleUnits(units) {
  setupData.units = units;
  renderSetupStep();
}

function setupSelectActivity(act) {
  setupData.activity = act;
  document.querySelectorAll('.activity-card').forEach(c=>{
    c.classList.toggle('active', c.onclick?.toString().includes(`'${act}'`));
  });
}

function setupSelectGoal(goal) {
  setupData.goal = goal;
  document.querySelectorAll('.goal-card').forEach(c=>{
    c.classList.toggle('active', c.onclick?.toString().includes(`'${goal}'`));
  });
  // Recalculate recommended calories
  if (setupData.weightKg && setupData.heightCm && setupData.age) {
    const bmr  = calcBMR(setupData.weightKg, setupData.heightCm, setupData.age, setupData.sex);
    const tdee = calcTDEE(bmr, setupData.activity||'light');
    const rec  = calcCalorieGoal(tdee, goal);
    setupData.recommendedCals = rec;
    const el = document.getElementById('cal-preview-num');
    if (el) el.textContent = rec;
    const inp = document.getElementById('s-custom-cals');
    if (inp) inp.value = rec;
  }
}

function setupNext() {
  // Validate and collect current step data
  if (setupStep === 0) {
    const name = document.getElementById('s-name').value.trim();
    const age  = parseInt(document.getElementById('s-age').value);
    if (!age || age < 13 || age > 120) { showToast('Please enter your age (13–120)', 'error'); return; }
    if (!setupData.sex) { showToast('Please select your biological sex', 'error'); return; }
    setupData.name = name;
    setupData.age  = age;

  } else if (setupStep === 1) {
    const isMetric = setupData.units === 'metric';
    let weightKg, heightCm;
    if (isMetric) {
      weightKg = parseFloat(document.getElementById('s-weight').value);
      heightCm = parseFloat(document.getElementById('s-height-cm').value);
      setupData.weightDisplay = weightKg;
      setupData.heightDisplay = heightCm;
    } else {
      const lbs = parseFloat(document.getElementById('s-weight').value);
      const ft  = parseInt(document.getElementById('s-height-ft').value)||0;
      const ins = parseInt(document.getElementById('s-height-in').value)||0;
      weightKg  = lbs * 0.4536;
      heightCm  = (ft*12 + ins) * 2.54;
      setupData.weightDisplay = lbs;
      setupData.heightFt      = ft;
      setupData.heightIn      = ins;
    }
    if (!weightKg || weightKg < 20) { showToast('Please enter your weight', 'error'); return; }
    if (!heightCm || heightCm < 90) { showToast('Please enter your height', 'error'); return; }
    if (!setupData.activity) { showToast('Please select your activity level', 'error'); return; }
    setupData.weightKg = weightKg;
    setupData.heightCm = heightCm;

  } else if (setupStep === 2) {
    if (!setupData.goal) { showToast('Please select your goal', 'error'); return; }
    const customCals = parseInt(document.getElementById('s-custom-cals')?.value);
    setupData.finalCals = customCals || setupData.recommendedCals || 2000;

  } else if (setupStep === 3) {
    if (setupData.trackCycle) {
      const start = document.getElementById('s-period-start')?.value;
      const len   = parseInt(document.getElementById('s-cycle-len')?.value)||28;
      setupData.lastPeriodStart = start || null;
      setupData.cycleLength = len;
    }
    completeSetup(); return;
  }

  const total = totalSteps();
  if (setupStep === 2 && total === 3) { completeSetup(); return; }
  setupStep++;
  renderSetupStep();
  document.getElementById('setup-screen').scrollTo({top:0,behavior:'smooth'});
}

function setupBack() {
  if (setupStep > 0) { setupStep--; renderSetupStep(); }
}

function completeSetup() {
  const cals   = setupData.finalCals || 2000;
  const macros = calcMacroGoals(cals, setupData.weightKg||65, setupData.goal||'maintain');

  state.profile = {
    name:         setupData.name || '',
    age:          setupData.age  || 25,
    sex:          setupData.sex  || 'other',
    weightKg:     setupData.weightKg || 65,
    heightCm:     setupData.heightCm || 165,
    activity:     setupData.activity || 'light',
    goal:         setupData.goal     || 'maintain',
    units:        setupData.units    || 'imperial',
    trackCycle:   setupData.trackCycle || false,
    calorieGoal:  cals,
    proteinGoal:  macros.protein,
    carbGoal:     macros.carbs,
    fatGoal:      macros.fat,
  };

  if (setupData.trackCycle && setupData.lastPeriodStart) {
    state.cycle = {
      lastPeriodStart: setupData.lastPeriodStart,
      cycleLength:     setupData.cycleLength || 28
    };
  }

  saveState();
  document.getElementById('setup-screen').classList.add('hidden');
  document.getElementById('main-app').classList.remove('hidden');
  showPage('today');
  registerSW();
  showToast(`Welcome to Bloom${state.profile.name ? ', '+state.profile.name : ''}! 🌸`);
}

// ══════════════════════════════════════════════════════════════
//  SERVICE WORKER & INIT
// ══════════════════════════════════════════════════════════════
function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(()=>{});
  }
}

function init() {
  loadState();
  if (!state.profile) {
    initSetup();
  } else {
    document.getElementById('setup-screen').classList.add('hidden');
    document.getElementById('main-app').classList.remove('hidden');
    showPage('today');
    registerSW();
  }
}

document.addEventListener('DOMContentLoaded', init);
