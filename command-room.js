'use strict';

const copy = {
  ar: {
    customers: 'العملاء', suppliers: 'الموردون', mail: 'المراسلات', tasks: 'مهام الوكيلين وتقاريرهما',
    name: 'اسم الشركة', email: 'البريد الإلكتروني', note: 'ملخص المراسلة', date: 'موعد المتابعة',
    issue: 'وصف المشكلة', save: 'حفظ', add: 'إضافة', refresh: 'تحديث', reopen: 'إعادة فتح',
    open: 'مفتوحة', closed: 'مغلقة', new: 'جديد', active: 'نشط', incoming: 'واردة', outgoing: 'صادرة',
    queued: 'بانتظار الوكيل', running: 'قيد التنفيذ', done: 'مكتملة', blocked: 'متعطلة',
    instruction: 'المهمة المطلوبة', agent: 'الوكيل', contact: 'الشركة', direction: 'الاتجاه',
    empty: 'لا توجد سجلات', loaded: 'البيانات مشتركة بين مصطفى ومريم',
    failed: 'تعذر الاتصال بقاعدة البيانات أو تغيّر السجل. حدّث الصفحة ثم جرّب مجدداً.',
    saved: 'تم الحفظ', unavailable: 'جارٍ تحميل الأهداف…', invalid: 'تحقق من الحقول المطلوبة'
  },
  fr: {
    customers: 'Clients', suppliers: 'Fournisseurs', mail: 'Correspondance', tasks: 'Missions et rapports des agents',
    name: 'Nom de l’entreprise', email: 'Adresse e-mail', note: 'Résumé de la correspondance', date: 'Date de relance',
    issue: 'Description du problème', save: 'Enregistrer', add: 'Ajouter', refresh: 'Actualiser', reopen: 'Rouvrir',
    open: 'Ouvert', closed: 'Fermé', new: 'Nouveau', active: 'Actif', incoming: 'Entrant', outgoing: 'Sortant',
    queued: 'En attente de l’agent', running: 'En cours', done: 'Terminé', blocked: 'Bloqué',
    instruction: 'Mission demandée', agent: 'Agent', contact: 'Entreprise', direction: 'Sens',
    empty: 'Aucun enregistrement', loaded: 'Données partagées entre Mustafa et Maryam',
    failed: 'Connexion indisponible ou fiche modifiée. Actualisez puis réessayez.',
    saved: 'Enregistré', unavailable: 'Chargement des objectifs…', invalid: 'Vérifiez les champs obligatoires'
  }
};

const room = e('command-room');
const roomStatus = document.createElement('p');
roomStatus.setAttribute('role', 'status');
e('agents').before(roomStatus);
const refreshButton = document.createElement('button');
refreshButton.type = 'button';
roomStatus.after(refreshButton);
refreshButton.onclick = () => refreshRoom(true);

const sections = {};
const agents = { EU: 'MERCATOR — Mustafa', DZ: 'MERCATOR DZ — Maryam' };
const drafts = new Map();
let snapshot;
let generation = 0;
let loading = false;
let notice = '';

function word(key) {
  return (copy[l] || copy.fr)[key];
}

function element(tag, content) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  return node;
}

function field(label, name, type, options) {
  const wrapper = element('label');
  wrapper.append(element('span', word(label)));
  const input = element(options ? 'select' : type === 'textarea' ? 'textarea' : 'input');
  input.name = name;
  if (input.tagName === 'INPUT') input.type = type;
  if (options) {
    for (const [value, title] of options) input.add(new Option(title, value));
  }
  input.required = !['email', 'date'].includes(type);
  if (type === 'textarea') input.maxLength = 2000;
  if (type === 'text') input.maxLength = 160;
  if (type === 'email') input.maxLength = 254;
  wrapper.append(input);
  return wrapper;
}

function options(values) {
  return values.map(value => [value, word(value)]);
}

function submitButton(label) {
  return element('button', word(label));
}

