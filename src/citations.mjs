const citationHeader = /^@([a-z]+)\s*\{\s*([^\s{},]+)\s*,/i;
const kinds = new Set(['article','book','incollection','inproceedings','proceedings','inbook','misc','phdthesis','mastersthesis','techreport','unpublished','manual','booklet']);

// AMS exports are single brace-delimited entries. Keep their key and TeX intact.
function importedCitation(value, id) {
  const bib = typeof value === 'string' ? value.trim() : '';
  const header = citationHeader.exec(bib);
  if (!header || !kinds.has(header[1].toLowerCase())) {
    throw new Error(id + ': paste one complete MathSciNet BibTeX entry');
  }
  let depth = 1;
  for (let i = header[0].length; i < bib.length; i++) {
    if (bib[i] === '\\') { i++; continue; }
    if (bib[i] === '{') depth++;
    if (bib[i] === '}' && --depth === 0) {
      if (i !== bib.length - 1) break;
      return {bib: bib + '\n', key: header[2], source: 'MathSciNet'};
    }
  }
  throw new Error(id + ': paste one complete MathSciNet BibTeX entry');
}

const escapeText = s => String(s).replace(/[\\{}%&#_$~^]/g, c => ({
  '\\':'\\textbackslash{}','{':'\\{','}':'\\}','%':'\\%','&':'\\&',
  '#':'\\#','_':'\\_','$':'\\$','~':'\\textasciitilde{}','^':'\\textasciicircum{}'
})[c]);

function journalReference(reference) {
  const r = (reference || '').trim().replace(/\.$/, '');
  // These are the formats used by the site's display references.
  const range = '(?:Paper No\\. |Art\\. No\\. |Article |pp\\. )?[A-Z]?\\d+(?:[–—-]+\\d+)?';
  const issueAndPages = new RegExp('^(.*?) (\\d+)(?: \\(((?:19|20)\\d{2})\\))?(?:(?: \\((\\d+)\\)|, no\\. (\\d+)))?, (' + range + ')(?:, \\d+ pp\\.)?$','i');
  const standard = r.match(issueAndPages);
  if(standard) return {journal:standard[1],volume:standard[2],year:standard[3],number:standard[4]||standard[5],pages:standard[6]};
  const alternate = r.match(/^(.*?) \((\d+)\) pp\. ([A-Z]?\d+(?:[–—-]+\d+)?)$/);
  if(alternate) return {journal:alternate[1],volume:alternate[2],pages:alternate[3]};
  const article = r.match(/^(.*?) (\d+) (\d{5,})$/);
  if(article) return {journal:article[1],volume:article[2],pages:'Paper No. '+article[3]};
  return null;
}

export function paperCitation(p, {mathscinet = {}, chapters = {}} = {}) {
  if (p.mathscinet_bibtex != null && typeof p.mathscinet_bibtex !== 'string') {
    throw new Error(p.id + ': MathSciNet BibTeX must be text');
  }
  if (p.status === 'published') {
    const saved = p.mathscinet_bibtex?.trim() || mathscinet[p.id];
    if (saved) return importedCitation(saved, p.id);
  }
  const key = 'soberon-' + p.year + '-' + p.id;
  const journal = p.status === 'published' ? journalReference(p.reference) : null;
  const chapter = p.status === 'published' ? chapters[p.id] : null;
  const fields = {title: '{'+escapeText(p.title)+'}', author:p.authors.map(escapeText).join(' and '),
    year:p.publication_year || journal?.year || p.year};
  if (journal){
    fields.journal = escapeText(journal.journal);
    fields.volume = journal.volume;
    if(journal.number) fields.number = journal.number;
    fields.pages = escapeText(journal.pages.replace(/[–—-]+/g,'--'));
  }
  if(chapter)for(const k of ['booktitle','editor','publisher','address','pages','isbn','url']){
    if(chapter[k])fields[k]=k==='url'?chapter[k]:escapeText(chapter[k]);
  }
  if(p.doi) { fields.doi=p.doi; fields.url='https://doi.org/'+p.doi; }
  if(p.arxiv && !journal && !chapter){fields.eprint=p.arxiv;fields.archivePrefix='arXiv';fields.url ||= 'https://arxiv.org/abs/'+p.arxiv;}
  if(p.reference && !journal && !chapter)fields.note=escapeText(p.reference);
  const type = chapter ? 'incollection' : journal ? 'article' : 'misc';
  return {bib:'@'+type+'{'+key+',\n'+Object.entries(fields).map(([k,v])=>'  '+k+' = {'+v+'}').join(',\n')+'\n}\n',
    key,source:chapter ? 'Book metadata' : journal ? 'Journal metadata' : 'Site metadata'};
}

export function citationCatalog(papers, bibliography = {}) {
  const used = new Map();
  return new Map(papers.map(p => {
    const citation = paperCitation(p, bibliography);
    const key = citation.key.toLowerCase();
    if(used.has(key)) throw new Error('Duplicate BibTeX key '+citation.key+' for '+used.get(key)+' and '+p.id);
    used.set(key, p.id);
    return [p.id, citation];
  }));
}
