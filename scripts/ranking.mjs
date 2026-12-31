// Подреждане на колите по отзиви + обединяване, когато шофьор е сменил колата си (напр. заради сервиз).
// Правилата са в merged-cars.json: { "car": новата кола, "countsFor": оригиналната, "since": ден, "until": ден (по желание) }.
// Отзивите на двете се събират и се показват под оригиналната кола във всеки период, който засяга дните since–until.

// Правилата, които важат за период [from, to] ("YYYY-MM-DD", включително): Map номер → оригинална кола
export function mergesFor(rules, from, to) {
  const map = new Map(rules.filter(r => r.since <= to && (!r.until || r.until >= from)).map(r => [Number(r.car), Number(r.countsFor)]));
  for (const [car, original] of map) {
    if (!(car > 0 && original > 0) || car === original || map.has(original)) {
      throw new Error(`merged-cars.json: грешно правило ${car} → ${original} (countsFor трябва да е оригиналната кола)`);
    }
  }
  return map;
}

// [{number, count}] → [{car: '#2511', reviews}], най-много отзиви отгоре; при равен брой по-малкият номер е по-напред (както в Ratestar)
export function rank(counts, merges = new Map()) {
  const sum = new Map();
  for (const { number, count } of counts) {
    if (!(count > 0)) continue;
    const car = merges.get(Number(number)) ?? Number(number);
    sum.set(car, (sum.get(car) ?? 0) + count);
  }
  return [...sum].sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([car, reviews]) => ({ car: '#' + String(car).padStart(4, '0'), reviews }));
}

// Период без пропуснатите часове: { start, end } и [{ from, to }] (Date) → парчетата, които остават (началото е включително, краят е изключителен)
export function splitAround({ start, end }, ignored) {
  let pieces = [{ start, end }];
  for (const { from, to } of ignored) {
    if (!(from < to)) throw new Error('ignored-hours.json: „from“ трябва да е преди „to“');
    pieces = pieces.flatMap(p => from >= p.end || to <= p.start ? [p] : [{ start: p.start, end: from }, { start: to, end: p.end }].filter(x => x.start < x.end));
  }
  return pieces;
}