async function request(table, query, body, method = 'GET') {
  const response = await fetch(base + '/rest/v1/' + table + '?' + new URLSearchParams(query), {
    method,
    headers: { apikey: key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (!response.ok) throw new Error('Database request failed');
  return response.json();
}

function showNotice(message) {
  notice = message;
  roomStatus.textContent = message ? word(message) : '';
}

async function write(button, table, query, body, method, after) {
  if (!admin || !token || button.disabled) return;
  const current = generation;
  button.disabled = true;
  try {
    const rows = await request(table, query, body, method);
    if (rows.length !== 1) throw new Error('Expected one changed row');
    if (current !== generation) return;
    after?.();
    await refreshRoom(true);
    if (current === generation && notice === 'loaded') showNotice('saved');
  } catch {
    if (current === generation) showNotice('failed');
  } finally {
    button.disabled = false;
  }
}

const sources = {
  goals: ['mercator_agents', 'agent,target,completed', 'agent.asc'],
  issues: ['mercator_issues', 'id,description,resolved,created_at', 'resolved.asc,created_at.desc,id.desc'],
  contacts: ['mercator_contacts', 'id,kind,name,email,status', 'name.asc,id.asc'],
  mail: ['mercator_correspondence', 'id,contact_id,direction,note,follow_up,created_at', 'created_at.desc,id.desc'],
  tasks: ['mercator_agent_tasks', 'id,agent,instruction,status,report', 'created_at.desc,id.desc']
};

async function refreshRoom(force = false) {
  if (!admin || !token || (loading && !force)) return;
  const current = generation;
  const sequence = ++refreshRoom.sequence;
  loading = true;
  try {
    const results = await Promise.all(Object.entries(sources).map(async ([key, [table, select, order]]) => {
      const records = [];
      for (let offset = 0; ; offset += 100) {
        const page = await request(table, { select, order, limit: 100, offset });
        records.push(...page);
        if (page.length < 100) return [key, records];
        if (sequence !== refreshRoom.sequence || current !== generation) return [key, []];
      }
    }));
    if (current !== generation || sequence !== refreshRoom.sequence) return;
    const next = Object.fromEntries(results);
    if (JSON.stringify(snapshot) !== JSON.stringify(next)) {
      snapshot = next;
      renderRecords();
    }
    if (force || notice !== 'saved') showNotice('loaded');
  } catch {
    if (current === generation && sequence === refreshRoom.sequence) showNotice('failed');
  } finally {
    if (sequence === refreshRoom.sequence) loading = false;
  }
}
refreshRoom.sequence = 0;

function renderGoals() {
  [...e('agents').children].forEach((card, index) => {
    const agent = Object.keys(agents)[index];
    const goal = snapshot?.goals.find(row => row.agent === agent);
    const [target, completed] = card.querySelectorAll('input');
    const button = card.querySelector('button') || card.appendChild(submitButton('save'));
    button.textContent = word('save');
    target.max = completed.max = 2147483647;
    target.value = drafts.get(agent)?.target ?? goal?.target ?? '';
    completed.value = drafts.get(agent)?.completed ?? goal?.completed ?? '';
    target.disabled = completed.disabled = button.disabled = !goal;
    card.oninput = () => {
      if (!drafts.has(agent)) drafts.set(agent, { previous: goal });
      Object.assign(drafts.get(agent), { target: target.value, completed: completed.value });
      updateProgress();
    };
    button.onclick = () => {
      if (!target.value || !completed.value || !target.checkValidity() || !completed.checkValidity()) {
        showNotice('invalid');
        return;
      }
      const previous = drafts.get(agent)?.previous ?? goal;
      write(button, 'mercator_agents', {
        agent: 'eq.' + agent, target: 'eq.' + previous.target, completed: 'eq.' + previous.completed
      }, { target: +target.value, completed: +completed.value }, 'PATCH', () => drafts.delete(agent));
    };
    function updateProgress() {
      const bar = card.querySelector('progress');
      bar.max = Math.max(1, +target.value);
      bar.value = +completed.value;
      card.querySelector('p').textContent = goal ? Math.round(100 * completed.value / Math.max(1, target.value)) + '%' : word('unavailable');
    }
    updateProgress();
  });
}

function section(key, fields, submit) {
  const panel = element('div');
  panel.className = 'panel';
  const form = element('form');
  const button = submitButton('add');
  form.append(...fields, button);
  form.onsubmit = event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    for (const key of Object.keys(data)) data[key] = data[key].trim();
    if (Array.from(form.elements).some(input => input.required && !data[input.name])) {
      showNotice('invalid');
      return;
    }
    submit(button, data, () => form.reset());
  };
  const list = element('ul');
  list.className = 'records';
  panel.append(element('h2', word(key)), form, list);
  sections[key] = { form, list };
  room.append(panel);
}

function renderRoom() {
  const formValues = {};
  for (const [key, {form}] of Object.entries(sections)) formValues[key] = Object.fromEntries(new FormData(form));
  room.replaceChildren();
  refreshButton.textContent = word('refresh');
  e('issue-label').textContent = word('issue');
  showNotice(notice);
  for (const [key, kind] of [['customers', 'customer'], ['suppliers', 'supplier']]) {
    section(key, [field('name', 'name', 'text'), field('email', 'email', 'email')],
      (button, data, done) => write(button, 'mercator_contacts', {}, { ...data, kind }, 'POST', done));
  }
  section('mail', [field('contact', 'contact_id', 'text', []), field('direction', 'direction', 'text', options(['incoming', 'outgoing'])),
    field('note', 'note', 'textarea'), field('date', 'follow_up', 'date')],
    (button, data, done) => write(button, 'mercator_correspondence', {}, { ...data, follow_up: data.follow_up || null }, 'POST', done));
  section('tasks', [field('agent', 'agent', 'text', Object.entries(agents)), field('instruction', 'instruction', 'textarea')],
    (button, data, done) => write(button, 'mercator_agent_tasks', {}, data, 'POST', done));
  renderRecords();
  for (const [key, values] of Object.entries(formValues)) {
    for (const [name, value] of Object.entries(values)) {
      const input = sections[key].form.elements.namedItem(name);
      if (input && (input.tagName !== 'SELECT' || Array.from(input.options).some(option => option.value === value))) input.value = value;
    }
  }
}

function fillList(list, rows, build) {
  list.replaceChildren(...(rows.length ? rows.map(build) : [element('li', word('empty'))]));
}

function renderRecords() {
  renderGoals();
  const { issues = [], contacts = [], mail = [], tasks = [] } = snapshot || {};
  fillList(e('issues'), issues, row => {
    const item = element('li', row.description + ' · ' + word(row.resolved ? 'closed' : 'open'));
    const button = submitButton(row.resolved ? 'reopen' : 'closed');
    button.onclick = () => write(button, 'mercator_issues', { id: 'eq.' + row.id, resolved: 'eq.' + row.resolved },
      { resolved: !row.resolved }, 'PATCH');
    item.append(button);
    return item;
  });
  for (const [key, kind] of [['customers', 'customer'], ['suppliers', 'supplier']]) {
    fillList(sections[key].list, contacts.filter(row => row.kind === kind), row => {
      const item = element('li', [row.name, row.email].filter(Boolean).join(' · ') + ' ');
      const select = field('contact', 'status', 'text', options(['new', 'active', 'closed'])).querySelector('select');
      select.setAttribute('aria-label', row.name);
      select.value = row.status;
      select.onchange = () => {
        const value = select.value;
        select.value = row.status;
        write(select, 'mercator_contacts', { id: 'eq.' + row.id, status: 'eq.' + row.status }, { status: value }, 'PATCH');
      };
      item.append(select);
      return item;
    });
  }
  const picker = sections.mail.form.elements.namedItem('contact_id');
  const selected = picker.value;
  picker.replaceChildren(new Option(word('contact'), ''), ...contacts.map(row => new Option(row.name, row.id)));
  if (contacts.some(row => row.id === selected)) picker.value = selected;
  fillList(sections.mail.list, mail, row => element('li', [
    contacts.find(contact => contact.id === row.contact_id)?.name, word(row.direction),
    new Date(row.created_at).toLocaleDateString(l), row.follow_up && word('date') + ' ' + row.follow_up, row.note
  ].filter(Boolean).join(' · ')));
  fillList(sections.tasks.list, tasks, row => element('li', [
    agents[row.agent], word(row.status), row.instruction, row.report
  ].filter(Boolean).join('\n')));
}

e('issue-form').onsubmit = event => {
  event.preventDefault();
  const issue = e('issue');
  if (!issue.value.trim()) return showNotice('invalid');
  write(event.target.querySelector('button'), 'mercator_issues', {}, { description: issue.value.trim() }, 'POST', () => event.target.reset());
};

function clearRoom() {
  generation++;
  snapshot = undefined;
  loading = false;
  notice = '';
  drafts.clear();
  room.replaceChildren();
  for (const key of Object.keys(sections)) delete sections[key];
  roomStatus.textContent = '';
  e('issue-form').reset();
  e('issues').replaceChildren();
}
setInterval(() => { if (!document.hidden) refreshRoom(); }, 12000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshRoom(); });

const storefront = {
  en: ['Open email to request a quote', 'Send your request from your email app.', 'Auto parts', 'Hospitality supplies', 'Outdoor furniture'],
  fr: ['Ouvrir l’e-mail de demande', 'Envoyez votre demande depuis votre messagerie.', 'Pièces automobiles', 'Fournitures hôtelières', 'Mobilier extérieur'],
  nl: ['E-mail openen', 'Verstuur uw aanvraag vanuit uw e-mailapp.', 'Auto-onderdelen', 'Hotelbenodigdheden', 'Buitenmeubilair'],
  de: ['E-Mail öffnen', 'Senden Sie Ihre Anfrage über Ihre E-Mail-App.', 'Autoteile', 'Hotelbedarf', 'Gartenmöbel'],
  es: ['Abrir correo electrónico', 'Envíe su solicitud desde su aplicación de correo.', 'Repuestos de coche', 'Suministros hoteleros', 'Muebles de exterior'],
  it: ['Apri e-mail', 'Invia la richiesta dalla tua app di posta.', 'Ricambi auto', 'Forniture alberghiere', 'Arredi da esterno']
};

function renderPublic() {
  const [action, note, ...categories] = storefront[pub];
  const form = e('request');
  form.querySelector('button').textContent = action;
  e('quote-note').textContent = note;
  e('sectors').replaceChildren(...categories.map(category => {
    const card = element('article');
    const button = element('button', D[pub][2]);
    button.type = 'button';
    button.onclick = () => {
      form.elements.namedItem('product').value = category;
      form.elements.namedItem('quantity').focus();
    };
    card.append(element('h2', category), button);
    return card;
  }));
}

e('request').querySelector('button').removeAttribute('data-t');
e('request').onsubmit = event => {
  event.preventDefault();
  const entries = [...new FormData(event.target).values()].map(value => value.trim());
  if (entries.some(value => !value)) return;
  const body = D[pub][3] + ': ' + entries[0] + '\n' + D[pub][4] + ': ' + entries[1];
  location.href = 'mailto:mercator.trade.eu@gmail.com?subject=' + encodeURIComponent('MERCATOR — ' + D[pub][2])
    + '&body=' + encodeURIComponent(body);
};
renderPublic();
