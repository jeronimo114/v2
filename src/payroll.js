const toNumber = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseJsonMaybe = (value) => {
  if (!value) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch (error) {
    return null;
  }
};

export const getHourlyRate = (wave) => {
  const source = parseJsonMaybe(wave?.salary_reference_source) || {};
  const fullDayHours =
    toNumber(wave?.full_day_hours_threshold) ||
    toNumber(wave?.planned_hours_per_day) ||
    8;
  const hourlyFromSource = toNumber(source.hourly_rate);
  if (hourlyFromSource > 0) return hourlyFromSource;
  const monthlySalary = toNumber(source.monthly_salary);
  if (monthlySalary > 0) {
    return monthlySalary / (30 * fullDayHours);
  }
  return 0;
};

const normalizeSurchargeValue = (value) => {
  const numeric = toNumber(value);
  if (numeric > 10) return numeric / 100;
  return numeric;
};

const shouldApplyRule = (rule, dayLog) => {
  if (!rule) return false;
  if (rule.active === false) return false;
  if (rule.type === 'HOLIDAY') return !!dayLog.is_holiday;
  if (rule.type === 'SUNDAY') return !!dayLog.is_sunday;
  return true;
};

const getDayHoursBasis = (plannedHours, fullDayHours) => {
  if (!plannedHours) return 0;
  if (!fullDayHours) return plannedHours;
  return plannedHours < fullDayHours ? plannedHours : fullDayHours;
};

export const computeDayPayroll = ({ dayLog, wave, rules = [], mode = 'ACTUAL' }) => {
  const headcountRaw = toNumber(wave?.payroll_headcount, 1);
  const headcount = headcountRaw > 0 ? headcountRaw : 1;
  const plannedHours = toNumber(dayLog.planned_hours);
  const fullDayHours =
    toNumber(wave?.full_day_hours_threshold) ||
    toNumber(wave?.planned_hours_per_day) ||
    8;
  const hoursWorked = mode === 'PROJECTED' ? plannedHours : toNumber(dayLog.hours_worked);
  const absenceHours = mode === 'PROJECTED' ? 0 : toNumber(dayLog.absence_hours);
  const payableHours = Math.max(0, hoursWorked - absenceHours);
  const hourlyRate = getHourlyRate(wave);
  const baseAmount = payableHours * hourlyRate;
  const dayHoursBasis = getDayHoursBasis(plannedHours, fullDayHours);
  const isShortDay = plannedHours > 0 && plannedHours < fullDayHours;

  let surchargeAmount = 0;
  const appliedRules = [];

  rules.forEach((rule) => {
    if (!shouldApplyRule(rule, dayLog)) return;
    if (payableHours <= 0) return;

    const appliesTo = rule.applies_to || 'HOURS';
    const base =
      appliesTo === 'DAY'
        ? dayHoursBasis * hourlyRate
        : payableHours * hourlyRate;
    if (base <= 0) return;

    const factor = normalizeSurchargeValue(rule.multiplier_or_percent);
    if (factor <= 0) return;

    const surcharge = factor < 1 ? base * factor : base * (factor - 1);
    surchargeAmount += surcharge;

    appliedRules.push({
      rule_id: rule.id,
      type: rule.type,
      applies_to: appliesTo,
      factor,
      base,
      surcharge
    });
  });

  const totalAmount = baseAmount + surchargeAmount;
  const totalHours = payableHours * headcount;
  const baseTotal = baseAmount * headcount;
  const surchargeTotal = surchargeAmount * headcount;
  const total = totalAmount * headcount;

  return {
    payableHours: totalHours,
    baseAmount: baseTotal,
    surchargeAmount: surchargeTotal,
    totalAmount: total,
    hourlyRate,
    dayHoursBasis,
    isShortDay,
    appliedRules,
    headcount,
    perAgent: {
      payableHours,
      baseAmount,
      surchargeAmount,
      totalAmount
    }
  };
};

export const computePayrollTotals = ({ wave, dayLogs = [], rules = [], type = 'ACTUAL' }) => {
  const mode = type === 'PROJECTED' ? 'PROJECTED' : 'ACTUAL';
  const breakdown = [];
  let totalAmount = 0;
  let baseAmount = 0;
  let surchargeAmount = 0;

  dayLogs.forEach((dayLog) => {
    const dayCalc = computeDayPayroll({ dayLog, wave, rules, mode });
    const entry = {
      date: dayLog.date,
      planned_hours: toNumber(dayLog.planned_hours),
      hours_worked: toNumber(dayLog.hours_worked),
      absence_hours: toNumber(dayLog.absence_hours),
      payable_hours: dayCalc.payableHours,
      base_amount: dayCalc.baseAmount,
      surcharge_amount: dayCalc.surchargeAmount,
      total_amount: dayCalc.totalAmount,
      applied_rules: dayCalc.appliedRules,
      headcount: dayCalc.headcount,
      per_agent: dayCalc.perAgent,
      is_holiday: !!dayLog.is_holiday,
      is_sunday: !!dayLog.is_sunday
    };
    breakdown.push(entry);
    totalAmount += dayCalc.totalAmount;
    baseAmount += dayCalc.baseAmount;
    surchargeAmount += dayCalc.surchargeAmount;
  });

  return {
    totalAmount,
    baseAmount,
    surchargeAmount,
    breakdown,
    hourlyRate: getHourlyRate(wave)
  };
};
