const INSTRUMENTS = ['Drums', 'Piano', 'Voice', 'Guitar', 'Bass'];

const canonicalize = value => {
  const instrument = String(value || '').trim();
  return INSTRUMENTS.find(item => item.toLowerCase() === instrument.toLowerCase()) || '';
};

const parseInstruments = value => {
  const entries = Array.isArray(value) ? value : String(value || '').split(',');
  const instruments = entries.flatMap(entry => {
    const value = String(entry || '').trim();
    if (/^guitar\s*(?:&|and|\/)\s*bass$/i.test(value)) return ['Guitar', 'Bass'];
    const canonical = canonicalize(value);
    return canonical ? [canonical] : [];
  });
  return [...new Set(instruments)];
};

const lessonInstruments = (selected, coachInstruments) => {
  const instrument = canonicalize(selected);
  return instrument ? [instrument] : parseInstruments(coachInstruments);
};

module.exports = { INSTRUMENTS, parseInstruments, lessonInstruments };